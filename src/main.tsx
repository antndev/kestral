import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import RealApp from "./RealApp";
import { ErrorBoundary } from "./ErrorBoundary";
import { PrefsProvider } from "./lib/prefs";
import "./index.css";
import "./tokens.css";

const native = "__TAURI_INTERNALS__" in window;

// In a plain browser (no Tauri runtime) install a mock IPC so the full UI can be
// tested without a backend. The real desktop app always has __TAURI_INTERNALS__.
if (import.meta.env.DEV && !native) {
  const { installDevMock } = await import("./devMock");
  installDevMock();
}

const ZOOM_KEY = "kestral-zoom";
const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = ZOOMS.includes(Number(localStorage.getItem(ZOOM_KEY))) ? Number(localStorage.getItem(ZOOM_KEY)) : 1;
const setZoom = (z: number) => {
  zoom = z;
  if (z === 1) localStorage.removeItem(ZOOM_KEY);
  else localStorage.setItem(ZOOM_KEY, String(z));
  getCurrentWebview().setZoom(z).catch(() => {});
};
if (native) {
  if (zoom !== 1) setZoom(zoom);
  window.addEventListener(
    "keydown",
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key;
      const step = k === "+" || k === "=" || e.code === "NumpadAdd" ? 1 : k === "-" || k === "_" || e.code === "NumpadSubtract" ? -1 : k === "0" || e.code === "Numpad0" ? 0 : null;
      if (step === null) return;
      e.preventDefault();
      e.stopPropagation();
      const i = ZOOMS.indexOf(zoom);
      setZoom(step === 0 ? 1 : ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + step))]);
    },
    true,
  );
}

document.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement | null;
  if (t && t.closest("input, textarea, .xterm, pre, code, [data-selectable]")) return;
  e.preventDefault();
});
const root = document.documentElement;
document.addEventListener("pointerdown", () => root.setAttribute("data-mouse", ""), true);
document.addEventListener(
  "keydown",
  (e) => {
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    if (e.key !== "Tab" && e.target instanceof Element && e.target.closest("input, textarea, [contenteditable], .xterm")) return;
    root.removeAttribute("data-mouse");
  },
  true,
);
document.addEventListener("keydown", (e) => {
  if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "r")) {
    e.preventDefault();
    return;
  }
  if (e.key === "F12") {
    e.preventDefault();
    return;
  }
  if (e.ctrlKey && e.shiftKey && ["I", "J", "C"].includes(e.key.toUpperCase())) {
    e.preventDefault();
  }
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PrefsProvider>
        <RealApp />
      </PrefsProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
