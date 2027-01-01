import emojiRegex from "emoji-regex";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Icon } from "./icons.tsx";
import { useTheme } from "./theme.ts";

const Picker = lazy(async () => {
  const {
    default: EmojiPicker,
    EmojiStyle,
    SuggestionMode,
    Categories,
    Theme,
  } = await import("emoji-picker-react");
  const themes = { system: Theme.AUTO, light: Theme.LIGHT, dark: Theme.DARK };
  const ThemedPicker = ({ insert }: { insert: (emoji: string) => void }) => (
    <EmojiPicker
      theme={themes[useTheme()]}
      width="100%"
      height="100%"
      emojiStyle={EmojiStyle.TWITTER}
      emojiVersion="15.0"
      categories={[
        { category: Categories.SUGGESTED, name: "اخیراً استفاده‌شده" },
        { category: Categories.SMILEYS_PEOPLE, name: "شکلک‌ها و افراد" },
        { category: Categories.ANIMALS_NATURE, name: "حیوانات و طبیعت" },
        { category: Categories.FOOD_DRINK, name: "غذا و نوشیدنی" },
        { category: Categories.TRAVEL_PLACES, name: "سفر و مکان‌ها" },
        { category: Categories.ACTIVITIES, name: "فعالیت‌ها" },
        { category: Categories.OBJECTS, name: "اشیا" },
        { category: Categories.SYMBOLS, name: "نشانه‌ها" },
        { category: Categories.FLAGS, name: "پرچم‌ها" },
      ]}
      getEmojiUrl={source}
      lazyLoadEmojis
      suggestedEmojisMode={SuggestionMode.RECENT}
      previewConfig={{ showPreview: false }}
      searchPlaceHolder="جست‌وجوی ایموجی"
      onEmojiClick={(item) => insert(item.emoji)}
    />
  );
  return { default: ThemedPicker };
});
function source(code: string) {
  const key = code
    .split("-")
    .map((part) => Number.parseInt(part, 16).toString(16))
    .join("-");
  return `/emoji/${key.includes("200d") ? key : key.replaceAll("-fe0f", "")}.svg`;
}
function Glyph({ emoji }: { emoji: string }) {
  const [failed, setFailed] = useState(false);
  const code = Array.from(emoji)
    .map((part) => part.codePointAt(0)?.toString(16))
    .join("-");
  if (failed) return emoji;
  return (
    <img
      alt={emoji}
      src={source(code)}
      loading="lazy"
      className="glyph"
      onError={() => setFailed(true)}
    />
  );
}
export function MessageText({ text }: { text: string }) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(emojiRegex())) {
    parts.push(text.slice(start, match.index), <Glyph key={match.index} emoji={match[0]} />);
    start = match.index + match[0].length;
  }
  return (
    <div dir="auto">
      {parts}
      {text.slice(start)}
    </div>
  );
}
export function EmojiButton({ insert }: { insert: (emoji: string) => void }) {
  const [visible, setVisible] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible) return;
    function dismiss(e: PointerEvent) {
      if (e.target instanceof Node && !panel.current?.contains(e.target)) setVisible(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      setVisible(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [visible]);
  return (
    <div ref={panel}>
      <button
        type="button"
        className="icon"
        aria-expanded={visible}
        aria-label="ایموجی"
        onClick={() => setVisible(!visible)}
      >
        <Icon name="smile" />
      </button>
      {visible && (
        <div className="emoji-panel" dir="ltr">
          <Suspense fallback="…">
            <Picker insert={insert} />
          </Suspense>
        </div>
      )}
    </div>
  );
}
