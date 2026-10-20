import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { sendEmail, verifyEmailTransport, EMAIL_TRANSPORT } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * Proves the mailbox works, without spending an invitation to find out.
 *
 * Always sends to the caller's own address: this is a configuration check, and
 * an endpoint that mails anywhere an admin names is a spam relay wearing a
 * diagnostic hat.
 */
export async function POST() {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const to = gate.user.email;
    if (!to) {
      return NextResponse.json(
        { error: "Your account has no email address to send to." },
        { status: 400 }
      );
    }

    // Authenticate first, so a bad password is reported as a bad password
    // rather than as a mysteriously failed send.
    const check = await verifyEmailTransport();
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const result = await sendEmail({
      to,
      subject: "AttendIQ email is working",
      text: [
        "This is a test from AttendIQ.",
        "",
        `Transport: ${EMAIL_TRANSPORT}`,
        `From: ${check.from}`,
        "",
        "If you are reading this, invitation emails will send.",
      ].join("\n"),
      html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#3f3f46;">
  <p style="margin:0 0 12px 0;">This is a test from <strong style="color:#18181b;">AttendIQ</strong>.</p>
  <p style="margin:0 0 12px 0;color:#71717a;font-size:13px;">
    Transport: <code>${EMAIL_TRANSPORT}</code><br />
    From: <code>${check.from}</code>
  </p>
  <p style="margin:0;">If you are reading this, invitation emails will send.</p>
</div>`,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 400 });
    }

    return NextResponse.json({
      message: `Test email sent to ${to}.`,
      transport: EMAIL_TRANSPORT,
      from: check.from,
    });
  } catch (err) {
    return serverError(err);
  }
}
