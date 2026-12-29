// Three weeks of one hall: the left half of a day is the morning, the right half the evening, 1 is taken.
const DAYS = [[0, 1], [0, 0], [0, 1], [1, 0], [0, 0], [0, 1], [1, 1], [0, 0], [0, 1], [0, 0], [1, 1], [0, 1], [0, 0], [0, 1], [1, 0], [0, 1], [0, 0], [0, 1], [1, 1], [0, 0], [1, 1]];

/** The day mark of the app as a picture, for the yellow panels */
export default function HallWeeks({ className = "" }: { className?: string }) {
  return (
    <span className={`hall-weeks ${className}`} aria-hidden>
      {DAYS.map((day, i) => <span key={i}>{day.map((taken, k) => <i key={k} data-taken={taken || undefined} />)}</span>)}
    </span>
  );
}
