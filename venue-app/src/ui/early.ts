"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

// A page is there to read before its program has arrived. On a slow phone that takes seconds, and a browser that
// knows the password fills it in right away. Nothing a person does in between may be lost.

const never = () => () => {};
/** False in the page as it arrives, true once its program runs */
export const useReady = () => useSyncExternalStore(never, () => true, () => false);

/** For a text box: takes over what was typed, or filled in by the browser, before the program ran */
export function useEarly<T extends HTMLInputElement | HTMLTextAreaElement>(value: string, onChange: (v: string) => void) {
  const box = useRef<T>(null);
  const first = useRef({ value, onChange });
  useEffect(() => {
    const typed = box.current?.value;
    if (typed && typed !== first.current.value) first.current.onChange(typed);
  }, []);
  return box;
}
