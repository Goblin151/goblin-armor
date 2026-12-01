import { cx } from "../lib/format";

export interface ToggleProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
  size?: "sm" | "md";
}

export default function Toggle({ checked, onChange, disabled = false, label, size = "md" }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx("toggle", checked && "is-on", size === "sm" && "toggle-sm")}
      onClick={() => onChange(!checked)}
    />
  );
}
