import type { Conversation, ConversationPage } from "@mili/shared";
import { CancelledError, useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { api, client } from "./api.ts";

const queryKey = ["conversations"];
type Chats = InfiniteData<ConversationPage, string>;

export function useConversations() {
  return useInfiniteQuery({
    queryKey,
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      api<ConversationPage>(
        `conversations?after=${encodeURIComponent(pageParam)}`,
        undefined,
        signal,
      ),
    getNextPageParam: (page) => page.next,
  });
}

export function conversationQuery(id: string) {
  return {
    queryKey: [...queryKey, id],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      api<Conversation | null>(`conversations/${encodeURIComponent(id)}`, undefined, signal),
    staleTime: 0,
  };
}

// A new message or receipt in a loaded room only needs one summary, even
// after scrolling through many pages. Keep the cursor at the original boundary.
export async function refreshConversation(id: string) {
  const reload = () => client.invalidateQueries({ queryKey });
  const state = client.getQueryState<Chats>(queryKey);
  const loaded = state?.data?.pages.some((page) => page.conversations.some((row) => row.id === id));
  if (!loaded || state?.fetchStatus !== "idle") return reload();
  const options = conversationQuery(id);
  await client.cancelQueries({ queryKey: options.queryKey });
  try {
    const updated = await client.query({ ...options, retry: false });
    if (!updated || client.isFetching({ queryKey, exact: true })) return await reload();
    client.setQueryData<Chats>(queryKey, (data) => {
      if (!data) return;
      const rows = data.pages.flatMap((page) => page.conversations);
      const index = rows.findIndex((row) => row.id === id);
      const previous = rows[index];
      if (!previous || previous.latest > updated.latest) return data;
      rows[index] = updated;
      if (previous.latest !== updated.latest) rows.sort((a, b) => b.latest - a.latest);
      const delta = updated.unreadCount - previous.unreadCount;
      let offset = 0;
      const pages = data.pages.map((page) => {
        const conversations = rows.slice(offset, offset + page.conversations.length);
        offset += conversations.length;
        return { ...page, conversations, totalUnread: page.totalUnread + delta };
      });
      return { ...data, pages };
    });
  } catch (error) {
    if (!(error instanceof CancelledError)) await reload();
  }
}
