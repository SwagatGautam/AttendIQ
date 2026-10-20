/**
 * Geofencing primitives.
 *
 * Everything here runs on the server. The browser only ever supplies raw
 * coordinates — it never decides whether a location is acceptable, because a
 * client-side verdict can be forged by anyone with dev tools open.
 */

const EARTH_RADIUS_METERS = 6_371_008.8;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Great-circle distance between two points in metres (haversine formula).
 * Accurate to well under a metre at office-geofence scale.
 */
export function distanceInMeters(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

export function isValidLatitude(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -180 && value <= 180;
}

export interface ParsedFix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

/**
 * Validates a raw location payload from the browser. Returns a typed error
 * string rather than throwing so callers can map it onto an HTTP status.
 */
export function parseLocationPayload(
  body: unknown
): { ok: true; fix: ParsedFix } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Location is required to record attendance." };
  }

  const { latitude, longitude, accuracy } = body as Record<string, unknown>;

  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) {
    return {
      ok: false,
      error:
        "A valid location is required. Enable location access in your browser and try again.",
    };
  }

  return {
    ok: true,
    fix: {
      latitude,
      longitude,
      accuracy:
        typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0
          ? accuracy
          : null,
    },
  };
}

export interface GeofenceVerdict {
  allowed: boolean;
  /** Metres from the office pin. */
  distance: number;
  /** Distance rounded for display. */
  distanceLabel: string;
  reason?: "outside_radius" | "poor_accuracy";
  message?: string;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * The authoritative check: is this fix inside the office geofence?
 *
 * A fix is rejected when it falls outside the radius, or when the browser's
 * own accuracy estimate is so poor that being inside cannot be established.
 */
export function evaluateGeofence(params: {
  fix: ParsedFix;
  office: Coordinates & { radiusMeters: number };
  maxAccuracyMeters: number;
}): GeofenceVerdict {
  const { fix, office, maxAccuracyMeters } = params;
  const distance = distanceInMeters(fix, office);
  const distanceLabel = formatDistance(distance);

  if (fix.accuracy !== null && fix.accuracy > maxAccuracyMeters) {
    return {
      allowed: false,
      distance,
      distanceLabel,
      reason: "poor_accuracy",
      message: `Your location signal is too weak to verify (±${Math.round(
        fix.accuracy
      )} m, limit is ±${maxAccuracyMeters} m). Move near a window or enable precise location, then retry.`,
    };
  }

  if (distance > office.radiusMeters) {
    return {
      allowed: false,
      distance,
      distanceLabel,
      reason: "outside_radius",
      message: `You are ${distanceLabel} from the office — check-in is only allowed within ${office.radiusMeters} m.`,
    };
  }

  return { allowed: true, distance, distanceLabel };
}
