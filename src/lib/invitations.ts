/**
 * Workspace invitations.
 *
 * An admin invites someone by email. The invitation carries the profile fields
 * HR already knows — role, department, designation, employee code, reporting
 * line — so redeeming it produces a fully-formed directory entry rather than a
 * bare login that someone has to go back and fill in.
 *
 * Two properties are load-bearing:
 *
 *   1. The raw token is never persisted. Only its SHA-256 hash is stored, so
 *      the database cannot be read to forge an acceptance.
 *   2. Sending the email is not part of the transaction. A provider outage
 *      must not lose the invitation — the row is written first, the send is
 *      attempted after, and its outcome is recorded on the row.
 */

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { INVITATION_EXPIRY_DAYS, appUrl } from "./config";
import { sendEmail, EMAIL_ENABLED, type SendResult } from "./email";
import { invitationEmail } from "./emails/invitation";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";

export interface InvitationView {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  department: string | null;
  designation: string | null;
  employeeCode: string | null;
  managerId: string | null;
  managerName: string | null;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
  lastSentAt: string | null;
  sendCount: number;
  lastSendError: string | null;
  invitedByName: string | null;
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

/** 256 bits of entropy, URL-safe. Far beyond guessing at any send volume. */
function newToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function inviteUrlFor(token: string): string {
  return `${appUrl()}/invite/${token}`;
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

const WITH_RELATIONS = {
  manager: { select: { name: true, email: true } },
  invitedBy: { select: { name: true, email: true } },
} satisfies Prisma.InvitationInclude;

type InvitationRow = Prisma.InvitationGetPayload<{ include: typeof WITH_RELATIONS }>;

export function statusOf(row: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}): InvitationStatus {
  if (row.acceptedAt) return "ACCEPTED";
  if (row.revokedAt) return "REVOKED";
  if (row.expiresAt.getTime() <= Date.now()) return "EXPIRED";
  return "PENDING";
}

function toView(row: InvitationRow): InvitationView {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    department: row.department,
    designation: row.designation,
    employeeCode: row.employeeCode,
    managerId: row.managerId,
    managerName: row.manager?.name ?? row.manager?.email ?? null,
    status: statusOf(row),
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    lastSentAt: row.lastSentAt?.toISOString() ?? null,
    sendCount: row.sendCount,
    lastSendError: row.lastSendError,
    invitedByName: row.invitedBy?.name ?? row.invitedBy?.email ?? null,
  };
}

