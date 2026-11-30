import type { PaginatedResponse } from '@/types/domain';

/**
 * Fetches all pages sequentially using a fixed page size until `total` items are collected.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<PaginatedResponse<T>>,
  pageSize = 200,
): Promise<T[]> {
  const first = await fetchPage(1, pageSize);
  const all = [...first.items];
  const effectiveSize = first.page_size > 0 ? first.page_size : pageSize;
  const totalPages = Math.ceil(first.total / effectiveSize);
  for (let page = 2; page <= totalPages; page += 1) {
    const next = await fetchPage(page, effectiveSize);
    all.push(...next.items);
  }
  return all;
}
