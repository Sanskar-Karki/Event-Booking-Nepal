/**
 * An icon button that goes one step further: a month, a photo, ten guests.
 * At the end it only looks switched off. A button that is really disabled would throw the keyboard out of its place.
 */
export default function Step({ label, end, onClick, children }: { label: string; end: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} aria-disabled={end || undefined} onClick={() => { if (!end) onClick(); }}>
      {children}
    </button>
  );
}