export async function listInvitations(): Promise<InvitationView[]> {
  const rows = await prisma.invitation.findMany({
    include: WITH_RELATIONS,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toView);
}

/* ------------------------------------------------------------------ */
/* Delivery                                                            */
/* ------------------------------------------------------------------ */

/**
 * Sends the invitation email and records the outcome on the row.
 *
 * Never throws: the caller has already committed the invitation, and losing it
 * because a mail provider was down would be the worse failure.
 */
async function deliver(
  invitationId: string,
  to: string,
  recipientName: string | null,
  token: string,
  inviterName: string,
  expiresAt: Date
): Promise<SendResult> {
  const url = inviteUrlFor(token);
  const message = invitationEmail({
    to,
    recipientName,
    inviterName,
    url,
    expiresAt,
  });

  const result = await sendEmail(message);

  await prisma.invitation
    .update({
      where: { id: invitationId },
      data: result.ok
        ? { lastSentAt: new Date(), sendCount: { increment: 1 }, lastSendError: null }
        : // A skipped send is not an attempt, so sendCount stays put; the reason
          // is still recorded so the UI can explain why nothing was delivered.
          result.skipped
          ? { lastSendError: result.reason }
          : { lastSentAt: new Date(), sendCount: { increment: 1 }, lastSendError: result.reason },
    })
    .catch((err) => console.error("[AttendIQ] could not record send outcome", err));

  return result;
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

export interface CreateInvitationInput {
  email: string;
  name?: string | null;
  role?: Role;
  department?: string | null;
  designation?: string | null;
  employeeCode?: string | null;
  managerId?: string | null;
  allowRemoteCheckout?: boolean;
}

const clean = (v: string | null | undefined): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  return t.length ? t : null;
};

export async function createInvitation(
  input: CreateInvitationInput,
  invitedById: string
): Promise<
  Result<{ invitation: InvitationView; inviteUrl: string; delivery: SendResult }>
> {
  const email = (input.email || "").trim().toLowerCase();

  if (!email) return { ok: false, error: "An email address is required.", status: 400 };
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, error: "Enter a valid email address.", status: 400 };
  }

  const role = input.role === Role.ADMIN ? Role.ADMIN : Role.EMPLOYEE;

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    return {
      ok: false,
      error: "Somebody with that email already has an account.",
      status: 409,
    };
  }

  const employeeCode = clean(input.employeeCode);
  if (employeeCode) {
    const taken = await prisma.user.findUnique({ where: { employeeCode } });
    if (taken) {
      return { ok: false, error: `Employee code ${employeeCode} is already in use.`, status: 409 };
    }
  }

  const managerId = clean(input.managerId);
  if (managerId) {
    const manager = await prisma.user.findUnique({ where: { id: managerId } });
    if (!manager) return { ok: false, error: "That manager no longer exists.", status: 400 };
  }

  // One live invitation per address. Re-inviting supersedes the old link
  // rather than leaving two valid tokens for the same person in circulation.
  await prisma.invitation.updateMany({
    where: { email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    data: { revokedAt: new Date() },
  });

  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_DAYS * 86_400_000);

  const created = await prisma.invitation.create({
    data: {
      email,
      name: clean(input.name),
      role,
      department: clean(input.department),
      designation: clean(input.designation),
      employeeCode,
      managerId,
      allowRemoteCheckout: input.allowRemoteCheckout === true,
      tokenHash: hashToken(token),
      expiresAt,
      invitedById,
    },
    include: WITH_RELATIONS,
  });

  const inviter = created.invitedBy?.name || created.invitedBy?.email || "An administrator";
  const delivery = await deliver(created.id, email, created.name, token, inviter, expiresAt);

  const refreshed = await prisma.invitation.findUnique({
    where: { id: created.id },
    include: WITH_RELATIONS,
  });

  return {
    ok: true,
    invitation: toView(refreshed ?? created),
    inviteUrl: inviteUrlFor(token),
    delivery,
  };
}

/* ------------------------------------------------------------------ */
/* Resend / revoke                                                     */
/* ------------------------------------------------------------------ */

/**
 * Issues a *new* token and sends it again. The previous link stops working,
 * which is the point: a resend is what you reach for when the first link went
 * astray, and leaving it live would widen the window for no benefit.
 */
export async function resendInvitation(
  id: string
): Promise<Result<{ invitation: InvitationView; inviteUrl: string; delivery: SendResult }>> {
  const row = await prisma.invitation.findUnique({ where: { id }, include: WITH_RELATIONS });
  if (!row) return { ok: false, error: "That invitation no longer exists.", status: 404 };

  const status = statusOf(row);
  if (status === "ACCEPTED") {
    return { ok: false, error: "That invitation has already been accepted.", status: 409 };
  }
  if (status === "REVOKED") {
    return { ok: false, error: "That invitation was revoked. Send a new one instead.", status: 409 };
  }

  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_DAYS * 86_400_000);

  await prisma.invitation.update({
    where: { id },
    data: { tokenHash: hashToken(token), expiresAt, revokedAt: null },
  });

  const inviter = row.invitedBy?.name || row.invitedBy?.email || "An administrator";
  const delivery = await deliver(id, row.email, row.name, token, inviter, expiresAt);

  const refreshed = await prisma.invitation.findUnique({ where: { id }, include: WITH_RELATIONS });

  return {
    ok: true,
    invitation: toView(refreshed!),
    inviteUrl: inviteUrlFor(token),
    delivery,
  };
}

export async function revokeInvitation(id: string): Promise<Result<{ message: string }>> {
  const row = await prisma.invitation.findUnique({ where: { id } });
  if (!row) return { ok: false, error: "That invitation no longer exists.", status: 404 };
  if (row.acceptedAt) {
    return {
      ok: false,
      error: "That invitation was already accepted — deactivate the account instead.",
      status: 409,
    };
  }

  await prisma.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
  return { ok: true, message: `Invitation to ${row.email} revoked.` };
}

