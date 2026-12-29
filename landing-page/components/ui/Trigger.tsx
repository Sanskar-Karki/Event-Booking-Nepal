import { ChevronDown } from "lucide-react";

/** What every field that drops down shows: an icon, a small caption, the value and an arrow */
export default function Trigger({ icon, caption, value, empty }: { icon?: React.ReactNode; caption: string; value?: React.ReactNode; empty?: string }) {
  return (
    <>
      {icon}
      <span className="trigger-text">
        <span className="trigger-caption">{caption} </span>
        <span className={value ? "trigger-value" : "trigger-value is-empty"}>{value || empty}</span>
      </span>
      <ChevronDown size={16} strokeWidth={1.5} aria-hidden className="trigger-arrow" />
    </>
  );
}
