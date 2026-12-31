import { NextIcon } from "./icons";

/** Icon, text and an arrow: opens a sheet or another page. */
export default function RowButton({ icon, children, onClick }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-2xl border border-sand/70 bg-card px-4 py-3.5 text-left shadow-[0_1px_3px_rgb(91_62_46/0.08)] active:scale-[0.99]"
    >
      {icon}
      <span className="flex-1">{children}</span>
      <NextIcon className="h-5 w-5" />
    </button>
  );
}
