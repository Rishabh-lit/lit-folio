import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { NotificationBell } from "@/components/NotificationBell";

export function TopBar({ children, wide = false }: { children?: React.ReactNode; wide?: boolean }) {
  return (
    <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className={`mx-auto flex h-14 items-center gap-4 px-4 sm:px-6 ${wide ? "" : "max-w-5xl"}`}>
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-stone-900 text-xs text-white">LF</span>
          Lit Folio
        </Link>
        <div className="flex-1">{children}</div>
        <NotificationBell />
        <UserButton />
      </div>
    </header>
  );
}

export { timeAgo } from "@/components/review/time";
