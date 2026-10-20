import { prisma } from "./prisma";
import { DEFAULT_OFFICE_RADIUS_METERS } from "./config";
import { isValidLatitude, isValidLongitude } from "./geo";

export type ActiveOffice = {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  createdAt: Date;
  updatedAt: Date;
};

/** The single geofence check-ins are validated against, or null if unset. */
export async function getActiveOffice(): Promise<ActiveOffice | null> {
  return prisma.officeLocation.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      address: true,
      latitude: true,
      longitude: true,
      radiusMeters: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export interface SetOfficeInput {
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  name?: string;
  address?: string | null;
  userId: string;
}

/**
 * Pins the office. Deactivates any previous pin in the same transaction so
 * exactly one geofence is ever active.
 */
export async function setActiveOffice(
  input: SetOfficeInput
): Promise<{ ok: true; office: ActiveOffice } | { ok: false; error: string }> {
  if (!isValidLatitude(input.latitude) || !isValidLongitude(input.longitude)) {
    return { ok: false, error: "Invalid coordinates." };
  }

  const radius = Math.round(input.radiusMeters ?? DEFAULT_OFFICE_RADIUS_METERS);
  if (!Number.isFinite(radius) || radius < 20 || radius > 5000) {
    return { ok: false, error: "Radius must be between 20 and 5000 metres." };
  }

  const office = await prisma.$transaction(async (tx) => {
    await tx.officeLocation.updateMany({
      where: { isActive: true },
      data: { isActive: false },
    });

    return tx.officeLocation.create({
      data: {
        name: input.name?.trim() || "Head Office",
        address: input.address?.trim() || null,
        latitude: input.latitude,
        longitude: input.longitude,
        radiusMeters: radius,
        isActive: true,
        createdById: input.userId,
      },
      select: {
        id: true,
        name: true,
        address: true,
        latitude: true,
        longitude: true,
        radiusMeters: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  return { ok: true, office };
}

/**
 * True while no geofence exists. Used to let the very first admin capture the
 * office pin before any check-in is possible.
 */
export async function isOfficeUnset(): Promise<boolean> {
  const count = await prisma.officeLocation.count({ where: { isActive: true } });
  return count === 0;
}
