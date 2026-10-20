"use client";

import { useCallback, useRef, useState, useEffect } from "react";

export type ToastTone = "success" | "error" | "info";
export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

const TONES: Record<ToastTone, string> = {
  success: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
  error: "bg-red-500/10 border-red-500/30 text-red-300",
  info: "bg-sky-500/10 border-sky-500/30 text-sky-300",
};

export function useToast(durationMs = 5000) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
  }, []);

  const showToast = useCallback(
    (text: string, tone: ToastTone = "info") => {
      if (timer.current) clearTimeout(timer.current);
      counter.current += 1;
      setToast({ id: counter.current, text, tone });
      timer.current = setTimeout(() => setToast(null), durationMs);
    },
    [durationMs]
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return { toast, showToast, dismiss };
}

export function ToastHost({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 right-4 left-4 sm:left-auto sm:max-w-md z-50"
    >
      <div
        key={toast.id}
        className={`flex items-start gap-3 px-4 py-3 rounded-xl border text-sm animate-fade-up shadow-lg backdrop-blur ${
          TONES[toast.tone]
        }`}
      >
        <span className="flex-1">{toast.text}</span>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="opacity-50 hover:opacity-100 transition-opacity shrink-0"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
