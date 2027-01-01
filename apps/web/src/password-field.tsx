import { useId, useState } from "react";
import { Icon } from "./icons.tsx";

interface PasswordFieldProps {
  label: string;
  name: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  placeholder?: string;
}

export function PasswordField({ label, ...props }: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = `${visible ? "پنهان کردن" : "نمایش"} ${label}`;
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        type={visible ? "text" : "password"}
        dir="ltr"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={128}
        required
      />
      <button
        type="button"
        className="icon"
        aria-label={action}
        aria-controls={id}
        title={action}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setVisible((value) => !value)}
      >
        <Icon name={visible ? "eyeOff" : "eye"} />
      </button>
    </div>
  );
}
