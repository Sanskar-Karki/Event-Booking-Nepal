"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import HallWeeks from "./HallWeeks";
import ThemeToggle from "./ThemeToggle";

const DOORS = [
  { href: "/venues", title: "I’m planning an event", text: "See photos, prices and free dates", go: "See the venues", wipe: "var(--bg)", ink: "var(--text)", opening: "Finding venues" },
  { href: "/business", title: "I run a venue", text: "See the app for bookings and accounts", go: "See the app", wipe: "#FFD369", ink: "#393E46", opening: "Opening Sewa for Business" },
] as const;

// Days of a hall. The left half is the morning, the right half the evening, 1 is taken.
const WEEK = [[0, 1], [0, 0], [1, 1], [0, 1], [0, 0], [0, 1], [1, 1]];

const SEEN = "sewa-intro";
/** When the last part has come in, in milliseconds */
const LENGTH = 2700;

export default function Intro({ photo }: { photo: string }) {
  const router = useRouter();
  const [active, setActive] = useState(0);
  // full: the first visit. fast: later ones. done: everything stands where it belongs.
  const [pace, setPace] = useState<"full" | "fast" | "done">("full");
  const [leaving, setLeaving] = useState<number | null>(null);
  const doors = useRef<(HTMLAnchorElement | null)[]>([]);
  const wipe = useRef<HTMLDivElement>(null);

  useEffect(() => {
    DOORS.forEach((d) => router.prefetch(d.href));
    const seen = sessionStorage.getItem(SEEN);
    if (seen) setPace("fast");
    const end = window.setTimeout(() => { sessionStorage.setItem(SEEN, "1"); setPace("done"); }, seen ? 900 : LENGTH);
    return () => clearTimeout(end);
  }, [router]);

  // The chosen card grows over the whole screen, and the page changes behind it
  const choose = useCallback((i: number) => {
    if (leaving !== null) return;
    sessionStorage.setItem(SEEN, "1");
    const door = DOORS[i], card = doors.current[i], w = wipe.current;
    if (!card || !w || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { router.push(door.href); return; }
    setActive(i);
    setLeaving(i);
    const r = card.getBoundingClientRect();
    w.style.setProperty("--wipe", door.wipe);
    w.style.setProperty("--ink", door.ink);
    w.style.transition = "none";
    w.style.clipPath = `inset(${r.top}px ${window.innerWidth - r.right}px ${window.innerHeight - r.bottom}px ${r.left}px round 20px)`;
    w.dataset.on = "";
    void w.offsetWidth; // the start has to be drawn before it can move
    w.style.transition = "";
    w.style.clipPath = "inset(0 round 0)";
    window.setTimeout(() => router.push(door.href), 800);
  }, [leaving, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "1" || e.key === "2") choose(+e.key - 1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") setActive(0);
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") setActive(1);
      else if (e.key === "Escape") setPace("done");
      // a button or a link that has the focus answers these two itself
      else if (document.activeElement !== document.body) return;
      else if (e.key === "Enter") choose(active);
      else if (e.key === " ") setPace("done");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, choose]);

  return (
    <main id="main" className="intro" data-pace={pace} data-leaving={leaving !== null || undefined}>
      <div className="intro-top">
        {pace === "full" && <button type="button" className="btn btn-secondary btn-sm intro-skip" onClick={() => setPace("done")}>Skip intro</button>}
        <ThemeToggle />
      </div>

      <div className="intro-stage">
        <div className="intro-week" aria-hidden>
          {WEEK.map((d, i) => <span key={i}>{d.map((taken, k) => <i key={k} data-taken={taken || undefined} style={{ "--i": i * 2 + k } as React.CSSProperties} />)}</span>)}
        </div>
        <h1 className="intro-title">Sewa</h1>
        <p className="intro-tag">Party palaces for guests. Bookings and accounts for the people who run them.</p>
        <h2 className="intro-ask">Who are you today?</h2>

        <div className="doors">
          {DOORS.map((d, i) => (
            <a
              key={d.href}
              href={d.href}
              ref={(el) => { doors.current[i] = el; }}
              className={i ? "door door-owner" : "door"}
              data-active={active === i || undefined}
              aria-keyshortcuts={String(i + 1)}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                e.preventDefault();
                choose(i);
              }}
            >
              {i === 0
                ? <span className="door-photo"><Image src={photo} alt="" fill loading="eager" fetchPriority="high" sizes="(max-width: 760px) 100vw, 45vw" /></span>
                : <HallWeeks className="door-weeks" />}
              <span className="door-body">
                <span className="door-title">{d.title}</span>
                <span className="door-text">{d.text}</span>
                <span className="door-go">{d.go}<ArrowRight size={16} strokeWidth={1.5} aria-hidden /></span>
              </span>
              <kbd className="door-key" aria-hidden>{i + 1}</kbd>
            </a>
          ))}
        </div>
      </div>

      <div ref={wipe} className="intro-wipe" aria-hidden>{leaving !== null && <span>{DOORS[leaving].opening}</span>}</div>
    </main>
  );
}
