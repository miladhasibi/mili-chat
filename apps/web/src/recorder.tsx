import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons.tsx";

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}
interface Props {
  limit: number;
  ready: (file: File) => void;
  disabled: boolean;
}
export function Recorder({ limit, ready, disabled }: Props) {
  const active = useRef<MediaRecorder | null>(null);
  const mounted = useRef(true);
  const [waiting, setWaiting] = useState(false);
  const [elapsed, setElapsed] = useState<number>();
  const [error, setError] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recording = active.current;
      if (recording) {
        recording.onstop = null;
        if (recording.state !== "inactive") recording.stop();
        stopTracks(recording.stream);
      }
    };
  }, []);
  const recording = elapsed !== undefined;
  useEffect(() => {
    if (!recording) return;
    const clock = setInterval(() => setElapsed((t) => (t ?? 0) + 1), 1000);
    const max = setTimeout(
      () => {
        if (active.current?.state === "recording") active.current.stop();
      },
      limit * 1000 - 250,
    );
    return () => {
      clearInterval(clock);
      clearTimeout(max);
    };
  }, [recording, limit]);
  function cancel() {
    const recorder = active.current;
    if (recorder) {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      stopTracks(recorder.stream);
      active.current = null;
    }
    setElapsed(undefined);
  }
  async function start() {
    setWaiting(true);
    let stream: MediaStream | undefined;
    try {
      if (typeof MediaRecorder === "undefined") throw new Error("unsupported");
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(
        (type) => MediaRecorder.isTypeSupported(type),
      );
      if (!mimeType || !navigator.mediaDevices) throw new Error("unsupported");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stopTracks(stream);
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType });
      const pieces: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) pieces.push(event.data);
      };
      recorder.onstop = () => {
        stopTracks(recorder.stream);
        active.current = null;
        setElapsed(undefined);
        if (pieces.length) ready(new File(pieces, "پیام صوتی", { type: mimeType }));
      };
      recorder.onerror = () => {
        cancel();
        setError("ضبط قطع شد. دوباره تلاش کنید.");
      };
      active.current = recorder;
      recorder.start();
      setElapsed(0);
    } catch (reason) {
      if (stream) stopTracks(stream);
      setError(
        reason instanceof Error && reason.message === "unsupported"
          ? "ضبط صدا در این مرورگر در دسترس نیست."
          : "دسترسی به میکروفون و اتصال امن را بررسی کنید.",
      );
    } finally {
      setWaiting(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="icon"
        aria-label="ضبط ویس"
        disabled={disabled || waiting || recording}
        onClick={() => void start()}
      >
        <Icon name="mic" />
      </button>
      {recording && (
        <div className="recording">
          <button type="button" className="icon" aria-label="لغو ضبط" onClick={cancel}>
            <Icon name="close" />
          </button>
          <output className="text-rose-600" dir="ltr">
            ● {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </output>
          <button type="button" className="primary" onClick={() => active.current?.stop()}>
            توقف ضبط
          </button>
        </div>
      )}
      {error && (
        <div className="preview" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}>
            بستن
          </button>
        </div>
      )}
    </>
  );
}
