'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronUp, FileText, Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ListPagination, ListSearchBar } from '@/components/ui/list-controls';
import { useListQuery } from '@/hooks/use-list-query';
import { paginateArray } from '@/lib/pagination';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Party } from '@/services/party.service';
import { useApp } from './provider';
import { ClientReportDialog } from './client-report-dialog';
import { ConfirmDelete } from './confirm-delete';
import { ImportSheet } from './import-sheet';
import { EmptyState, ListSkeleton, BAR_MOBILE, PAGINATION_MOBILE, TableWrap } from './ui-bits';

const stamp = (iso: string) => format(new Date(iso), 'd MMM yyyy, h:mm a');
const COLS = 6;

/**
 * Every party, laid out like the Machine Trade client list: a labelled table (Name, Mobile,
 * Address, GST, Created with date and time, Actions), the paging footer with "Showing x–y of N"
 * at the bottom, and per row edit, an active / inactive switch and delete. Inactive parties are
 * kept out of the main list, under a collapsed "Inactive parties (N)" row, and cannot be picked for
 * a new challan or refinish.
 */

export function PartyList({ refreshKey, onAdd, onEdit }: {
  /** Bumped by the page after a save so the list reloads. */
  refreshKey: number;
  onAdd: () => void;
  onEdit: (p: Party) => void;
}) {
  const { perms, isAdmin, t } = useApp();
  const query = useListQuery('parties');
  const { page, pageSize, setTotal } = query;
  const [rows, setRows] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [toDelete, setToDelete] = useState<Party | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [reportParty, setReportParty] = useState<Party | null>(null);
  const canReport = isAdmin || perms.can_view_reports;

  // The whole list, fetched once per refresh — the search box below filters it
  // client-side (no API call per keystroke) instead of the server re-querying on every one.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const d = await apiFetch<{ parties: Party[] }>(`/api/parties`);
      if (seq !== loadSeq.current) return;
      setRows(d.parties);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load, refreshKey, version]);

  const filtered = useMemo(() => {
    const q = query.search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((p) => `${p.name} ${p.mobile}`.toLowerCase().includes(q));
  }, [rows, query.search]);

  // Typing always snaps back to page 1, the same effect the old debounced search had.
  useEffect(() => { query.setPage(1); }, [query.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTotal(filtered.length); }, [filtered, setTotal]);

  const pageRows = useMemo(() => paginateArray(filtered, page, pageSize), [filtered, page, pageSize]);

  const toggleActive = async (p: Party, active: boolean) => {
    setBusyId(p.id);
    try {
      await apiFetch(`/api/parties/${p.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: active }) });
      setRows((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: active } : x)));
      toast.success(`${p.name}: ${active ? t('active') : t('inactive')}`);
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/parties/${toDelete.id}`, { method: 'DELETE' });
      toast.success(t('deletedDone'));
      setToDelete(null);
      setVersion((v) => v + 1);
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const active = useMemo(() => pageRows.filter((p) => p.is_active), [pageRows]);
  const inactive = useMemo(() => pageRows.filter((p) => !p.is_active), [pageRows]);

  const actions = (p: Party) => (
    <div className="flex items-center justify-end gap-1.5">
      {canReport && (
        <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-muted-foreground hover:text-foreground" aria-label={t('report')} title={t('report')} onClick={() => setReportParty(p)}>
          <FileText className="h-4 w-4" /><span className="hidden sm:inline">{t('report')}</span>
        </Button>
      )}
      {perms.can_edit_party && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={t('edit')} title={t('edit')} onClick={() => onEdit(p)}>
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {perms.can_edit_party && (
        <span className="flex items-center px-1">
          {busyId === p.id
            ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            : <Switch checked={p.is_active} onCheckedChange={(v) => toggleActive(p, v)} aria-label={`${p.name} ${t('active')}`} title={t('switchHint')} />}
        </span>
      )}
      {perms.can_delete_party && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={t('delete')} title={t('delete')} onClick={() => setToDelete(p)}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
    </div>
  );

  const renderRow = (p: Party) => (
    <tr key={p.id} className="border-t border-border transition-colors hover:bg-accent/40">
      <td className="px-3 py-2 font-medium">{p.name}</td>
      <td className="px-3 py-2">{p.mobile}</td>
      <td className="max-w-xs px-3 py-2 [overflow-wrap:anywhere]">{p.address || <span className="italic text-muted-foreground">—</span>}</td>
      <td className="px-3 py-2">{p.gst || <span className="italic text-muted-foreground">—</span>}</td>
      <td className="px-3 py-2 text-muted-foreground">
        <span className="block whitespace-nowrap">{format(new Date(p.created_at), 'd MMM yyyy')}</span>
        <span className="block whitespace-nowrap text-[length:var(--tx-fs-11,11px)]">{format(new Date(p.created_at), 'h:mm a')}</span>
      </td>
      <td className="px-3 py-2">{actions(p)}</td>
    </tr>
  );

  const renderCard = (p: Party) => (
    <div key={p.id} className="tx-card t-shadow-sm flex items-start gap-2 rounded-[14px] px-3 py-2.5 transition hover:-translate-y-0.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight [overflow-wrap:anywhere]">{p.name}</p>
        <p className="text-xs text-muted-foreground">{p.mobile}</p>
        {p.address && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{p.address}</p>}
        <p className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{p.gst ? `GST ${p.gst} · ` : ''}{stamp(p.created_at)}</p>
      </div>
      <div className="shrink-0">{actions(p)}</div>
    </div>
  );

  const inactiveToggle = (
    <>
      <span>{t('inactiveParties')} ({inactive.length})</span>
      {showInactive ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </>
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ListSearchBar query={query} loading={loading} placeholder={t('searchParties')} className={BAR_MOBILE} phoneInline>
        {perms.can_add_party && (
          <>
            <Button size="sm" variant="outline" className="h-9" onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" />{t('bulkImport')}
            </Button>
            <Button size="sm" className="h-9" onClick={onAdd}><Plus className="mr-1.5 h-4 w-4" />{t('party')}</Button>
          </>
        )}
      </ListSearchBar>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : pageRows.length === 0 ? (
        <EmptyState title={query.search ? t('noResults') : t('noParties')} />
      ) : (
        <>
          {/* Phone: cards, active first, then a collapse toggle, then inactive. */}
          <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 md:gap-2 lg:hidden">
            {active.length === 0 && <p className="py-4 text-center md:col-span-2 text-sm text-muted-foreground">{t('noActiveParties')}</p>}
            {active.map(renderCard)}
            {inactive.length > 0 && (
              <>
                <button
                  type="button" onClick={() => setShowInactive((v) => !v)}
                  className="flex w-full md:col-span-2 items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 text-xs font-medium text-muted-foreground hover:bg-accent sm:text-sm"
                >
                  {inactiveToggle}
                </button>
                {showInactive && inactive.map(renderCard)}
              </>
            )}
          </div>

          {/* Desktop: one continuous table with one header; the inactive toggle is just another row. */}
          <TableWrap widths={[17, 13, 21, 12, 19, 18]} stickyHeader>
            <thead className="sticky top-[var(--tx-header-h,0px)] z-10 bg-background text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{t('name')}</th>
                <th className="px-3 py-2 text-left font-medium">{t('mobile')}</th>
                <th className="px-3 py-2 text-left font-medium">{t('address')}</th>
                <th className="px-3 py-2 text-left font-medium">GST</th>
                <th className="px-3 py-2 text-left font-medium">{t('created')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {active.length === 0 && (
                <tr><td colSpan={COLS} className="px-3 py-4 text-center text-xs text-muted-foreground sm:text-sm">{t('noActiveParties')}</td></tr>
              )}
              {active.map(renderRow)}
              {inactive.length > 0 && (
                <>
                  <tr className="border-t border-border bg-muted/20">
                    <td colSpan={COLS} className="p-0">
                      <button
                        type="button" onClick={() => setShowInactive((v) => !v)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent"
                      >
                        {inactiveToggle}
                      </button>
                    </td>
                  </tr>
                  {showInactive && inactive.map(renderRow)}
                </>
              )}
            </tbody>
          </TableWrap>
        </>
      )}

      <ListPagination query={query} className={PAGINATION_MOBILE} />

      <ConfirmDelete
        open={!!toDelete} what={toDelete ? `${toDelete.name} (${toDelete.mobile})` : ''} busy={deleting}
        onCancel={() => setToDelete(null)} onConfirm={confirmDelete}
      />
      <ClientReportDialog party={reportParty} onClose={() => setReportParty(null)} />
              <ImportSheet
          open={importOpen} onOpenChange={setImportOpen} kind="parties"
          onImported={() => setVersion((v) => v + 1)}
        />
    </div>
  );
}
