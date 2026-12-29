"use client";

import { useEffect, useRef, useState } from "react";

export type Step = { title: string; text: string; shot: React.ReactNode; paper?: React.ReactNode };

/**
 * One event, step by step. On a wide screen the phone stays in place and changes with the step that is in the
 * middle of the screen. On a small one the steps are cards to swipe, each with its own picture.
 */
export default function Story({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const items = [...(list.current?.children ?? [])];
    const watch = new IntersectionObserver((seen) => {
      for (const s of seen) if (s.isIntersecting) setActive(items.indexOf(s.target));
    }, { rootMargin: "-50% 0px -50% 0px" });
    items.forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, []);

  // Where the steps are a strip to swipe, the arrow keys have to reach it too
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const set = () => { if (wide.matches) list.current?.removeAttribute("tabindex"); else list.current?.setAttribute("tabindex", "0"); };
    set();
    wide.addEventListener("change", set);
    return () => wide.removeEventListener("change", set);
  }, []);

  return (
    <div className="story">
      <ol className="story-steps" ref={list} aria-label="One wedding, step by step">
        {steps.map((s, i) => (
          <li key={s.title} data-active={i === active || undefined}>
            <div className="phone">{s.shot}</div>
            <span className="story-n" aria-hidden>{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
      <div className="story-stage" aria-hidden>
        <div className="story-place">
          {steps.map((s, i) => (
            <div key={s.title} className="story-frame" data-active={i === active || undefined}>
              <div className="phone">{s.shot}</div>
              {s.paper && <div className="paper">{s.paper}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
