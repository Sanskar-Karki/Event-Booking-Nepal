import { dial } from "@/shared/phone";

/** The page around signing in, opening an account and choosing a venue */
export function Door({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return (
    <main className="login">
      <div className={`login-box${wide ? " is-wide" : ""}`}>
        <div className="login-brand">
          <Mark size={28} />
          <span>
            Sewa <span className="logo-sub">for Business</span>
          </span>
        </div>
        {children}
      </div>
    </main>
  );
}

/** The Sewa mark: a blue tile with a window, as on the public site */
export function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className="mark">
      <rect width="20" height="20" rx="6" fill="var(--accent)" />
      <rect x="0.5" y="0.5" width="19" height="19" rx="5.5" fill="none" stroke="rgba(57,62,70,0.12)" />
      <rect x="6" y="6" width="8" height="8" rx="2" fill="var(--on-accent)" />
    </svg>
  );
}

/** The words of SERVICE_CONTACT, with the phone numbers and addresses in them to press. A comma stays with what is before it. */
export function Contact({ text }: { text: string }) {
  return text.split(/((?:[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\+?\d[\d -]{5,}\d)[,.;:)]*)/).map((part, i) => {
    if (i % 2 === 0) return part;
    const [, to, after] = /^(.*?)([,.;:)]*)$/.exec(part)!;
    return (
      <span key={i} className="unbroken">
        <a className="link-btn" href={to.includes("@") ? `mailto:${to}` : dial(to)}>{to}</a>
        {after}
      </span>
    );
  });
}
