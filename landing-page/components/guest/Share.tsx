"use client";

import { useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";

/** Sends the page on: with the phone's own share menu, or by copying the address */
export default function Share({ title, text }: { title: string; text?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      // closing the menu without choosing anything is not a mistake
      await navigator.share({ title, text, url }).catch(() => {});
      return;
    }
    try { await navigator.clipboard.writeText(url); } catch { window.prompt("Copy this link", url); return; }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2500);
  };
  return (
    <button type="button" className="btn btn-secondary" onClick={share}>
      {copied ? <Check size={16} strokeWidth={1.5} aria-hidden /> : <Share2 size={16} strokeWidth={1.5} aria-hidden />}
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </button>
  );
}
