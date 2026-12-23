/** Page sizes the lists offer. */
export const ALLOWED_PAGE_SIZES = [50, 100, 500, 1000] as const;
export const DEFAULT_PAGE_SIZE = 50;

export interface PageParams {
  page: number;
  /** undefined = the whole list (pickers). */
  pageSize: number | undefined;
  search: string | undefined;
}

export function parsePageParams(query: URLSearchParams): PageParams {
  const page = parseInt(query.get('page') || '1', 10);
  const pageSize = parseInt(query.get('pageSize') || '', 10);
  return {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: (ALLOWED_PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : undefined,
    search: query.get('search')?.trim() || undefined,
  };
}

/** One page of an in-memory list; the whole list when no size is given. */
export function paginateArray<T>(rows: T[], page: number, pageSize?: number): T[] {
  if (!pageSize || pageSize <= 0) return rows;
  const from = (Math.max(1, page) - 1) * pageSize;
  return rows.slice(from, from + pageSize);
}
