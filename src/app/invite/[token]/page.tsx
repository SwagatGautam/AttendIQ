import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { lookupInvitation } from "@/lib/invitations";
import InviteAcceptClient from "@/components/InviteAcceptClient";

export const dynamic = "force-dynamic";

/**
 * The invitation landing page.
 *
 * The token is resolved on the server so an invalid or spent link never
 * renders a form that cannot succeed, and so the invitee's details are not
 * exposed through a public API that could be probed with guessed tokens.
 */
export default async function InvitePage({ params }: { params: { token: string } }) {
  // Someone already signed in cannot accept an invitation into a second
  // account in the same browser — send them where they meant to go.
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  const result = await lookupInvitation(params.token);

  if (!result.ok) {
    return (
      <Frame>
        <h1 className="text-lg font-semibold text-zinc-100">This link will not open</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">{result.error}</p>
        <Link
          href="/login"
          className="mt-6 inline-flex items-center justify-center rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800/60"
        >
          Go to sign in
        </Link>
      </Frame>
    );
  }

  return (
    <Frame>
      <InviteAcceptClient token={params.token} invitation={result.invitation} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-zinc-950 p-4">
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(rgba(0,255,136,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,136,0.1) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[600px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/5 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-4 inline-flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/20">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"
                  fill="#00ff88"
                />
              </svg>
            </div>
            <span className="text-2xl font-bold tracking-tight text-white">
              Attend<span className="text-emerald-400">IQ</span>
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6 backdrop-blur">
          {children}
        </div>
      </div>
    </div>
  );
}
