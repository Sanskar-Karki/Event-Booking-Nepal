"use client";

import { useEffect, useRef, useState } from "react";

export type Step = { kicker: string; title: string; text: string; visual: React.ReactNode };

export default function Story({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // The active step is the one whose text sits closest to the middle of the screen.
    // The progress line shows how far the reader is through the list.
    const onScroll = () => {
      const el = list.current;
      if (!el) return;
      const mid = window.innerHeight / 2;
      let best = 0, bestD = Infinity;
      refs.current.forEach((li, i) => {
        const t = li?.querySelector(".story-title");
        if (!t) return;
        const r = t.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestD) { bestD = d; best = i; }
      });
      setActive(best);
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (mid - r.top) / r.height));
      el.style.setProperty("--p", String(p));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);

  return (
    <div className="story">
      <ol className="story-steps" ref={list}>
        {steps.map((s, i) => (
          <li key={s.title} ref={(el) => { refs.current[i] = el; }} data-i={i} className={i === active ? "is-active" : ""}>
            <span className="story-num mono">{String(i + 1).padStart(2, "0")}</span>
            <p className="story-kicker">{s.kicker}</p>
            <h3 className="story-title">{s.title}</h3>
            <p className="story-text">{s.text}</p>
            <div className="story-inline">{s.visual}</div>
          </li>
        ))}
      </ol>
      <div className="story-stage" aria-hidden>
        <div className="story-sticky">
          {steps.map((s, i) => (
            <div key={s.title} className={`story-frame${i === active ? " is-active" : ""}${i < active ? " is-past" : ""}`}>{s.visual}</div>
          ))}
          <div className="story-dots">
            {steps.map((s, i) => <span key={s.title} className={i <= active ? "on" : ""} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
