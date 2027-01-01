'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronUp, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ListPagination, ListSearchBar } from '@/components/ui/list-controls';
import { cn } from '@/lib/utils';
import { useListQuery } from '@/hooks/use-list-query';
import { paginateArray } from '@/lib/pagination';
import { errMsg, apiFetch } from '@/lib/api-client';
import { useApp } from './provider';
import { ConfirmDelete } from './confirm-delete';
import { EmptyState, ListSkeleton, BAR_MOBILE, PAGINATION_MOBILE, TableWrap } from './ui-bits';
import type { WorkKey } from '@/lib/i18n';

const stamp = (iso: string) => format(new Date(iso), 'd MMM yyyy, h:mm a');

interface Row { id: string; is_active: boolean; created_at: string }

/**
 * The list screen the Fabric and Jobwork tabs share (same look as the Client list): search, a table on a computer and cards on a
 * phone, paging, edit, an Active / Inactive switch and delete. Inactive rows sit under a collapsed row and cannot be picked for new work.
 */
export function MasterList<T extends Row>({ api, listKey, refreshKey, columns, searchText, title, card, perms, labels, cards, rowActions, onAdd, onEdit }: {
  /** `fabrics` or `jobworkers`: the route under /api/. */
  api: 'fabrics' | 'jobworkers';
  /** The array's name in the answer. */
  listKey: string;
  refreshKey: number;
  /** Table columns (the Created and Actions columns are added here). */
  columns: { header: WorkKey; width: number; cell: (r: T) => React.ReactNode }[];
  searchText: (r: T) => string;
  /** The name shown in toasts and the delete confirmation. */
  title: (r: T) => string;
  /** The body of a phone card. */
  card: (r: T) => React.ReactNode;
  perms: { add: boolean; edit: boolean; delete: boolean };
  labels: { search: WorkKey; empty: WorkKey; noActive: WorkKey; inactive: WorkKey; add: WorkKey };
  /** A list with only a name or two reads better as a grid of cards than as one wide line per row: cards on every screen size. */
  cards?: boolean;
  /** Extra buttons in front of a row's edit / delete. */
  rowActions?: (r: T) => React.ReactNode;
  onAdd: () => void;
  onEdit: (r: T) => void;
}) {
  const { t } = useApp();
  const query = useListQuery(api);
  const { page, pageSize, setTotal } = query;
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [toDelete, setToDelete] = useState<T | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const d = await apiFetch<Record<string, T[]>>(`/api/${api}`);
      if (seq !== loadSeq.current) return;
      setRows(d[listKey] ?? []);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [api, listKey, t]);

  useEffect(() => { void load(); }, [load, refreshKey, version]);

  const filtered = useMemo(() => {
    const q = query.search.trim().toLowerCase();
    return q ? rows.filter((r) => searchText(r).toLowerCase().includes(q)) : rows;
  }, [rows, query.search, searchText]);

  useEffect(() => { query.setPage(1); }, [query.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTotal(filtered.length); }, [filtered, setTotal]);

  const pageRows = useMemo(() => paginateArray(filtered, page, pageSize), [filtered, page, pageSize]);
  const active = useMemo(() => pageRows.filter((r) => r.is_active), [pageRows]);
  const inactive = useMemo(() => pageRows.filter((r) => !r.is_active), [pageRows]);

  const toggleActive = async (r: T, on: boolean) => {
    setBusyId(r.id);
    try {
      await apiFetch(`/api/${api}/${r.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: on }) });
      setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, is_active: on } : x)));
      toast.success(`${title(r)}: ${on ? t('active') : t('inactive')}`);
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
      await apiFetch(`/api/${api}/${toDelete.id}`, { method: 'DELETE' });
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

  const actions = (r: T) => (
    <div className="flex items-center justify-end gap-1.5">
      {rowActions?.(r)}
      {perms.edit && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={t('edit')} title={t('edit')} onClick={() => onEdit(r)}>
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {perms.edit && (
        <span className="flex items-center px-1">
          {busyId === r.id
            ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            : <Switch checked={r.is_active} onCheckedChange={(v) => toggleActive(r, v)} aria-label={`${title(r)} ${t('active')}`} title={t('switchHint')} />}
        </span>
      )}
      {perms.delete && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={t('delete')} title={t('delete')} onClick={() => setToDelete(r)}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
    </div>
  );

  const COLS = columns.length + 2;
  const renderRow = (r: T) => (
    <tr key={r.id} className="border-t border-border transition-colors hover:bg-accent/40">
      {columns.map((c, i) => <td key={i} className={i === 0 ? 'px-3 py-2 font-medium' : 'px-3 py-2'}>{c.cell(r)}</td>)}
      <td className="px-3 py-2 text-muted-foreground">
        <span className="block whitespace-nowrap">{format(new Date(r.created_at), 'd MMM yyyy')}</span>
        <span className="block whitespace-nowrap text-[length:var(--tx-fs-11,11px)]">{format(new Date(r.created_at), 'h:mm a')}</span>
      </td>
      <td className="px-3 py-2">{actions(r)}</td>
    </tr>
  );
  const renderCard = (r: T) => (
    <div key={r.id} className={cn('tx-card t-shadow-sm flex gap-2 transition hover:-translate-y-0.5', cards ? 'items-center rounded-[16px] px-4 py-2.5' : 'items-start rounded-[14px] px-3 py-2.5')}>
      <div className="min-w-0 flex-1">
        {card(r)}
        <p className={cn('text-muted-foreground', cards ? 'mt-1 text-xs' : 'text-[length:var(--tx-fs-11,11px)]')}>{stamp(r.created_at)}</p>
      </div>
      <div className="shrink-0">{actions(r)}</div>
    </div>
  );

  const inactiveToggle = (
    <>
      <span>{t(labels.inactive)} ({inactive.length})</span>
      {showInactive ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </>
  );
  const widths = [...columns.map((c) => c.width), 17, 15];

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ListSearchBar query={query} loading={loading} placeholder={t(labels.search)} className={BAR_MOBILE} phoneInline>
        {perms.add && (
          <Button size="sm" className="h-9" onClick={onAdd}><Plus className="mr-1.5 h-4 w-4" />{t(labels.add)}</Button>
        )}
      </ListSearchBar>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : pageRows.length === 0 ? (
        <EmptyState title={query.search ? t('noResults') : t(labels.empty)} />
      ) : (
        <>
          <div className={cn('grid grid-cols-1 gap-1.5 md:grid-cols-2 md:gap-2', cards ? 'md:gap-3 lg:grid-cols-3 xl:grid-cols-4' : 'lg:hidden')}>
            {active.length === 0 && <p className="col-span-full py-4 text-center text-sm text-muted-foreground">{t(labels.noActive)}</p>}
            {active.map(renderCard)}
            {inactive.length > 0 && (
              <>
                <button
                  type="button" onClick={() => setShowInactive((v) => !v)}
                  className="col-span-full flex w-full items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 text-xs font-medium text-muted-foreground hover:bg-accent sm:text-sm"
                >
                  {inactiveToggle}
                </button>
                {showInactive && inactive.map(renderCard)}
              </>
            )}
          </div>

          {!cards && <TableWrap widths={widths} stickyHeader>
            <thead className="sticky top-[var(--tx-header-h,0px)] z-10 bg-background text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
              <tr>
                {columns.map((c, i) => <th key={i} className="px-3 py-2 text-left font-medium">{t(c.header)}</th>)}
                <th className="px-3 py-2 text-left font-medium">{t('created')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {active.length === 0 && (
                <tr><td colSpan={COLS} className="px-3 py-4 text-center text-xs text-muted-foreground sm:text-sm">{t(labels.noActive)}</td></tr>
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
          </TableWrap>}
        </>
      )}

      <ListPagination query={query} className={PAGINATION_MOBILE} />

      <ConfirmDelete open={!!toDelete} what={toDelete ? title(toDelete) : ''} busy={deleting} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </div>
  );
}
