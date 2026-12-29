/** One day of one hall: left is the morning, right is the evening, filled is taken. The same mark as in the venue app. */
export default function Halves({ morning, evening }: { morning: boolean; evening: boolean }) {
  return (
    <span className="halves" aria-hidden>
      <i data-taken={morning || undefined} />
      <i data-taken={evening || undefined} />
    </span>
  );
}
