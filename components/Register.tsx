"use client";
import { useEffect } from "react";
// Registers the offline worker and keeps it current: check for a new version on every load,
// and when one takes over, reload once, unless someone is in the middle of a check.
export default function Register() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const onChange = () => {
      const typing = (document.querySelector('input[aria-label="Password"]') as HTMLInputElement | null)?.value;
      const result = history.state && (history.state as { passcrack?: string }).passcrack === "result";
      if (!hadController || reloaded || typing || result) return;
      reloaded = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((r) => r.update())
      .catch(() => {});
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onChange);
  }, []);
  return null;
}
