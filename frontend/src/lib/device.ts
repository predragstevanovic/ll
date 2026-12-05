"use client";

import { useSyncExternalStore } from "react";

/**
 * Computer (mouse, no touch screen) vs phone. On a computer the app asks for an
 * image instead of opening the webcam; on a phone the camera stays the default.
 */
const QUERY = "(hover: hover) and (pointer: fine)";

export const isDesktop = () => typeof window !== "undefined" && window.matchMedia(QUERY).matches;

export const useDesktop = () =>
  useSyncExternalStore(
    (l) => { const m = window.matchMedia(QUERY); m.addEventListener("change", l); return () => m.removeEventListener("change", l); },
    isDesktop,
    () => false,
  );
