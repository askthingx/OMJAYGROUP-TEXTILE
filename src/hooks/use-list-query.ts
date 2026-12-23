'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { DEFAULT_PAGE_SIZE } from '@/lib/pagination';

/**
 * Search + pagination state for a server-paginated list, matching the POS
 * Customers behaviour: the search box is debounced (400ms) and any change to
 * the query or the page size snaps back to page 1, so you can never land on
 * page 7 of a 2-page result.
 *
 * `appliedSearch`, `page` and `pageSize` are what the fetch should depend on;
 * `search` is only the input's value.
 */
export function useListQuery(initialPageSize: number = DEFAULT_PAGE_SIZE) {
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [total, setTotal] = useState(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onSearchChange = useCallback((value: string) => {
    setSearch(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      setPage(1);
      setAppliedSearch(value);
    }, 400);
  }, []);

  const onPageSizeChange = useCallback((value: string) => {
    setPage(1);
    setPageSize(parseInt(value, 10));
  }, []);

  const derived = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return {
      totalPages,
      rangeStart: total === 0 ? 0 : (page - 1) * pageSize + 1,
      rangeEnd: Math.min(page * pageSize, total),
    };
  }, [total, page, pageSize]);

  const prevPage = useCallback(() => setPage((p) => Math.max(1, p - 1)), []);
  const nextPage = useCallback(
    () => setPage((p) => Math.min(Math.max(1, Math.ceil(total / pageSize)), p + 1)),
    [total, pageSize],
  );

  /** Build the shared `?search=&page=&pageSize=` params onto an existing set. */
  const applyParams = useCallback((params: URLSearchParams) => {
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    if (appliedSearch) params.set('search', appliedSearch);
    return params;
  }, [page, pageSize, appliedSearch]);

  return {
    search, appliedSearch, page, pageSize, total,
    setPage, setTotal,
    onSearchChange, onPageSizeChange, prevPage, nextPage, applyParams,
    ...derived,
  };
}

export type ListQuery = ReturnType<typeof useListQuery>;
