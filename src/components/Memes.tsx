"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { MEME_CHOICES, type Meme } from "@/lib/memes";
import Sheet from "./Sheet";

/** Each person's own choice: it changes only what they see and receive. */
export default function Memes({ userId, value, reload, onClose }: { userId: string; value: Meme; reload: () => Promise<void>; onClose: () => void }) {
  const [picked, setPicked] = useState(value);
  const [err, setErr] = useState<string | null>(null);

  async function pick(meme: Meme) {
    setErr(null);
    // only these two columns, so the notification switches stay as they are
    const { error } = await getSupabase().from("notification_prefs").upsert({ user_id: userId, meme });
    if (error) return setErr(error.message);
    setPicked(meme);
    await reload();
  }

  return (
    <Sheet title="Egg dialogues" onClose={onClose}>
      <p className="text-sm text-quiet">Only you see the ones you pick.</p>
      <fieldset>
        {MEME_CHOICES.map((c) => (
          <label key={c.key} className="flex cursor-pointer items-center justify-between gap-3 border-t border-sand py-3 first-of-type:border-0">
            <span>
              <span className="block font-medium">{c.name}</span>
              <span className="block text-sm text-quiet">{c.sample}</span>
            </span>
            <input type="radio" name="meme" checked={picked === c.key} onChange={() => pick(c.key)} className="h-5 w-5 shrink-0 accent-plum" />
          </label>
        ))}
      </fieldset>
      {err && <p className="text-sm text-owes">{err}</p>}
    </Sheet>
  );
}
