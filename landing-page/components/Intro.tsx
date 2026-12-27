"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import ThemeToggle from "./ThemeToggle";

const OPTIONS = [
  { href: "/venues", key: "1", kicker: "For guests", title: "I'm planning an event", text: "Browse party venues, compare prices and send a booking request", wipe: "var(--bg)", ink: "var(--text)", loading: "Finding venues" },
  { href: "/business", key: "2", kicker: "For venue owners", title: "I run a venue", text: "Bookings and accounts for your venue, in one app", wipe: "#FFD369", ink: "#393E46", loading: "Opening Sewa for Business" },
] as const;

// 2 rows of 7 tiles. 1 = booked (marigold). It reads like a week of bookings.
const TILES = [0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1];

export default function Intro({ photo }: { photo: string }) {
  const router = useRouter();
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<"full" | "fast" | "skip">("full");
  const [leaving, setLeaving] = useState<number | null>(null);
  const cards = useRef<(HTMLAnchorElement | null)[]>([]);
  const wipe = useRef<HTMLDivElement>(null);

  useEffect(() => {
    OPTIONS.forEach((o) => router.prefetch(o.href));
    if (sessionStorage.getItem("sewa-intro")) setMode("fast");
    sessionStorage.setItem("sewa-intro", "1");
  }, [router]);

  const choose = useCallback((i: number) => {
    if (leaving !== null) return;
    const o = OPTIONS[i];
    const el = cards.current[i];
    const w = wipe.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || !w || reduce) { router.push(o.href); return; }

    setActive(i);
    setLeaving(i);
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    w.style.setProperty("--wipe", o.wipe);
    w.style.setProperty("--ink", o.ink);
    w.style.transition = "none";
    w.style.clipPath = `inset(${r.top}px ${vw - r.right}px ${vh - r.bottom}px ${r.left}px round 16px)`;
    w.dataset.on = "1";
    void w.offsetWidth; // commit the start frame before animating
    w.style.transition = "";
    w.style.clipPath = "inset(0px 0px 0px 0px round 0px)";
    window.setTimeout(() => router.push(o.href), 900);
  }, [leaving, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "1" || e.key === "2") choose(Number(e.key) - 1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") setActive(0);
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") setActive(1);
      else if (e.key === "Enter" && !(document.activeElement instanceof HTMLAnchorElement)) choose(active);
      else if (e.key === "Escape" || e.key === " ") setMode("skip");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, choose]);

  return (
    <main id="main" className={`intro intro-${mode}${leaving !== null ? " is-leaving" : ""}`}>
      <ThemeToggle className="intro-theme" />
      <button type="button" className="intro-skip" onClick={() => setMode("skip")}>Skip intro</button>

      <div className="intro-stage">
        <div className="intro-tiles" aria-hidden>
          {TILES.map((b, i) => (
            <span key={i} className={b ? "is-booked" : ""} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>

        <h1 className="intro-title">
          <span className="intro-logo">Sewa</span>
          <span className="intro-tag">Party venues for guests. Bookings and accounts for the people who run them.</span>
        </h1>

        <p className="intro-prompt">Who are you today?</p>

        <div className="intro-options">
          {OPTIONS.map((o, i) => (
            <a
              key={o.href}
              href={o.href}
              ref={(el) => { cards.current[i] = el; }}
              className={`option option-${i === 0 ? "guest" : "owner"}${active === i ? " is-active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                choose(i);
              }}
              aria-keyshortcuts={o.key}
            >
              {i === 0 ? (
                <div className="option-art option-photo">
                  <Image src={photo} alt="" fill priority sizes="(max-width: 800px) 100vw, 45vw" />
                </div>
              ) : (
                <div className="option-art option-cal" aria-hidden>
                  {Array.from({ length: 21 }, (_, n) => (
                    <span key={n} className={[2, 5, 6, 9, 12, 13, 16, 19, 20].includes(n) ? "is-booked" : ""} />
                  ))}
                </div>
              )}
              <div className="option-body">
                <div className="option-top">
                  <span className="option-kicker">{o.kicker}</span>
                  <kbd className="keycap">{o.key}</kbd>
                </div>
                <strong className="option-title">{o.title}</strong>
                <span className="option-text">{o.text}</span>
                <span className="option-go">Enter <ArrowRight size={16} strokeWidth={1.5} aria-hidden /></span>
              </div>
            </a>
          ))}
        </div>
      </div>

      <div ref={wipe} className="intro-wipe" aria-hidden>
        {leaving !== null && <span>{OPTIONS[leaving].loading}<i className="dots"><b>.</b><b>.</b><b>.</b></i></span>}
      </div>
    </main>
  );
}
