import { pageSize, type Message, type MessageChange, type Receipt } from "@mili/shared";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { refreshConversation } from "./conversations.ts";
import { api, client } from "./api.ts";

const key = (id: string) => ["messages", id];
interface HistoryPage {
  items: Message[];
  next?: number;
}
type History = InfiniteData<HistoryPage, number>;

export function useHistory(id: string) {
  return useInfiniteQuery({
    queryKey: key(id),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }): Promise<HistoryPage> => {
      const cursor = pageParam ? `?before=${pageParam}` : "";
      const items = await api<Message[]>(
        `conversations/${id}/messages${cursor}`,
        undefined,
        signal,
      );
      // A deletion must not change the cursor or make a full page look like the last page.
      return { items, next: items.length === pageSize ? items.at(-1)?.id : undefined };
    },
    getNextPageParam: (page) => page.next,
    staleTime: Infinity,
  });
}

function updateHistory(id: string, update: (data: History) => History) {
  const queryKey = key(id);
  const query = client.getQueryCache().find({ queryKey });
  if (!query) return;
  const apply = () => client.setQueryData<History>(queryKey, (old) => old && update(old));
  // fetchNextPage appends to the snapshot from the start of the request. Replay
  // any intervening socket events on that result, in arrival order.
  if (query.state.fetchStatus === "fetching") void query.promise?.then(apply, () => undefined);
  apply();
}

export function receiveMessage(message: Message) {
  updateHistory(message.conversationId, (data) => {
    const [head, ...rest] = data.pages;
    if (!head || data.pages.some((page) => page.items.some((m) => m.id === message.id)))
      return data;
    const items = [message, ...head.items].sort((a, b) => b.id - a.id);
    return { ...data, pages: [{ ...head, items }, ...rest] };
  });
}

export function markSeen({ conversationId, messageIds }: Receipt) {
  const ids = new Set(messageIds);
  updateHistory(conversationId, (data) => ({
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((row) => (ids.has(row.id) ? { ...row, seen: true } : row)),
    })),
  }));
}

export function changeMessage(change: MessageChange) {
  const quote =
    change.action === "edit" ? Array.from(change.text).slice(0, 120).join("") : undefined;
  updateHistory(change.conversationId, (data) => ({
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.flatMap((row) => {
        if (row.id === change.id) {
          if (change.action === "delete") return [];
          if (row.editedAt && Date.parse(row.editedAt) > Date.parse(change.editedAt)) return row;
          return { ...row, text: change.text, editedAt: change.editedAt };
        }
        return row.replyId === change.id ? { ...row, quote } : row;
      }),
    })),
  }));
  if (change.action === "edit") void refreshConversation(change.conversationId);
  else {
    // Deleting the last message can move this room beyond the loaded pages.
    void client.cancelQueries({ queryKey: ["conversations", change.conversationId] });
    void client.invalidateQueries({ queryKey: ["conversations"] });
  }
  client.removeQueries({ queryKey: ["search"], type: "inactive" });
  void client.invalidateQueries({ queryKey: ["search"] });
}
