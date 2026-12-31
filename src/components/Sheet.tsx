"use client";

import { useEffect, useRef, useState } from "react";
import { btnGhost, btnPrimary } from "./ui";

/** Bottom sheet on the native <dialog>: Escape, focus trap and the backdrop come for free. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="sheet mx-auto mb-0 mt-auto w-full max-w-md rounded-t-3xl bg-porcelain p-0 text-ink backdrop:bg-ink/50"
    >
      <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
        <h2 className="text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** "Are you sure?" with what will happen and a button named after it. */
export function ConfirmSheet({
  title,
  text,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  action: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="text-quiet">{text}</p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onClose} className={`${btnGhost} py-3 text-base`}>
          Cancel
        </button>
        <button
          autoFocus
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            onClose();
          }}
          className={btnPrimary}
        >
          {action}
        </button>
      </div>
    </Sheet>
  );
}
