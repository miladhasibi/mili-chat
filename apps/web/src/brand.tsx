import type { ReactNode } from "react";
import { Icon } from "./icons.tsx";
import { chooseTheme, useTheme } from "./theme.ts";

const choices = [
  { value: "light", icon: "sun", label: "حالت روشن" },
  { value: "system", icon: "monitor", label: "هماهنگ با سیستم" },
  { value: "dark", icon: "moon", label: "حالت تاریک" },
] as const;

export function Brand({ children }: { children?: ReactNode }) {
  const theme = useTheme();
  return (
    <div className="brand">
      <span className="mark" aria-hidden="true">
        م
      </span>
      میلی چت
      {children}
      <fieldset className="themes" aria-label="ظاهر برنامه">
        {choices.map(({ value, icon, label }) => (
          <label key={value} title={label}>
            <input
              type="radio"
              name="theme"
              value={value}
              aria-label={label}
              checked={theme === value}
              onChange={() => chooseTheme(value)}
            />
            <Icon name={icon} />
          </label>
        ))}
      </fieldset>
    </div>
  );
}
