import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useRef, type ReactNode } from "react";

interface Pagination {
  isPending: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  isError: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => Promise<unknown>;
  refetch: () => Promise<unknown>;
}

export function PageStatus({ query }: { query: Pagination }) {
  if (query.isError)
    return (
      <button
        type="button"
        className="page-status"
        onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
      >
        خطا در دریافت اطلاعات. تلاش دوباره
      </button>
    );
  if (query.isPending || query.isFetchingNextPage)
    return (
      <output className="page-status">
        <span className="spinner" />
        <span className="sr-only">در حال بارگذاری…</span>
      </output>
    );
  return null;
}

export function VirtualList<T extends { id: string | number }>({
  items,
  query,
  className,
  estimate,
  children,
}: {
  items: T[];
  query: Pagination;
  className: string;
  estimate: number;
  children: (item: T) => ReactNode;
}) {
  const parent = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line react/incompatible-library -- Read the mutable virtualizer directly on every render.
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => parent.current,
    estimateSize: () => estimate,
    getItemKey: useCallback((index: number) => items[index]?.id ?? index, [items]),
    overscan: 4,
  });
  const visible = list.getVirtualItems();
  const last = visible.at(-1)?.index;
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (last !== undefined && last >= items.length - 1 && hasNextPage && !isFetching && !isError)
      void fetchNextPage();
  }, [last, items.length, hasNextPage, isFetching, isError, fetchNextPage]);
  return (
    <div ref={parent} className={`virtual-list ${className}`}>
      <div className="virtual-space" style={{ height: list.getTotalSize() }}>
        {visible.map((row) => {
          const item = items[row.index];
          return (
            item && (
              <div
                key={row.key}
                className="virtual-row"
                data-index={row.index}
                ref={list.measureElement}
                style={{ transform: `translateY(${row.start}px)` }}
              >
                {children(item)}
              </div>
            )
          );
        })}
      </div>
      <PageStatus query={query} />
    </div>
  );
}
