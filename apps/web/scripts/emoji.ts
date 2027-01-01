import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Copy only the pinned artwork. The picker supplies its dataset inside the JS bundle.
export function copyEmoji(target: string) {
  const source = "node_modules/@twemoji/svg";
  mkdirSync(target, { recursive: true });
  for (const file of readdirSync(source)) {
    if (file.endsWith(".svg")) copyFileSync(join(source, file), join(target, file));
  }
}
