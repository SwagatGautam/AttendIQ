"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { distanceInMeters, formatDistance } from "./geo";

export interface Fix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

export type LocationErrorCode =
  | "unsupported"
  | "insecure"
  | "denied"
  | "unavailable"
  | "timeout";

export class LocationError extends Error {
  code: LocationErrorCode;
  constructor(code: LocationErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "LocationError";
  }
}

const MESSAGES: Record<LocationErrorCode, string> = {
  unsupported: "This browser cannot report location. Try Chrome, Safari or Firefox.",
  insecure:
    "Location needs a secure connection. Open the app over HTTPS (or on localhost) and retry.",
  denied:
    "Location access is blocked. Allow it for this site in your browser settings, then retry.",
  unavailable: "Your device could not determine a position. Check that location services are on.",
  timeout: "Timed out waiting for a location fix. Move near a window or retry.",
};

function translate(err: GeolocationPositionError): LocationError {
  if (err.code === err.PERMISSION_DENIED) return new LocationError("denied", MESSAGES.denied);
  if (err.code === err.TIMEOUT) return new LocationError("timeout", MESSAGES.timeout);
  return new LocationError("unavailable", MESSAGES.unavailable);
}

/**
 * Reads a single fresh position. `maximumAge: 0` matters — a cached fix from
 * an hour ago is not evidence that somebody is at the office right now.
 */
export function getCurrentFix(timeoutMs = 15_000): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new LocationError("unsupported", MESSAGES.unsupported));
      return;
    }

    if (!window.isSecureContext) {
      reject(new LocationError("insecure", MESSAGES.insecure));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? position.coords.accuracy
            : null,
        }),
      (err) => reject(translate(err)),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

export interface OfficePin {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  name: string;
}

export interface LocationState {
  status: "idle" | "locating" | "ready" | "error";
  fix: Fix | null;
  error: LocationError | null;
  /** Metres from the office pin, or null when unknown. Display only. */
  distance: number | null;
  distanceLabel: string | null;
  /** Client-side preview of the verdict. The server always re-checks. */
  inRange: boolean | null;
}

/**
 * Tracks the browser's position against the office pin so the UI can show
 * whether check-in will be accepted before the button is pressed.
 *
 * This is a convenience only — the authoritative decision is made server-side
 * in `evaluateGeofence`, so tampering with this state achieves nothing.
 */
export function useLocation(office: OfficePin | null) {
  const [state, setState] = useState<LocationState>({
    status: "idle",
    fix: null,
    error: null,
    distance: null,
    distanceLabel: null,
    inRange: null,
  });

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const project = useCallback(
    (fix: Fix): LocationState => {
      if (!office) {
        return {
          status: "ready",
          fix,
          error: null,
          distance: null,
          distanceLabel: null,
          inRange: null,
        };
      }
      const distance = distanceInMeters(fix, office);
      return {
        status: "ready",
        fix,
        error: null,
        distance,
        distanceLabel: formatDistance(distance),
        inRange: distance <= office.radiusMeters,
      };
    },
    [office]
  );

  /** Refreshes the fix and returns it, so callers can act on it immediately. */
  const refresh = useCallback(async (): Promise<Fix> => {
    setState((prev) => ({ ...prev, status: "locating", error: null }));
    try {
      const fix = await getCurrentFix();
      if (mounted.current) setState(project(fix));
      return fix;
    } catch (err) {
      const error =
        err instanceof LocationError
          ? err
          : new LocationError("unavailable", MESSAGES.unavailable);
      if (mounted.current) {
        setState((prev) => ({ ...prev, status: "error", error }));
      }
      throw error;
    }
  }, [project]);

  // Re-project when the office pin arrives or moves, without re-prompting.
  useEffect(() => {
    setState((prev) => (prev.fix ? project(prev.fix) : prev));
  }, [project]);

  return { ...state, refresh };
}
