'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { format, subMonths } from 'date-fns';
import { Download, Loader2, Package, Coins, Truck, Clock, RotateCcw, FileText, Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { cn } from '@/lib/utils';
import { errMsg, apiFetch } from '@/lib/api-client';
import { isFinished, lastDoneId } from '@/lib/steps';
import { generateClientReportPDF } from '@/lib/pdf';
import type { ClientReport, ReportOrder } from '@/services/report.service';
import { useApp } from './provider';
import { EmptyState } from './ui-bits';

const fmtDay = (d: Date) => format(d, 'yyyy-MM-dd');
const num = (n: number) => n.toLocaleString('en-IN');
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** "D-101", or "D-101 (50), D-102 (30)" when the challan has several designs. */
const designsLabel = (designs: ReportOrder['designs']) => (designs.length === 1
  ? designs[0].design_no
  : designs.map((design) => `${design.design_no} (${num(design.pieces)})`).join(', '));

/**
 * Per-client business report: pick a date range, see what we worked for this one client — orders,
 * pieces, amount, delivered vs pending, turnaround, returns, plus a per-design and per-order
 * breakdown — and download it as a PDF to share. Shown in a centered pop-up (the app has no side
 * sheets). Gated by the Reports permission at the button that opens it and again at the API.
 */
export function ClientReportDialog({ party, onClose }: {
  party: { id: string; name: string; mobile: string } | null;
  onClose: () => void;
}) {
  const { t, steps: cfg, stepName, companyName } = useApp();
  const [range, setRange] = useState({ start: fmtDay(subMonths(new Date(), 2)), end: fmtDay(new Date()) });
  const [report, setReport] = useState<ClientReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);
  // What the downloaded PDF includes (chosen in the Download popover; on-screen always shows everything).
  const [pickOpen, setPickOpen] = useState(false);
  const [sections, setSections] = useState({ summary: true, byDesign: true, orders: true, returns: true });
  const [orderCols, setOrderCols] = useState({ designs: true, date: true, pieces: true, amount: true, status: true });
  const [designCols, setDesignCols] = useState({ orders: true, pieces: true, amount: true });

  const partyId = party?.id;
  // In a useCallback (not inline in the effect) so the loading/err setState isn't a synchronous
  // effect-body call — same pattern the challan / refinish lists use.
  const loadReport = useCallback(async () => {
    if (!partyId) return;
    const mine = ++seq.current;
    setLoading(true); setErr(null); setReport(null);
    try {
      const r = await apiFetch<ClientReport>(`/api/reports/client?${new URLSearchParams({ partyId, from: range.start, to: range.end })}`);
      if (mine === seq.current) setReport(r);
    } catch (e) {
      if (mine === seq.current) { setErr(errMsg(e, t('failed'))); setReport(null); }
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [partyId, range.start, range.end, t]);
  useEffect(() => { void loadReport(); }, [loadReport]);

  // The current-status label for an order, localized the same way the lists do it.
  const statusOf = (o: ReportOrder) => {
    if (isFinished(cfg, o.steps_done)) return t('completedStatus');
    const last = lastDoneId(cfg, o.steps_done);
    return last <= 0 ? t('notStarted') : stepName(last);
  };

  const onPdf = () => {
    if (!report || !party) return;
    setPickOpen(false);
    generateClientReportPDF({
      clientName: party.name,
      clientMobile: party.mobile,
      brandName: companyName,
      rangeLabel: `${format(new Date(range.start), 'd MMM yyyy')} – ${format(new Date(range.end), 'd MMM yyyy')}`,
      hasMoney: report.hasMoney,
      totals: report.totals,
      returns: report.returns,
      byDesign: report.byDesign,
      orders: report.orders.map((o) => ({
        challan_no: o.challan_no,
        designs: designsLabel(o.designs),
        date: format(new Date(o.challan_date), 'd MMM yyyy'),
        pieces: o.pieces,
        amount: o.amount,
        status: statusOf(o),
        delivered: o.delivered,
      })),
      sections,
      orderCols,
      designCols,
    });
  };

  const money = report?.hasMoney ?? false;
  const empty = report && report.totals.orders === 0;
  // Returns lives inside the Summary strip, so it can't render on its own — the PDF only
  // has visible content if at least one of these is on. Guards against an empty download.
  const pdfHasContent = sections.summary || sections.byDesign || sections.orders;

  return (
    <Dialog open={!!party} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] min-h-[min(36rem,90vh)] flex-col gap-3 overflow-hidden p-4 sm:max-w-3xl">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            {t('rpTitle')} — <span className="font-bold">{party?.name}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">{party?.mobile}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker
            startDate={range.start} endDate={range.end} align="left" longRanges size="sm"
            onApply={(start, end) => setRange({ start, end })}
          />
          <Popover open={pickOpen} onOpenChange={setPickOpen}>
            <PopoverTrigger asChild>
              <Button
                size="sm" variant="outline" className="ml-auto gap-1.5"
                disabled={!report || loading || !!empty}
              >
                <Download className="h-4 w-4" />{t('rpExportPdf')}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 p-2">
              <p className="px-2 pb-1 pt-0.5 text-[length:var(--tx-fs-11,11px)] font-semibold uppercase tracking-wide text-muted-foreground">{t('rpInclude')}</p>
              <div className="space-y-0.5">
                <CheckRow on={sections.summary} onToggle={() => setSections((s) => ({ ...s, summary: !s.summary }))}>{t('rpSummary')}</CheckRow>
                <CheckRow on={sections.byDesign} onToggle={() => setSections((s) => ({ ...s, byDesign: !s.byDesign }))}>{t('rpByDesign')}</CheckRow>
                <CheckRow on={sections.orders} onToggle={() => setSections((s) => ({ ...s, orders: !s.orders }))}>{t('rpOrderList')}</CheckRow>
                <CheckRow on={sections.returns} onToggle={() => setSections((s) => ({ ...s, returns: !s.returns }))}>{t('rpReturns')}</CheckRow>
              </div>

              {sections.orders && (
                <>
                  <p className="mt-2 px-2 pb-1 text-[length:var(--tx-fs-11,11px)] font-semibold uppercase tracking-wide text-muted-foreground">{t('rpOrderList')}</p>
                  <div className="space-y-0.5">
                    <CheckRow on={orderCols.designs} onToggle={() => setOrderCols((c) => ({ ...c, designs: !c.designs }))}>{t('rpDesignNo')}</CheckRow>
                    <CheckRow on={orderCols.date} onToggle={() => setOrderCols((c) => ({ ...c, date: !c.date }))}>{t('challanDate')}</CheckRow>
                    <CheckRow on={orderCols.pieces} onToggle={() => setOrderCols((c) => ({ ...c, pieces: !c.pieces }))}>{t('sortPieces')}</CheckRow>
                    {money && <CheckRow on={orderCols.amount} onToggle={() => setOrderCols((c) => ({ ...c, amount: !c.amount }))}>{t('amount')}</CheckRow>}
                    <CheckRow on={orderCols.status} onToggle={() => setOrderCols((c) => ({ ...c, status: !c.status }))}>{t('status')}</CheckRow>
                  </div>
                </>
              )}

              {sections.byDesign && (
                <>
                  <p className="mt-2 px-2 pb-1 text-[length:var(--tx-fs-11,11px)] font-semibold uppercase tracking-wide text-muted-foreground">{t('rpByDesign')}</p>
                  <div className="space-y-0.5">
                    <CheckRow on={designCols.orders} onToggle={() => setDesignCols((c) => ({ ...c, orders: !c.orders }))}>{t('rpOrders')}</CheckRow>
                    <CheckRow on={designCols.pieces} onToggle={() => setDesignCols((c) => ({ ...c, pieces: !c.pieces }))}>{t('sortPieces')}</CheckRow>
                    {money && <CheckRow on={designCols.amount} onToggle={() => setDesignCols((c) => ({ ...c, amount: !c.amount }))}>{t('amount')}</CheckRow>}
                  </div>
                </>
              )}

              <Button size="sm" className="mt-2 w-full gap-1.5" onClick={onPdf} disabled={!pdfHasContent}>
                <Download className="h-4 w-4" />{t('rpExportPdf')}
              </Button>
            </PopoverContent>
          </Popover>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
          {loading && !report ? (
            <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : err ? (
            <p className="py-10 text-center text-sm text-red-600">{err}</p>
          ) : empty ? (
            <EmptyState title={t('rpNoData')} />
          ) : report ? (
            <div className={cn('flex flex-col gap-3', loading && 'opacity-60')}>
              {/* Headline tiles */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Tile icon={FileText} label={t('rpOrders')} value={num(report.totals.orders)} color="var(--tx-va)" />
                <Tile icon={Package} label={t('sortPieces')} value={num(report.totals.pieces)} color="var(--tx-stitch)" />
                {money && <Tile icon={Coins} label={t('amount')} value={report.totals.amount === null ? '—' : inr(report.totals.amount)} color="var(--tx-ok)" />}
              </div>

              {/* Secondary stats */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Mini icon={Truck} label={t('rpDelivered')} value={`${report.totals.deliveredOrders}/${report.totals.orders}`} sub={`${num(report.totals.deliveredPieces)} ${t('sortPieces').toLowerCase()}`} />
                <Mini icon={Clock} label={t('rpPending')} value={num(report.totals.pendingPieces)} sub={t('sortPieces').toLowerCase()} />
                <Mini icon={Clock} label={t('rpTurnaround')} value={report.totals.avgTurnaroundDays === null ? '—' : String(report.totals.avgTurnaroundDays)} sub={t('days')} />
                <Mini icon={RotateCcw} label={t('rpReturns')} value={`${report.returns.rate}%`} sub={`${num(report.returns.pieces)} ${t('sortPieces').toLowerCase()}`} />
              </div>

              {/* By design */}
              {report.byDesign.length > 0 && (
                <section className="tx-card t-shadow-sm rounded-[14px] p-3">
                  <h3 className="mb-2 text-[length:var(--tx-fs-13,13px)] font-bold">{t('rpByDesign')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[length:var(--tx-fs-13,13px)]">
                      <thead className="text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="py-1 pr-2 text-left font-medium">{t('rpDesign')}</th>
                          <th className="px-2 py-1 text-right font-medium">{t('rpOrders')}</th>
                          <th className="px-2 py-1 text-right font-medium">{t('sortPieces')}</th>
                          {money && <th className="py-1 pl-2 text-right font-medium">{t('amount')}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {report.byDesign.map((d) => (
                          <tr key={d.design_no} className="border-t border-border">
                            <td className="py-1.5 pr-2 font-medium [overflow-wrap:anywhere]">{d.design_no}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{d.orders}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{num(d.pieces)}</td>
                            {money && <td className="py-1.5 pl-2 text-right tabular-nums">{d.amount === null ? '—' : inr(d.amount)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Order list */}
              <section className="tx-card t-shadow-sm rounded-[14px] p-3">
                <h3 className="mb-2 text-[length:var(--tx-fs-13,13px)] font-bold">{t('rpOrderList')}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-[length:var(--tx-fs-13,13px)]">
                    <thead className="text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-2 text-left font-medium">{t('challan')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('rpDesignNo')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('challanDate')}</th>
                        <th className="px-2 py-1 text-right font-medium">{t('sortPieces')}</th>
                        {money && <th className="px-2 py-1 text-right font-medium">{t('amount')}</th>}
                        <th className="py-1 pl-2 text-left font-medium">{t('status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.orders.map((o) => (
                        <tr key={o.id} className="border-t border-border">
                          <td className="py-1.5 pr-2 font-medium [overflow-wrap:anywhere]">{o.challan_no}</td>
                          <td className="px-2 py-1.5 [overflow-wrap:anywhere]">{designsLabel(o.designs)}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{format(new Date(o.challan_date), 'd MMM yyyy')}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{num(o.pieces)}</td>
                          {money && <td className="px-2 py-1.5 text-right tabular-nums">{o.amount === null ? '—' : inr(o.amount)}</td>}
                          <td className="py-1.5 pl-2">
                            <span className={cn('inline-block rounded-full px-2 py-px text-[length:var(--tx-fs-11,11px)] font-medium', o.delivered ? 'bg-[var(--tx-good-bg)] text-[var(--tx-good)]' : 'bg-muted text-muted-foreground')}>
                              {statusOf(o)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Tile({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: string; color: string }) {
  return (
    <div className="tx-card t-shadow-sm flex items-center gap-3 rounded-[14px] p-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-background" style={{ backgroundColor: color, boxShadow: `0 0 18px -6px ${color}` }}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0">
        <span className="block text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block text-xl font-extrabold leading-tight tabular-nums [overflow-wrap:anywhere]">{value}</span>
      </span>
    </div>
  );
}

// One checkbox row in the Download picker — tap toggles whether this section/column goes in the PDF.
function CheckRow({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" onClick={onToggle}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
    >
      <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border', on ? 'border-transparent bg-[var(--tx-va)] text-background' : 'border-border')}>
        {on && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

function Mini({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[12px] border border-border px-3 py-2">
      <span className="flex items-center gap-1 text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />{label}
      </span>
      <span className="mt-0.5 block text-base font-bold leading-tight tabular-nums">{value}</span>
      <span className="block text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{sub}</span>
    </div>
  );
}
