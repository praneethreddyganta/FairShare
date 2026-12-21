"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await getSupabase().rpc("join_group", { p_code: code });
      if (cancelled) return;
      if (error) setErr(error.message);
      else router.replace(`/g/${data}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [code, router]);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-3 px-6 text-center">
      {err ? (
        <>
          <p className="text-red-600">{err}</p>
          <Link href="/" className="underline">
            Back home
          </Link>
        </>
      ) : (
        <p className="text-stone-500">Sending your join request…</p>
      )}
    </main>
  );
}
