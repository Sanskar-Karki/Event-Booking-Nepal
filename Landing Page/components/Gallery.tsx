"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";

export default function Gallery({ images, name }: { images: string[]; name: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);

  const open = (n: number) => { setI(n); ref.current?.showModal(); };
  const step = useCallback((d: number) => setI((n) => (n + d + images.length) % images.length), [images.length]);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const onKey = (e: KeyboardEvent) => {
      if (!dlg.open) return;
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  return (
    <>
      <div className="gallery">
        {images.map((src, n) => (
          <button key={src} type="button" className={n === 0 ? "gallery-main" : "gallery-side"} onClick={() => open(n)} aria-label={`Open photo ${n + 1} of ${images.length}`}>
            <Image src={src} alt={`${name} photo ${n + 1}`} fill priority={n === 0}
              sizes={n === 0 ? "(max-width: 700px) 100vw, 66vw" : "(max-width: 700px) 50vw, 33vw"} />
          </button>
        ))}
        <button type="button" className="gallery-all" onClick={() => open(0)}>
          <Images size={16} strokeWidth={1.5} aria-hidden /> Show all {images.length} photos
        </button>
      </div>

      <dialog ref={ref} className="lightbox" aria-label={`${name} photos`} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="lightbox-bar">
          <span className="mono">{i + 1} / {images.length}</span>
          <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} strokeWidth={1.5} /></button>
        </div>
        <div className="lightbox-stage">
          <button type="button" className="icon-btn lightbox-nav" onClick={() => step(-1)} aria-label="Previous photo"><ChevronLeft size={18} strokeWidth={1.5} /></button>
          <div className="lightbox-img">
            <Image src={images[i]} alt={`${name} photo ${i + 1}`} fill sizes="90vw" />
          </div>
          <button type="button" className="icon-btn lightbox-nav" onClick={() => step(1)} aria-label="Next photo"><ChevronRight size={18} strokeWidth={1.5} /></button>
        </div>
      </dialog>
    </>
  );
}
