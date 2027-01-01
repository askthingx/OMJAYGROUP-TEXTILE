'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronUp, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ListPagination, ListSearchBar } from '@/components/ui/list-controls';
import { useListQuery } from '@/hooks/use-list-query';
import { usePreloadNextPages } from '@/hooks/use-preload-next-pages';
import { paginateArray } from '@/lib/pagination';
import { asCategory, categoryKey } from '@/lib/categories';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Design } from '@/services/design.service';
import { useApp } from './provider';
import { ConfirmDelete } from './confirm-delete';
import { DesignPhoto } from './design-photo';
import { EmptyState, ListSkeleton, BAR_MOBILE, PAGINATION_MOBILE } from './ui-bits';

const stamp = (iso: string) => format(new Date(iso), 'd MMM yyyy');

/**
 * Every design as a photo gallery (the approved design): a grid of cards, each the picture with its
 * number and the day it was added. Search + "+ New design" above; inactive designs sit under a
 * collapsed row and cannot be picked for new work. Edit (change photo), active switch and delete are
 * on each card.
 */
export function DesignList({ refreshKey, onAdd, onEdit }: {
  refreshKey: number;
  onAdd: () => void;
  onEdit: (d: Design) => void;
}) {
  const { perms, t } = useApp();
  const query = useListQuery('designs');
  const { page, pageSize, setTotal } = query;
  const [rows, setRows] = useState<Design[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [toDelete, setToDelete] = useState<Design | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const d = await apiFetch<{ designs: Design[] }>(`/api/designs`);
      if (seq !== loadSeq.current) return;
      setRows(d.designs);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load, refreshKey, version]);

  const filtered = useMemo(() => {
    const q = query.search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((d) => d.design_no.toLowerCase().includes(q));
  }, [rows, query.search]);

  useEffect(() => { query.setPage(1); }, [query.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTotal(filtered.length); }, [filtered, setTotal]);

  const pageRows = useMemo(() => paginateArray(filtered, page, pageSize), [filtered, page, pageSize]);
  usePreloadNextPages(filtered, page, pageSize, (d) => [d]);

  const toggleActive = async (d: Design, active: boolean) => {
    setBusyId(d.id);
    try {
      await apiFetch(`/api/designs/${d.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: active }) });
      setRows((prev) => prev.map((x) => (x.id === d.id ? { ...x, is_active: active } : x)));
      toast.success(`${d.design_no}: ${active ? t('active') : t('inactive')}`);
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
      await apiFetch(`/api/designs/${toDelete.id}`, { method: 'DELETE' });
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

  const active = useMemo(() => pageRows.filter((d) => d.is_active), [pageRows]);
  const inactive = useMemo(() => pageRows.filter((d) => !d.is_active), [pageRows]);

  const card = (d: Design) => (
    <div key={d.id} className="tx-card t-shadow-sm overflow-hidden rounded-[14px] transition hover:-translate-y-0.5 md:rounded-[16px]">
      <DesignPhoto thumbUrl={d.thumbUrl} photoUrl={d.photoUrl} designNo={d.design_no} className="h-auto aspect-[2/1] w-full rounded-none border-0 md:aspect-[21/9]" />
      <div className="p-1.5 md:flex md:items-center md:gap-1 md:p-2">
        <div className="min-w-0 md:flex-1">
          <p className="truncate text-[length:var(--tx-fs-11,11px)] font-bold tabular-nums md:text-sm">
            {d.design_no}{asCategory(d.category) && <span className="ml-1.5 text-[length:var(--tx-fs-10,10px)] font-medium text-muted-foreground">· {t(categoryKey(asCategory(d.category)!))}</span>}{!d.is_active && <span className="ml-1.5 text-[length:var(--tx-fs-10,10px)] font-medium text-muted-foreground">· {t('inactive')}</span>}
          </p>
          <p className="hidden text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:block">{stamp(d.created_at)}</p>
        </div>
        <div className="mt-0.5 flex items-center gap-0.5 md:mt-0 md:gap-0.5">
          <p className="mr-auto whitespace-nowrap text-[length:var(--tx-fs-10,10px)] text-muted-foreground md:hidden">{stamp(d.created_at)}</p>
          {perms.can_edit_design && (
            busyId === d.id
              ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              : <Switch checked={d.is_active} onCheckedChange={(v) => toggleActive(d, v)} aria-label={`${d.design_no} ${t('active')}`} title={t('switchHint')} className="max-md:scale-75" />
          )}
          {perms.can_edit_design && (
            <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground md:h-7 md:w-7" aria-label={t('changePhoto')} title={t('changePhoto')} onClick={() => onEdit(d)}>
              <Pencil className="h-3.5 w-3.5 md:h-3.5 md:w-3.5" />
            </Button>
          )}
          {perms.can_delete_design && (
            <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive md:h-7 md:w-7" aria-label={t('delete')} title={t('delete')} onClick={() => setToDelete(d)}>
              <Trash2 className="h-3.5 w-3.5 md:h-3.5 md:w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ListSearchBar query={query} loading={loading} placeholder={t('searchDesigns')} className={BAR_MOBILE} phoneInline>
        {perms.can_add_design && (
          <Button size="sm" className="h-9" onClick={onAdd}><Plus className="mr-1.5 h-4 w-4" />{t('design')}</Button>
        )}
      </ListSearchBar>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : pageRows.length === 0 ? (
        <EmptyState title={query.search ? t('noResults') : t('noDesigns')} />
      ) : (
        <>
          {active.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground sm:text-sm">{t('noActiveDesigns')}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">{active.map(card)}</div>
          )}
          {inactive.length > 0 && (
            <>
              <button
                type="button" onClick={() => setShowInactive((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-xs font-medium text-muted-foreground hover:bg-accent sm:text-sm"
              >
                <span>{t('inactiveDesigns')} ({inactive.length})</span>
                {showInactive ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showInactive && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">{inactive.map(card)}</div>}
            </>
          )}
        </>
      )}

      <ListPagination query={query} className={PAGINATION_MOBILE} />

      <ConfirmDelete open={!!toDelete} what={toDelete?.design_no ?? ''} busy={deleting} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </div>
  );
}
