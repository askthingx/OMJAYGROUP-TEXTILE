'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { format, subMonths } from 'date-fns';
import { Download, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiFetch, errMsg } from '@/lib/api-client';
import { WORK_DICTS } from '@/lib/i18n';
import type { JobGroup } from '@/lib/jobwork';
import { sectionDef } from '@/lib/sections';
import { downloadTablePdf } from '@/lib/table-pdf';
import type { JobworkLine, JobworkReport, JobworkStatus } from '@/services/jobwork-report.service';
import type { Jobworker } from '@/services/jobworker.service';
import { useApp } from './provider';
import { CountTile, EmptyState, Pill } from './ui-bits';

const isoDay = (date: Date) => format(date, 'yyyy-MM-dd');
const showDay = (day: string) => format(new Date(day), 'd MMM yyyy');
const showNumber = (value: number) => value.toLocaleString('en-IN');

const STATUS_LOOK = {
  pending: { tone: 'amber', wordKey: 'rpPending' },
  received: { tone: 'green', wordKey: 'jobReceived' },
  overdue: { tone: 'red', wordKey: 'jrOverdue' },
} as const satisfies Record<JobworkStatus, unknown>;

/** What one job worker was given in a date range: each challan's design, pieces, dates and whether it is back. */
export function JobworkReportDialog({ worker, onClose }: { worker: Jobworker; onClose: () => void }) {
  const { t, sectionName, companyName } = useApp();
  const [range, setRange] = useState({ start: isoDay(subMonths(new Date(), 2)), end: isoDay(new Date()) });
  const [report, setReport] = useState<JobworkReport | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const loadReport = useCallback(async () => {
    const requestNumber = ++latestRequest.current;
    setReport(null);
    setErrorText(null);
    try {
      const params = new URLSearchParams({ jobWorkerId: worker.id, from: range.start, to: range.end });
      const loaded = await apiFetch<JobworkReport>(`/api/reports/jobwork?${params}`);
      if (requestNumber === latestRequest.current) setReport(loaded);
    } catch (error) {
      if (requestNumber === latestRequest.current) setErrorText(errMsg(error, t('failed')));
    }
  }, [worker.id, range, t]);
  useEffect(() => { void loadReport(); }, [loadReport]);

  const workName = (group: JobGroup) => sectionName(group, sectionDef(group).labelKey);

  const downloadPdf = () => {
    if (!report) return;
    const english = WORK_DICTS.en;
    const { pieces, received, pending } = report.totals;
    const toRow = (line: JobworkLine) => [
      line.challan_no,
      line.design_no,
      english[sectionDef(line.group).labelKey],
      showNumber(line.pieces),
      showDay(line.sent_on),
      line.received_on ? showDay(line.received_on) : '-',
      english[STATUS_LOOK[line.status].wordKey],
    ];
    downloadTablePdf({
      title: english.jrTitle,
      subject: `${worker.firm_name} (${worker.name})`,
      rangeLabel: `${showDay(range.start)} - ${showDay(range.end)}`,
      brandName: companyName,
      summary: `Total ${showNumber(pieces)} pcs     Received ${showNumber(received)} pcs     Pending ${showNumber(pending)} pcs`,
      columns: [
        { header: english.challan }, { header: english.rpDesignNo }, { header: english.jrWork }, { header: english.sortPieces, align: 'right' },
        { header: english.jobSent }, { header: english.jobReceived }, { header: english.status },
      ],
      rows: report.lines.map(toRow),
      fileName: `Jobwork_Report_${worker.firm_name}`,
    });
  };

  const hasLines = !!report && report.lines.length > 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] min-h-[min(36rem,90vh)] flex-col gap-3 overflow-hidden p-4 sm:max-w-4xl">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            {t('jrTitle')} — <span className="font-bold">{worker.firm_name} ({worker.name})</span>
          </DialogTitle>
          <DialogDescription className="text-xs">{worker.mobile}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker startDate={range.start} endDate={range.end} align="left" longRanges size="sm" onApply={(start, end) => setRange({ start, end })} />
          <Button size="sm" variant="outline" className="ml-auto gap-1.5" disabled={!hasLines} onClick={downloadPdf}>
            <Download className="h-4 w-4" />{t('rpExportPdf')}
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {errorText ? <p className="py-10 text-center text-sm text-red-600">{errorText}</p>
            : !report ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            : !hasLines ? <EmptyState title={t('jrNoData')} />
            : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-2">
                  <CountTile value={report.totals.pieces} label={t('stageTotal')} />
                  <CountTile value={report.totals.received} label={t('jobReceived')} />
                  <CountTile value={report.totals.pending} label={t('rpPending')} />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[length:var(--tx-fs-13,13px)]">
                    <thead className="text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-2 text-left font-medium">{t('challan')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('rpDesignNo')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('jrWork')}</th>
                        <th className="px-2 py-1 text-right font-medium">{t('sortPieces')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('jobSent')}</th>
                        <th className="px-2 py-1 text-left font-medium">{t('jobReceived')}</th>
                        <th className="py-1 pl-2 text-left font-medium">{t('status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.lines.map((line) => (
                        <tr key={line.id} className="border-t border-border">
                          <td className="py-1.5 pr-2 font-medium">{line.challan_no}</td>
                          <td className="px-2 py-1.5">{line.design_no}</td>
                          <td className="px-2 py-1.5">{workName(line.group)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{showNumber(line.pieces)}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{showDay(line.sent_on)}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{line.received_on ? showDay(line.received_on) : '—'}</td>
                          <td className="py-1.5 pl-2"><Pill tone={STATUS_LOOK[line.status].tone}>{t(STATUS_LOOK[line.status].wordKey)}</Pill></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
