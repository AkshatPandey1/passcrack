"use client";
import { useEffect } from "react";
// Registers the offline worker and keeps it current: check for a new version on every load,
// and when one takes over, reload once, unless the page holds something a reload would lose.
// The new worker calls skipWaiting, so it can take control of a page loaded by the old one
// (https://web.dev/articles/service-worker-lifecycle#skip_the_waiting_phase). When the reload
// is skipped, the update applies on the next page load instead: every link on the site is a
// plain <a>, a full navigation, and the new worker serves it. Use in checker is the one
// in-app move, and it carries the phrase in memory, so it must not reload either.
function busy(doc: Document = document, state: unknown = history.state) {
  const typing = (doc.querySelector('input[aria-label="Password"]') as HTMLInputElement | null)?.value;
  const result = !!state && (state as { passcrack?: string }).passcrack === "result";
  // A generated passphrase on screen, or one being made, is marked data-keep.
  return !!typing || result || !!doc.querySelector("[data-keep]");
}
export default function Register() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const onChange = () => {
      if (!hadController || reloaded || busy()) return;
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
