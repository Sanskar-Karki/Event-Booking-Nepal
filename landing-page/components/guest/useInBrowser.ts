"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};
/** false while the page is built and until it has woken up in the browser. Today, and what is free, are only known there. */
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);
