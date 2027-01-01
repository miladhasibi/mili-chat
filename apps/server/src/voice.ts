import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { limits } from "./config.ts";

const execute = promisify(execFile);
const format = new Map([
  ["video/webm", "matroska"],
  ["audio/webm", "matroska"],
  ["audio/mp4", "mov"],
  ["video/mp4", "mov"],
  ["audio/ogg", "ogg"],
  ["audio/opus", "ogg"],
  ["audio/x-m4a", "mov"],
]);

// Chrome recordings may not include a duration. Decode a bounded interval and
// measure the normalized audio instead of trusting the container's metadata.
export async function voice(path: string, mime: string) {
  const demux = format.get(mime);
  if (!demux) return null;
  const output = `${path}.m4a`;
  try {
    await execute(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-threads",
        "1",
        "-f",
        demux,
        "-i",
        path,
        "-map",
        "0:a:0",
        "-vn",
        "-map_metadata",
        "-1",
        "-ac",
        "1",
        "-ar",
        "44100",
        "-c:a",
        "aac",
        "-b:a",
        "80k",
        "-t",
        String(limits.voiceSeconds + 1),
        "-movflags",
        "+faststart",
        output,
      ],
      { timeout: 60_000 },
    );
    const result = await execute(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", output],
      { timeout: 5000 },
    );
    const seconds = Number(result.stdout);
    if (!(seconds > 0 && seconds <= limits.voiceSeconds)) return null;
    return { path: output, mime: "audio/mp4" };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw error;
    return null;
  }
}

// Use an explicit demuxer so a disguised playlist cannot initiate remote reads.
const visuals = new Map([
  ["image/png", "png_pipe"],
  ["image/webp", "webp_pipe"],
  ["image/jpeg", "jpeg_pipe"],
  ["image/gif", "gif"],
  ["video/mp4", "mov"],
  ["video/webm", "matroska"],
]);
export async function validVisual(path: string, mime: string) {
  const demux = visuals.get(mime);
  if (!demux) return false;
  try {
    const result = await execute(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        demux,
        "-select_streams",
        "V:0",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=p=0",
        path,
      ],
      { timeout: 10000 },
    );
    const [width, height] = result.stdout.trim().split(",").map(Number);
    return Boolean(width && height && width * height <= 100_000_000);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw error;
    return false;
  }
}
