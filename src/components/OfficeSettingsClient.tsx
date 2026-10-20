"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { Office } from "./types";
import { formatMeters } from "@/lib/format";
import { distanceInMeters } from "@/lib/geo";
import { getCurrentFix, LocationError, type Fix } from "@/lib/useLocation";

interface OfficePayload {
  configured: boolean;
  canEdit: boolean;
  defaultRadiusMeters: number;
  maxAccuracyMeters: number;
  office: Office | null;
}

const RADIUS_PRESETS = [50, 100, 150, 250, 500];

/**
 * Captures the office geofence from the browser's own position. This is the
 * only way the pin gets set — there is no manual coordinate entry, so the pin
 * always reflects somewhere a person physically stood.
 */
export default function OfficeSettingsClient() {
  const [data, setData] = useState<OfficePayload | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("Head Office");
  const [address, setAddress] = useState("");
  const [radius, setRadius] = useState(150);
  const { toast, showToast, dismiss } = useToast();

  const load = useCallback(async () => {
    const res = await fetch("/api/office");
    if (!res.ok) return;
    const payload: OfficePayload = await res.json();
    setData(payload);
    setRadius(payload.office?.radiusMeters ?? payload.defaultRadiusMeters);
    if (payload.office) {
      setName(payload.office.name);
      setAddress(payload.office.address ?? "");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const capture = useCallback(async () => {
    setLocating(true);
    try {
      const next = await getCurrentFix();
      setFix(next);

      if (data && next.accuracy !== null && next.accuracy > data.maxAccuracyMeters) {
        showToast(
          `Signal is weak (±${Math.round(next.accuracy)} m). Move near a window and capture again for a reliable pin.`,
          "error"
        );
      } else {
        showToast("Location captured. Review the radius, then save.", "success");
      }
    } catch (err) {
      showToast(
        err instanceof LocationError ? err.message : "Could not read your location.",
        "error"
      );
    } finally {
      setLocating(false);
    }
  }, [data, showToast]);

  const save = useCallback(async () => {
    if (!fix) return;
    setSaving(true);
    try {
      const res = await fetch("/api/office", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          radiusMeters: radius,
          name,
          address,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not save the office location.", "error");
        return;
      }
      showToast("Office location saved. Check-in is now restricted to this area.", "success");
      setFix(null);
      await load();
    } catch {
      showToast("Could not reach the server.", "error");
    } finally {
      setSaving(false);
    }
  }, [fix, radius, name, address, showToast, load]);

  const current = data?.office ?? null;
  const driftFromCurrent =
    current && fix ? distanceInMeters(fix, current) : null;

  return (
    <AppShell
      isAdmin
      title="Office location"
      subtitle="Check-in is only accepted inside this geofence."
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="mx-auto max-w-3xl space-y-4">
        <p className="text-sm leading-relaxed text-zinc-500">
          Stand at the office, capture your position, and save — every check-in is then verified
          against it on the server.
        </p>

        {/* Current pin */}
        <div className="glass rounded-2xl p-6 animate-fade-up stagger-1">
          <h2 className="text-xs font-medium text-zinc-400 uppercase tracking-wider mb-4">
            Active geofence
          </h2>

          {current ? (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-4 flex-wrap">
                <p className="text-lg text-white font-medium">{current.name}</p>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  Active
                </span>
              </div>
              {current.address && <p className="text-sm text-zinc-500">{current.address}</p>}
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
                <Field label="Latitude" value={current.latitude.toFixed(6)} />
                <Field label="Longitude" value={current.longitude.toFixed(6)} />
                <Field label="Radius" value={`${current.radiusMeters} m`} />
              </dl>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${current.latitude},${current.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-xs text-emerald-400 hover:text-emerald-300 pt-1"
              >
                View on map →
              </a>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">
              No geofence set yet. Nobody can check in until one is captured.
            </p>
          )}
        </div>

        {/* Capture */}
        <div className="glass rounded-2xl p-6 space-y-5 animate-fade-up stagger-2">
          <h2 className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
            {current ? "Move the pin" : "Capture the pin"}
          </h2>

          <button
            onClick={capture}
            disabled={locating}
            className="w-full py-3 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-sm hover:bg-emerald-400 active:scale-[0.98] transition-all disabled:opacity-40"
          >
            {locating ? "Reading your location…" : "Use my current location"}
          </button>

          {fix && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-3">
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Field label="Latitude" value={fix.latitude.toFixed(6)} />
                <Field label="Longitude" value={fix.longitude.toFixed(6)} />
                <Field
                  label="Accuracy"
                  value={fix.accuracy === null ? "unknown" : `±${Math.round(fix.accuracy)} m`}
                  tone={
                    data && fix.accuracy !== null && fix.accuracy > data.maxAccuracyMeters
                      ? "warn"
                      : "ok"
                  }
                />
              </dl>
              {driftFromCurrent !== null && (
                <p className="text-xs text-zinc-500">
                  {formatMeters(driftFromCurrent)} from the current pin.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-xs text-zinc-500 uppercase tracking-wider mb-2">
                Name
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/50"
                placeholder="Head Office"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-zinc-500 uppercase tracking-wider mb-2">
                Address <span className="normal-case text-zinc-600">(optional)</span>
              </span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/50"
                placeholder="Baneshwor, Kathmandu"
              />
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">
                Allowed radius
              </span>
              <span className="font-mono-dm text-sm text-emerald-400">{radius} m</span>
            </div>
            <input
              type="range"
              min={20}
              max={500}
              step={10}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
            <div className="flex gap-2 mt-3 flex-wrap">
              {RADIUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  onClick={() => setRadius(preset)}
                  className={`px-3 py-1 rounded-lg text-xs border transition-colors ${
                    radius === preset
                      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                      : "border-zinc-800 text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {preset} m
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-600 mt-3 leading-relaxed">
              Keep this tight enough to exclude nearby homes and cafés, but loose enough to cover
              the whole building — GPS indoors is rarely better than ±30 m.
            </p>
          </div>

          <button
            onClick={save}
            disabled={!fix || saving}
            className="w-full py-3 rounded-xl border border-zinc-700 text-zinc-100 font-semibold text-sm hover:bg-zinc-900 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {saving ? "Saving…" : current ? "Replace office location" : "Save office location"}
          </button>
          {!fix && (
            <p className="text-xs text-zinc-600 text-center -mt-2">
              Capture a position first to enable saving.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function Field({
  label,
  value,
  tone = "ok",
}: {
  label: string;
  value: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div>
      <dt className="text-[11px] text-zinc-600 uppercase tracking-wider">{label}</dt>
      <dd
        className={`font-mono-dm text-sm mt-1 ${
          tone === "warn" ? "text-amber-400" : "text-zinc-200"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
