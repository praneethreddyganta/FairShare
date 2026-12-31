"use client";

import { useEffect, useRef } from "react";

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
      className="sheet mx-auto mb-0 mt-auto w-full max-w-md rounded-t-3xl bg-white p-0 text-stone-900 backdrop:bg-black/50 dark:bg-stone-900 dark:text-stone-100"
    >
      <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