/* ------------------------------------------------------------------ */
/* Accept                                                              */
/* ------------------------------------------------------------------ */

export interface PendingInvitation {
  email: string;
  name: string | null;
  role: Role;
  department: string | null;
  designation: string | null;
  invitedByName: string | null;
  expiresAt: string;
}

/**
 * Resolves a raw token to the invitation it opens, or explains why it does
 * not. Deliberately returns the same shape for every failure mode the visitor
 * is allowed to know about.
 */
export async function lookupInvitation(
  token: string
): Promise<{ ok: true; invitation: PendingInvitation } | { ok: false; error: string }> {
  if (!token) return { ok: false, error: "This invitation link is not valid." };

  const row = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: WITH_RELATIONS,
  });

  if (!row) return { ok: false, error: "This invitation link is not valid." };

  const status = statusOf(row);
  if (status === "ACCEPTED") {
    return { ok: false, error: "This invitation has already been used. Try signing in instead." };
  }
  if (status === "REVOKED") return { ok: false, error: "This invitation was withdrawn." };
  if (status === "EXPIRED") {
    return { ok: false, error: "This invitation has expired. Ask an administrator to send a new one." };
  }

  return {
    ok: true,
    invitation: {
      email: row.email,
      name: row.name,
      role: row.role,
      department: row.department,
      designation: row.designation,
      invitedByName: row.invitedBy?.name ?? row.invitedBy?.email ?? null,
      expiresAt: row.expiresAt.toISOString(),
    },
  };
}

/**
 * Redeems an invitation: creates the account with the profile the admin
 * pre-filled, and closes the invitation in the same transaction so a token
 * cannot be spent twice by two concurrent requests.
 */
export async function acceptInvitation(input: {
  token: string;
  name: string;
  password: string;
}): Promise<Result<{ email: string }>> {
  const token = (input.token || "").trim();
  const name = (input.name || "").trim();
  const password = input.password || "";

  if (!token) return { ok: false, error: "This invitation link is not valid.", status: 400 };
  if (!name) return { ok: false, error: "Your name is required.", status: 400 };
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      status: 400,
    };
  }

  const tokenHash = hashToken(token);
  const row = await prisma.invitation.findUnique({ where: { tokenHash } });
  if (!row) return { ok: false, error: "This invitation link is not valid.", status: 404 };

  const status = statusOf(row);
  if (status !== "PENDING") {
    const reason =
      status === "ACCEPTED"
        ? "This invitation has already been used."
        : status === "REVOKED"
          ? "This invitation was withdrawn."
          : "This invitation has expired.";
    return { ok: false, error: reason, status: 409 };
  }

  const existing = await prisma.user.findUnique({ where: { email: row.email } });
  if (existing) {
    return { ok: false, error: "An account already exists for this email.", status: 409 };
  }

  const hashed = await bcrypt.hash(password, 12);

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email: row.email,
          password: hashed,
          role: row.role,
          department: row.department,
          designation: row.designation,
          employeeCode: row.employeeCode,
          managerId: row.managerId,
          allowRemoteCheckout: row.allowRemoteCheckout,
          joinedAt: new Date(),
        },
        select: { id: true },
      });

      // Conditioned on the invitation still being open. If a second request
      // won the race, this matches zero rows and the transaction unwinds
      // rather than minting a duplicate account.
      const claimed = await tx.invitation.updateMany({
        where: { id: row.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date(), acceptedUserId: user.id },
      });

      if (claimed.count === 0) {
        throw new Error("INVITATION_ALREADY_CLAIMED");
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === "INVITATION_ALREADY_CLAIMED") {
      return { ok: false, error: "This invitation has already been used.", status: 409 };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const target = String(err.meta?.target ?? "");
      return {
        ok: false,
        error: target.includes("employeeCode")
          ? "The employee code on this invitation is already in use. Ask an administrator."
          : "An account already exists for this email.",
        status: 409,
      };
    }
    throw err;
  }

  return { ok: true, email: row.email };
}

export { EMAIL_ENABLED };
