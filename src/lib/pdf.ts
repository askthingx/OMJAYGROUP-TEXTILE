import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ClientReportPdfInput {
    clientName: string;
    clientMobile?: string;
    /** The company name, shown under the client. */
    brandName: string;
    /** A human date-range label, e.g. "12 Oct 2026 – 12 Dec 2026". */
    rangeLabel: string;
    /** When false, amount columns / cards are left out entirely. */
    hasMoney: boolean;
    totals: {
        orders: number; pieces: number; amount: number | null;
        deliveredOrders: number; deliveredPieces: number; pendingPieces: number;
        avgTurnaroundDays: number | null;
    };
    returns: { pieces: number; rate: number };
    byDesign: { design_no: string; orders: number; pieces: number; amount: number | null }[];
    /** `date` is pre-formatted; `status` is the real stage label (as shown on screen); `delivered` tints it. */
    orders: { challan_no: string; designs: string; date: string; pieces: number; amount: number | null; status: string; delivered: boolean }[];
    /** Which blocks to include (chosen in the download popover). */
    sections: { summary: boolean; byDesign: boolean; orders: boolean; returns: boolean };
    /** Which optional columns of each table to include (identity columns are always on). */
    orderCols: { designs: boolean; date: boolean; pieces: boolean; amount: boolean; status: boolean };
    designCols: { orders: boolean; pieces: boolean; amount: boolean };
}

type RGB = [number, number, number];
interface Col<T> { h: string; align: 'left' | 'right'; get: (row: T, i: number) => string; status?: boolean }

/**
 * A clean, modern per-client report that mirrors the on-screen look: a header, colored summary
 * cards, a stats strip, and soft light tables with a tinted status column. Crisp vector text.
 * jsPDF's built-in font is Latin-only, so the status words are passed in the user's language and
 * render as long as it's English (the on-screen report always keeps the user's own language).
 */
