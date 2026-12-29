"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { noRing } from "@/components/ui/noRing";
import Step from "@/components/ui/Step";
import type { Photo } from "@/lib/venues";

/** The pictures of a venue. On a phone they are one strip to swipe. A tap opens them large. */
export default function Gallery({ photos, name }: { photos: Photo[]; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);

  const to = (i: number, behavior: ScrollBehavior = "auto") => {
    const el = strip.current;
    el?.scrollTo({ left: Math.min(photos.length - 1, Math.max(0, i)) * el.clientWidth, behavior });
  };
  const open = (i: number, e: React.MouseEvent<HTMLButtonElement>) => {
    // the focus goes back to this button at the end, and Safari does not give it to a button that is clicked
    e.currentTarget.focus({ preventScroll: true });
    dialog.current?.showModal();
    if (e.detail) noRing(); // 0: it was the Enter key
    setAt(i);
    to(i, "instant");
  };

  const close = (e: React.MouseEvent) => {
    dialog.current?.close();
    if (e.detail) noRing();
  };

  return (
    <>
      <ul className="gallery">
        {photos.map((p, i) => (
          <li key={p.src}>
            <button type="button" onClick={(e) => open(i, e)}>
              <Image src={p.src} alt={p.alt} fill loading={i ? "lazy" : "eager"} fetchPriority={i ? undefined : "high"} sizes={i === 0 ? "(max-width: 760px) 88vw, 50vw" : "(max-width: 760px) 88vw, 25vw"} />
              <span className="gallery-count">{i + 1} / {photos.length}</span>
            </button>
          </li>
        ))}
        <li className="gallery-all">
          <button type="button" className="btn btn-secondary btn-sm" onClick={(e) => open(0, e)}><Images size={16} strokeWidth={1.5} aria-hidden />All {photos.length} photos</button>
        </li>
      </ul>

      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={`Photos of ${name}`}
        onClick={(e) => { if (e.target === dialog.current) close(e); }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          to(at + (e.key === "ArrowLeft" ? -1 : 1), "smooth");
        }}
      >
        <div className="lightbox-head">
          <p aria-live="polite"><span className="mono">{at + 1} / {photos.length}</span> {photos[at].alt}</p>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={20} strokeWidth={1.5} aria-hidden /></button>
        </div>
        <ul ref={strip} className="lightbox-strip" tabIndex={0} aria-label="Photos" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
          {photos.map((p, i) => <li key={p.src} aria-hidden={i !== at}><Image src={p.src} alt={p.alt} fill sizes="100vw" /></li>)}
        </ul>
        <div className="lightbox-steps">
          <Step label="Previous photo" end={at === 0} onClick={() => to(at - 1, "smooth")}><ChevronLeft size={20} strokeWidth={1.5} aria-hidden /></Step>
          <Step label="Next photo" end={at === photos.length - 1} onClick={() => to(at + 1, "smooth")}><ChevronRight size={20} strokeWidth={1.5} aria-hidden /></Step>
        </div>
      </dialog>
    </>
  );
}
