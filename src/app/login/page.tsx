"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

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
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">FairShare</h1>
        <p className="mt-2 text-stone-500">
          Track what your flat buys and who actually uses it. Everyone pays for what they ate.
        </p>
      </div>
      <button
        onClick={signIn}
        disabled={busy}
        className="rounded-xl bg-amber-500 px-4 py-3 font-semibold text-stone-900 active:scale-[0.98]"
      >
        {busy ? "Redirecting…" : "Continue with Google"}
      </button>
      {err && <p className="text-sm text-red-600">{err}</p>}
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
