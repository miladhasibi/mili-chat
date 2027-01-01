import { pageSize, type Message } from "@mili/shared";
import { useEffect, type RefObject } from "react";
import { api } from "./api.ts";
import { markSeen } from "./history.ts";

export function useReadReceipts(
  timeline: RefObject<HTMLDivElement | null>,
  conversationId: string,
  online: boolean,
  { rows, mounted }: { rows: Message[]; mounted: number[] },
) {
  useEffect(() => {
    const root = timeline.current;
    if (!root || !online || !mounted.length || !rows.length) return;
    const bubbles = root.querySelectorAll<HTMLElement>("[data-unseen]");
    if (!bubbles.length) return;
    const visible = new Set<number>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const active = () => !disposed && visible.size > 0 && !document.hidden && document.hasFocus();
    function schedule() {
      if (!timer && active()) timer = setTimeout(report, 150);
    }
    function report() {
      timer = undefined;
      if (!active()) return;
      const messageIds = [...visible].slice(0, pageSize);
      void api(`conversations/${conversationId}/read`, { messageIds })
        .then(() => markSeen({ conversationId, messageIds }))
        .catch(() => {
          if (!disposed) timer = setTimeout(report, 3000);
        });
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = Number((entry.target as HTMLElement).dataset.unseen);
          if (entry.intersectionRatio >= 0.01) visible.add(id);
          else visible.delete(id);
        }
        schedule();
      },
      // Exclude the bubble padding at the edges, including for very tall messages.
      { root, rootMargin: "-14px 0px", threshold: 0.01 },
    );
    for (const bubble of bubbles) observer.observe(bubble);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      disposed = true;
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [conversationId, online, rows, timeline, mounted]);
}
