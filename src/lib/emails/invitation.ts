/**
 * The invitation email.
 *
 * Written as inline-styled table-free HTML with a plain-text twin. Mail clients
 * strip <style> blocks and ignore most modern CSS, so every rule that matters
 * is inline; anything decorative is allowed to degrade to nothing.
 */

import type { EmailMessage } from "../email";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatExpiry(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function invitationEmail(params: {
  to: string;
  recipientName: string | null;
  inviterName: string;
  url: string;
  expiresAt: Date;
}): EmailMessage {
  const { to, recipientName, inviterName, url, expiresAt } = params;

  const greeting = recipientName ? `Hi ${recipientName},` : "Hi,";
  const expiry = formatExpiry(expiresAt);

  const text = [
    greeting,
    "",
    `${inviterName} has invited you to join AttendIQ, the attendance and leave system for your team.`,
    "",
    "Set your password and activate your account here:",
    url,
    "",
    `This link expires on ${expiry}, and can only be used once.`,
    "",
    "If you were not expecting this invitation you can safely ignore it — no account is created until the link is opened.",
  ].join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
      <div style="padding:24px 28px 0 28px;">
        <p style="margin:0;font-size:18px;font-weight:700;color:#18181b;letter-spacing:-0.01em;">
          Attend<span style="color:#059669;">IQ</span>
        </p>
      </div>

      <div style="padding:20px 28px 28px 28px;">
        <p style="margin:0 0 14px 0;font-size:15px;color:#27272a;">${escapeHtml(greeting)}</p>

        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#3f3f46;">
          <strong style="color:#18181b;">${escapeHtml(inviterName)}</strong> has invited you to join
          <strong style="color:#18181b;">AttendIQ</strong>, the attendance and leave system for your team.
        </p>

        <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#3f3f46;">
          Set your password to activate your account.
        </p>

        <a href="${escapeHtml(url)}"
           style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:11px 22px;border-radius:8px;">
          Accept invitation
        </a>

        <p style="margin:22px 0 0 0;font-size:13px;line-height:1.6;color:#71717a;">
          Or paste this into your browser:<br />
          <a href="${escapeHtml(url)}" style="color:#059669;word-break:break-all;">${escapeHtml(url)}</a>
        </p>

        <hr style="border:none;border-top:1px solid #e4e4e7;margin:22px 0;" />

        <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:#71717a;">
          This link expires on <strong style="color:#3f3f46;">${escapeHtml(expiry)}</strong> and can only be used once.
        </p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#a1a1aa;">
          If you were not expecting this invitation you can ignore it — no account is created until the link is opened.
        </p>
      </div>
    </div>
  </body>
</html>`;

  return {
    to,
    subject: `${inviterName} invited you to AttendIQ`,
    html,
    text,
  };
}
