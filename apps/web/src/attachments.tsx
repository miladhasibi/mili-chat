/* oxlint-disable jsx-a11y/media-has-caption -- Private user recordings do not include caption tracks. */
import type { Limits, Message } from "@mili/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "./api.ts";
import { Icon } from "./icons.tsx";

export function Attachment({ msg }: { msg: Message }) {
  const url = `/api/attachments/${msg.attachmentId}`;
  if (msg.mime?.startsWith("video/"))
    return <video playsInline controls preload="metadata" src={url} aria-label="ویدیو" />;
  return (
    <a target="_blank" rel="noreferrer" href={url}>
      <img src={url} alt="تصویر" loading="lazy" />
    </a>
  );
}
interface Props {
  room: string;
  disabled: boolean;
  send: (text: string, attachmentId?: string) => void;
}
export function Upload({ room, disabled, send }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number>();
  const [preview, setPreview] = useState("");
  const limits = useQuery({
    queryKey: ["limits"],
    queryFn: () => api<Limits>("attachments/limits"),
  });
  const kind = file?.type.startsWith("image/") ? "image" : "video";
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    function drop(event: DragEvent) {
      event.preventDefault();
      const item = event.dataTransfer?.files[0];
      if (item && !request.current) {
        setError("");
        setFile(item);
      }
    }
    const drag = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", drag);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("drop", drop);
      window.removeEventListener("dragover", drag);
      request.current?.abort();
    };
  }, []);
  function cancel() {
    request.current?.abort();
    request.current = null;
    setProgress(undefined);
    setFile(undefined);
    setError("");
  }
  function submit() {
    if (!file || !limits.data) return;
    if (file.size > limits.data[kind]) {
      setError("حجم فایل بیشتر از حد مجاز است.");
      return;
    }
    setProgress(0);
    setError("");
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("POST", `/api/attachments/${room}?kind=${kind}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded * 100) / e.total));
    };
    const fail = () => {
      request.current = null;
      setProgress(undefined);
      setError(xhr.status === 415 ? "قالب فایل معتبر نیست." : "ارسال انجام نشد. دوباره تلاش کنید.");
    };
    xhr.onerror = fail;
    xhr.onload = () => {
      const result = xhr.response as { id?: string } | null;
      if (xhr.status !== 201 || !result?.id) {
        fail();
        return;
      }
      send(kind === "image" ? "تصویر" : "ویدیو", result.id);
      cancel();
    };
    xhr.send(file);
  }
  return (
    <>
      <input
        hidden
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
        onChange={(event) => {
          setFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        className="icon"
        aria-label="پیوست"
        onClick={() => input.current?.click()}
      >
        <Icon name="paperclip" />
      </button>
      {file && (
        <div className="preview">
          {kind === "image" ? (
            <img src={preview} alt="پیش‌نمایش" />
          ) : (
            <video controls playsInline src={preview} />
          )}
          <small dir="auto" className="truncate">
            {file.name}
          </small>
          {error && <span role="alert">{error}</span>}
          {progress !== undefined && <progress value={progress} max="100" />}
          <div className="flex items-center justify-between">
            <button type="button" className="icon" aria-label="لغو" onClick={cancel}>
              <Icon name="close" />
            </button>
            <button
              type="button"
              className="primary"
              disabled={disabled || progress !== undefined || !limits.data}
              onClick={submit}
            >
              {error ? "تلاش دوباره" : "ارسال فایل"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
