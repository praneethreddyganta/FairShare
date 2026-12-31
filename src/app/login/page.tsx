"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { GoogleIcon } from "@/components/icons";
import { btnPrimary } from "@/components/ui";

function LoginInner() {
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(params.get("error") ? "Sign-in failed. Try again." : null);

  async function signIn() {
    setBusy(true);
    setErr(null);
    const next = params.get("next") ?? "/";
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: "select_account" }, // else Google silently reuses the signed-in account
      },
    });
    if (error) {
      setErr(error.message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col pb-8">
      {/* plain CSS background: a fixed decoration, faded into the page at the bottom */}
      <div
        aria-hidden
        className="min-h-72 flex-1 bg-[url(/photo-login.webp)] bg-cover bg-bottom [mask-image:linear-gradient(black_88%,transparent)]"
      />
      <div className="px-8 pt-2">
        <h1 className="font-serif text-5xl font-semibold tracking-tight">FairShare</h1>
        <p className="mt-3 max-w-72 text-lg leading-relaxed text-espresso">
          Track what your flat buys and who actually uses it. Everyone pays for what they ate.
        </p>
      </div>
      <div className="mt-7 px-6 text-center">
        <button onClick={signIn} disabled={busy} className={`${btnPrimary} flex w-full items-center justify-center gap-4 py-4 text-lg`}>
          <GoogleIcon className="h-6 w-6" />
          {busy ? "Redirecting…" : "Continue with Google"}
        </button>
        {err && <p className="mt-3 text-sm text-owes">{err}</p>}
        <Link href="/privacy" className="mt-5 inline-block text-espresso underline underline-offset-4">
          Privacy Policy
        </Link>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
