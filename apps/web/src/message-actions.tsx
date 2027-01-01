import { useMutation } from "@tanstack/react-query";
import type { Message, MessageAction, MessageChange } from "@mili/shared";
import { useEffect, useRef, useState } from "react";
import { api } from "./api.ts";
import { changeMessage } from "./history.ts";
import { Icon } from "./icons.tsx";

export function MessageActions({
  message,
  mine,
  online,
  close,
}: {
  message: Message;
  mine: boolean;
  online: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"options" | "edit" | "delete">("options");
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: (action: MessageAction) =>
      api<MessageChange>(`conversations/${message.conversationId}/messages/${message.id}`, action),
    onSuccess: (change) => {
      changeMessage(change);
      close();
    },
  });
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const busy = mutation.isPending;
  const title = mode === "edit" ? "ویرایش پیام" : mode === "delete" ? "حذف پیام" : "گزینه‌های پیام";
  return (
    <dialog
      ref={ref}
      className="message-dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="flex items-center justify-between">
        <h2>{title}</h2>
        <button type="button" className="icon" aria-label="بستن" disabled={busy} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {mode === "edit" ? (
        <EditForm
          original={message.text}
          disabled={!online || busy}
          save={(text) => mutation.mutate({ action: "edit", text })}
        />
      ) : (
        <>
          <p dir="auto" className="truncate">
            {message.text}
          </p>
          {mode === "options" ? (
            <>
              {mine && !message.attachmentId && (
                <button type="button" className="option" onClick={() => setMode("edit")}>
                  ویرایش پیام
                </button>
              )}
              <button
                type="button"
                className="option destructive"
                onClick={() => setMode("delete")}
              >
                حذف پیام
              </button>
            </>
          ) : (
            <>
              <p>پس از حذف، بازگرداندن پیام ممکن نیست.</p>
              <button
                type="button"
                className="option"
                disabled={!online || busy}
                onClick={() => mutation.mutate({ action: "delete", scope: "me" })}
              >
                حذف برای من
              </button>
              {mine && (
                <button
                  type="button"
                  className="option destructive"
                  disabled={!online || busy}
                  onClick={() => mutation.mutate({ action: "delete", scope: "everyone" })}
                >
                  حذف برای هر دو طرف
                </button>
              )}
            </>
          )}
        </>
      )}
      {!online && <p role="alert">اتصال برقرار نیست.</p>}
      {mutation.isError && <p role="alert">{mutation.error.message}</p>}
      {busy && (
        <output className="page-status">
          <span className="spinner" />
          در حال انجام…
        </output>
      )}
    </dialog>
  );
}

function EditForm({
  original,
  disabled,
  save,
}: {
  original: string;
  disabled: boolean;
  save: (text: string) => void;
}) {
  const [text, setText] = useState(original);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(text);
      }}
    >
      <textarea
        aria-label="متن پیام"
        rows={4}
        dir="auto"
        maxLength={4000}
        required
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <button
        type="submit"
        className="primary"
        disabled={disabled || !text.trim() || text.trim() === original}
      >
        ذخیرهٔ تغییرات
      </button>
    </form>
  );
}
