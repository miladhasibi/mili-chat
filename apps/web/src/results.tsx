import { normalize, type Message, pageSize } from "@mili/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { VirtualList } from "./virtual-list.tsx";
import { api } from "./api.ts";

export function Results({
  query,
  room,
  choose,
}: {
  query: string;
  room?: string;
  choose: (hit: Message) => void;
}) {
  const result = useInfiniteQuery({
    queryKey: ["search", query, room],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ q: query });
      if (room) params.set("conversationId", room);
      if (pageParam) params.set("before", String(pageParam));
      return api<Message[]>(`search?${params.toString()}`, undefined, signal);
    },
    getNextPageParam: (items) => (items.length === pageSize ? items.at(-1)?.id : undefined),
    staleTime: 0,
  });
  const found = result.data?.pages.flat() ?? [];
  return (
    <div className="results">
      <h3>{result.isPending ? "در حال جست‌وجو…" : found.length ? "پیام‌ها" : "پیامی پیدا نشد"}</h3>
      <VirtualList
        key={query}
        className="search-messages"
        items={found}
        query={result}
        estimate={54}
      >
        {(msg) => {
          const offset = Math.max(0, normalize(msg.text).indexOf(normalize(query)));
          return (
            <button type="button" className="contact" onClick={() => choose(msg)}>
              <span dir="auto">
                {msg.text.slice(Math.max(0, offset - 20), offset)}
                <mark>{msg.text.slice(offset, offset + query.length)}</mark>
                {msg.text.slice(offset + query.length, offset + query.length + 40)}
              </span>
            </button>
          );
        }}
      </VirtualList>
    </div>
  );
}
