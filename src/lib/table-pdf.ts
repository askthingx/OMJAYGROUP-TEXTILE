import { format } from 'date-fns';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface TablePdfInput {
  title: string;
  /** Under the title, e.g. the job worker's name. */
  subject?: string;
  rangeLabel: string;
  brandName: string;
  /** One line of totals above the table. */
  summary: string;
  columns: { header: string; align?: 'right' }[];
  rows: string[][];
  /** Without ".pdf"; the date and time are added. */
  fileName: string;
}

const INK: [number, number, number] = [24, 24, 27];
const GREY: [number, number, number] = [113, 113, 122];
const HEAD_FILL: [number, number, number] = [244, 244, 245];
const LINE: [number, number, number] = [228, 228, 231];
const MARGIN = 14;

/** A plain list report. jsPDF's built-in font is Latin-only, so pass headings in English. */
export function downloadTablePdf({ title, subject, rangeLabel, brandName, summary, columns, rows, fileName }: TablePdfInput) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...INK);
  doc.text(title, MARGIN, 19);
  if (subject) { doc.setFontSize(12); doc.text(subject, MARGIN, 27); }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...GREY);
  doc.text(rangeLabel, pageWidth - MARGIN, 19, { align: 'right' });
  doc.text(brandName, pageWidth - MARGIN, 25, { align: 'right' });
  doc.setTextColor(...INK);
  doc.text(summary, MARGIN, 36);

  autoTable(doc, {
    startY: 40,
    margin: { left: MARGIN, right: MARGIN },
    head: [columns.map((column) => column.header)],
    body: rows,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 9, textColor: INK, lineColor: LINE, lineWidth: 0.1 },
    headStyles: { fillColor: HEAD_FILL, textColor: GREY, fontSize: 8 },
    didParseCell: (data) => {
      if (columns[data.column.index]?.align === 'right') data.cell.styles.halign = 'right';
    },
  });

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(`${page} / ${pageCount}`, pageWidth - MARGIN, pageHeight - 8, { align: 'right' });
  }

  const safeName = fileName.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'report';
  doc.save(`${safeName}_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.pdf`);
}
