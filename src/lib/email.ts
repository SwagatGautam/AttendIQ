/**
 * Outbound email.
 *
 * Two transports are supported, picked from whatever is configured:
 *
 *   SMTP    — any host, including Gmail with an App Password. The route for a
 *             team with no domain of its own: Gmail will send to any recipient
 *             from your own address, which a shared provider sandbox will not.
 *   Resend  — HTTP API. Better at volume and deliverability, but will only
 *             deliver to arbitrary recipients from a domain you have verified.
 *
 * SMTP wins when both are present, on the grounds that someone who went to the
 * trouble of configuring a mailbox meant to use it.
 *
 * Sending is deliberately *optional*. The workspace has to stay usable before
 * anyone has wired up a provider, so no configuration is a state rather than
 * an error: `sendEmail` reports that it did not send, and the caller falls back
 * to handing the admin a link to pass on by hand.
 *
 * Every failure is returned rather than thrown, for the same reason — a bounced
 * invitation email must not roll back the invitation itself.
 */

import { Resend } from "resend";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

const RESEND_API_KEY = process.env.RESEND_API_KEY || "";

const SMTP_HOST = process.env.SMTP_HOST || "";
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASSWORD = process.env.SMTP_PASSWORD || "";
/** 587 with STARTTLS is the modern default; 465 is implicit TLS. */
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_SECURE = process.env.SMTP_SECURE === "true" || SMTP_PORT === 465;

const SMTP_READY = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASSWORD);

export type EmailTransport = "smtp" | "resend" | "none";

export const EMAIL_TRANSPORT: EmailTransport = SMTP_READY
  ? "smtp"
  : RESEND_API_KEY
    ? "resend"
    : "none";

export const EMAIL_ENABLED = EMAIL_TRANSPORT !== "none";

/**
 * The From address.
 *
 * Over SMTP it defaults to the authenticated mailbox, which is almost always
 * what you want: Gmail silently rewrites a From it does not own, so a mismatch
 * produces mail that claims one sender and shows another.
 *
 * Over Resend it defaults to the shared `onboarding@resend.dev`, which needs no
 * DNS setup but only delivers to the address owning the Resend account.
 */
export const EMAIL_FROM =
  process.env.EMAIL_FROM ||
  (SMTP_READY ? `AttendIQ <${SMTP_USER}>` : "AttendIQ <onboarding@resend.dev>");

export type SendResult =
  | { ok: true; id: string | null }
  /** Delivery is switched off. Not a failure — nothing was attempted. */
  | { ok: false; skipped: true; reason: string }
  | { ok: false; skipped: false; reason: string };

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  /** Plain-text alternative. Worth sending: it is what spam filters read. */
  text: string;
  replyTo?: string;
}

/* ------------------------------------------------------------------ */
/* Transports                                                          */
/* ------------------------------------------------------------------ */

// Both clients are cached in module scope so a warm serverless invocation
// reuses them instead of paying setup — the same reason the Prisma client is
// a singleton. Nodemailer's default unpooled transport is the right one here:
// connections cannot be shared across isolated invocations anyway, and an idle
// pool would only hold sockets open.
let resendClient: Resend | null = null;
let smtpTransport: Transporter | null = null;

function resend(): Resend {
  if (!resendClient) resendClient = new Resend(RESEND_API_KEY);
  return resendClient;
}

function smtp(): Transporter {
  if (!smtpTransport) {
    const options: SMTPTransport.Options = {
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    };
    smtpTransport = nodemailer.createTransport(options);
  }
  return smtpTransport;
}

/**
 * Turns a provider error into something an admin can act on.
 *
 * Gmail's rejections in particular arrive as a wall of SMTP protocol text with
 * the one useful sentence buried in it, and the overwhelmingly common cause is
 * a plain account password used where an App Password is required.
 */
function explain(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (/invalid login|username and password not accepted|5\.7\.8/i.test(raw)) {
    return "The mail server rejected those credentials. Gmail requires an App Password, not your account password.";
  }
  if (/self signed certificate|unable to verify/i.test(raw)) {
    return "Could not establish a trusted TLS connection to the mail server.";
  }
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(raw)) {
    return `Could not reach the mail server at ${SMTP_HOST}:${SMTP_PORT}.`;
  }
  return raw;
}

/* ------------------------------------------------------------------ */
/* Send                                                                */
/* ------------------------------------------------------------------ */

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (EMAIL_TRANSPORT === "none") {
    return {
      ok: false,
      skipped: true,
      reason:
        "Email is not configured — set SMTP_HOST/SMTP_USER/SMTP_PASSWORD, or RESEND_API_KEY, to send automatically.",
    };
  }

  if (EMAIL_TRANSPORT === "smtp") {
    try {
      const info = await smtp().sendMail({
        from: EMAIL_FROM,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      });

      // A message can be accepted for some recipients and refused for others.
      // With a single recipient, a rejection means nothing was delivered.
      if (info.rejected?.length) {
        return {
          ok: false,
          skipped: false,
          reason: `The mail server refused ${info.rejected.join(", ")}.`,
        };
      }

      return { ok: true, id: info.messageId ?? null };
    } catch (err) {
      console.error("[AttendIQ] SMTP send failed", err);
      return { ok: false, skipped: false, reason: explain(err) };
    }
  }

  try {
    const { data, error } = await resend().emails.send({
      from: EMAIL_FROM,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    });

    if (error) {
      // Resend reports rejections in-band rather than by throwing, and the
      // common one — an unverified sending domain — is worth passing through
      // verbatim so the admin can see what to fix.
      return {
        ok: false,
        skipped: false,
        reason: error.message || "The email provider rejected the message.",
      };
    }

    return { ok: true, id: data?.id ?? null };
  } catch (err) {
    console.error("[AttendIQ] Resend send failed", err);
    return { ok: false, skipped: false, reason: explain(err) };
  }
}

/**
 * Opens a connection and authenticates without sending anything, so an admin
 * can find out whether the mailbox is configured correctly before discovering
 * it through a failed invitation.
 */
export async function verifyEmailTransport(): Promise<
  { ok: true; transport: EmailTransport; from: string } | { ok: false; reason: string }
> {
  if (EMAIL_TRANSPORT === "none") {
    return { ok: false, reason: "No email transport is configured." };
  }
  if (EMAIL_TRANSPORT === "resend") {
    // Resend has no cheap credential probe that is not itself a send.
    return { ok: true, transport: "resend", from: EMAIL_FROM };
  }

  try {
    await smtp().verify();
    return { ok: true, transport: "smtp", from: EMAIL_FROM };
  } catch (err) {
    return { ok: false, reason: explain(err) };
  }
}