export function generateClientReportPDF(input: ClientReportPdfInput) {
    const { clientName, clientMobile, brandName, rangeLabel, hasMoney, totals, returns, byDesign, orders, sections, orderCols, designCols } = input;

    const INK: RGB = [24, 24, 27];
    const SUB: RGB = [113, 113, 122];
    const SOFT: RGB = [82, 82, 91];
    const HAIR: RGB = [228, 228, 231];
    const HEAD: RGB = [244, 244, 245];
    const STRIPE: RGB = [250, 250, 251];
    const GREEN: RGB = [21, 128, 61];

    // No currency sign in the PDF — plain digits only. (jsPDF's built-in helvetica is
    // Latin-only and mis-renders ₹ as a stray "¹", which also broke autoTable's
    // column-width measurement; dropping the sign avoids that entirely.) The on-screen
    // report still shows ₹ — the browser renders it fine.
    const n = (x: number) => x.toLocaleString('en-IN');
    const money = (x: number) => Math.round(x).toLocaleString('en-IN');
    const moneyShort = (x: number) => (x >= 1e7 ? `${(x / 1e7).toFixed(2)} Cr` : x >= 1e5 ? `${(x / 1e5).toFixed(1)} L` : money(x));

    const doc = new jsPDF();
    const PW = doc.internal.pageSize.getWidth();
    const PH = doc.internal.pageSize.getHeight();
    const M = 14;
    const CW = PW - M * 2;
    const afterTable = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    const setText = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
    const setFill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);

    // ---- Header ------------------------------------------------------------
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19); setText(INK);
    doc.text('Client Report', M, 20);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); setText(INK);
    doc.text(clientName, M, 29);
    // Measure the name's width NOW, while its own bold-13 font is still set — getTextWidth
    // uses the current font, so measuring after switching to the smaller mobile font would
    // under-report it and the mobile number would overlap the name.
    const nameW = doc.getTextWidth(clientName);
    if (clientMobile) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); setText(SUB);
        doc.text(clientMobile, M + nameW + 5, 29);
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); setText(SUB);
    doc.text(rangeLabel, PW - M, 18, { align: 'right' });
    doc.text(brandName, PW - M, 24, { align: 'right' });
    doc.text(`Generated ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`, PW - M, 30, { align: 'right' });
    doc.setDrawColor(HAIR[0], HAIR[1], HAIR[2]); doc.setLineWidth(0.3); doc.line(M, 35, PW - M, 35);

    let y = 44;

    // ---- Summary cards + stats strip --------------------------------------
    if (sections.summary) {
        const cards: { label: string; value: string; fill: RGB; accent: RGB }[] = [
            { label: 'ORDERS', value: n(totals.orders), fill: [236, 246, 244], accent: [13, 148, 120] },
            { label: 'PIECES', value: n(totals.pieces), fill: [243, 238, 251], accent: [124, 76, 196] },
            ...(hasMoney && totals.amount !== null ? [{ label: 'AMOUNT', value: moneyShort(totals.amount), fill: [235, 247, 238] as RGB, accent: [22, 135, 92] as RGB }] : []),
        ];
        const gap = 4;
        const cw = (CW - gap * (cards.length - 1)) / cards.length;
        const ch = 21;
        cards.forEach((c, i) => {
            const x = M + i * (cw + gap);
            setFill(c.fill); doc.roundedRect(x, y, cw, ch, 2.5, 2.5, 'F');
            setText(c.accent); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
            doc.text(c.label, x + 5, y + 7.5);
            setText(INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
            doc.text(c.value, x + 5, y + 16.5);
        });
        y += ch + 5;

        const segs = [
            `Delivered  ${totals.deliveredOrders}/${totals.orders}  (${n(totals.deliveredPieces)} pcs)`,
            `Pending  ${n(totals.pendingPieces)} pcs`,
            `Avg turnaround  ${totals.avgTurnaroundDays === null ? '—' : `${totals.avgTurnaroundDays} days`}`,
            ...(sections.returns ? [`Returns  ${returns.rate}%  (${n(returns.pieces)} pcs)`] : []),
        ];
        const bh = 11;
        setFill([249, 249, 250]); doc.roundedRect(M, y, CW, bh, 2, 2, 'F');
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); setText(SOFT);
        const segW = CW / segs.length;
        segs.forEach((s, i) => {
            doc.text(s, M + i * segW + 4, y + 6.8);
            if (i > 0) { doc.setDrawColor(HAIR[0], HAIR[1], HAIR[2]); doc.setLineWidth(0.2); doc.line(M + i * segW, y + 2.5, M + i * segW, y + bh - 2.5); }
        });
        y += bh + 9;
    }

    // ---- shared table rendering -------------------------------------------
    // Start a new page if there isn't room for a heading + a couple of rows, so a section
    // heading is never orphaned at the very bottom of a page (long challan lists paginate).
    const ensureRoom = (min: number) => { if (y + min > PH - 14) { doc.addPage(); y = 20; } };
    const heading = (title: string, dot: RGB) => {
        setFill(dot); doc.circle(M + 1.4, y - 1.3, 1.4, 'F');
        setText(INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
        doc.text(title, M + 5, y);
        y += 2;
    };
    const drawTable = <T,>(rows: T[], defs: Col<T>[], statusRows?: { delivered: boolean }[]) => {
        const statusIdx = defs.findIndex((d) => d.status);
        autoTable(doc, {
            startY: y + 1,
            margin: { left: M, right: M },
            head: [defs.map((d) => d.h)],
            body: rows.map((r, i) => defs.map((d) => d.get(r, i))),
            theme: 'grid',
            styles: { font: 'helvetica', fontSize: 9, textColor: INK, cellPadding: { top: 2.6, bottom: 2.6, left: 3, right: 3 }, lineColor: HAIR, lineWidth: 0.1, valign: 'middle' },
            headStyles: { fillColor: HEAD, textColor: SUB, fontStyle: 'bold', fontSize: 7.8, lineColor: HAIR, lineWidth: 0.1 },
            alternateRowStyles: { fillColor: STRIPE },
            columnStyles: Object.fromEntries(defs.map((d, idx) => [idx, { halign: d.align }])),
            didParseCell: (data) => {
                if (data.section === 'body' && statusRows && statusIdx >= 0 && data.column.index === statusIdx) {
                    data.cell.styles.textColor = statusRows[data.row.index]?.delivered ? GREEN : SUB;
                    data.cell.styles.fontStyle = 'bold';
                }
            },
        });
        y = afterTable() + 9;
    };

    // ---- By design ---------------------------------------------------------
    if (sections.byDesign && byDesign.length) {
        ensureRoom(28);
        heading('By design', [124, 76, 196]);
        const defs: Col<typeof byDesign[number]>[] = [
            { h: 'No.', align: 'left', get: (_d, i) => String(i + 1) },
            { h: 'Design', align: 'left', get: (d) => d.design_no },
            ...(designCols.orders ? [{ h: 'Orders', align: 'right', get: (d: typeof byDesign[number]) => String(d.orders) } as Col<typeof byDesign[number]>] : []),
            ...(designCols.pieces ? [{ h: 'Pieces', align: 'right', get: (d: typeof byDesign[number]) => n(d.pieces) } as Col<typeof byDesign[number]>] : []),
            ...(hasMoney && designCols.amount ? [{ h: 'Amount', align: 'right', get: (d: typeof byDesign[number]) => (d.amount === null ? '—' : money(d.amount)) } as Col<typeof byDesign[number]>] : []),
        ];
        drawTable(byDesign, defs);
    }

    // ---- Orders ------------------------------------------------------------
    if (sections.orders && orders.length) {
        ensureRoom(28);
        heading('Orders', [13, 148, 120]);
        const defs: Col<typeof orders[number]>[] = [
            { h: 'No.', align: 'left', get: (_o, i) => String(i + 1) },
            { h: 'Challan', align: 'left', get: (o) => o.challan_no },
            ...(orderCols.designs ? [{ h: 'Design no.', align: 'left', get: (o: typeof orders[number]) => o.designs } as Col<typeof orders[number]>] : []),
            ...(orderCols.date ? [{ h: 'Date', align: 'left', get: (o: typeof orders[number]) => o.date } as Col<typeof orders[number]>] : []),
            ...(orderCols.pieces ? [{ h: 'Pieces', align: 'right', get: (o: typeof orders[number]) => n(o.pieces) } as Col<typeof orders[number]>] : []),
            ...(hasMoney && orderCols.amount ? [{ h: 'Amount', align: 'right', get: (o: typeof orders[number]) => (o.amount === null ? '—' : money(o.amount)) } as Col<typeof orders[number]>] : []),
            ...(orderCols.status ? [{ h: 'Status', align: 'left', get: (o: typeof orders[number]) => o.status, status: true } as Col<typeof orders[number]>] : []),
        ];
        drawTable(orders, defs, orders);
    }

    // ---- Footer page numbers ----------------------------------------------
    const pages = (doc as unknown as { getNumberOfPages: () => number }).getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
        doc.setPage(p);
        setText(SUB); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
        doc.text(`${p} / ${pages}`, PW - M, PH - 8, { align: 'right' });
    }

    const safe = clientName.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'client';
    const d = new Date();
    const pad = (x: number) => String(x).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    doc.save(`Client_Report_${safe}_${stamp}.pdf`);
}
