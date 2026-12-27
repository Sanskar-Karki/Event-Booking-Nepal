import { ChevronDown } from "lucide-react";

/** The face of every custom dropdown: optional icon, optional small caption, the value, a chevron. */
export function TriggerFace({ icon, caption, value, placeholder }: { icon?: React.ReactNode; caption?: string; value?: React.ReactNode; placeholder: string }) {
  return (
    <>
      {icon}
      <span className="trigger-text">
        {caption && <span className="trigger-caption">{caption}</span>}
        <span className={value ? "trigger-value" : "trigger-value is-empty"}>{value || placeholder}</span>
      </span>
      <ChevronDown size={14} strokeWidth={1.5} aria-hidden className="trigger-chev" />
    </>
  );
}
