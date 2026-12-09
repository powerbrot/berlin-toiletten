import { ToiletIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";

import { FarbschemaUmschalter } from "@/components/farbschema-umschalter";
import { ToilettenKarte } from "@/components/toiletten-karte";
import { getDatenstand } from "@/lib/data/toiletten";

export default async function Home() {
  const { toiletten, quelle, stand } = await getDatenstand();

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center justify-between gap-4 border-b pt-[env(safe-area-inset-top)] pr-[max(1.25rem,env(safe-area-inset-right))] pl-[max(1.25rem,env(safe-area-inset-left))]">
        <h1 className="flex min-w-0 items-center gap-2 text-[0.95rem] font-semibold tracking-tight">
          <ToiletIcon aria-hidden weight="duotone" className="text-primary size-5 shrink-0" />
          <span className="truncate">
            <span className="hidden sm:inline">Öffentliche </span>Toiletten in Berlin
          </span>
        </h1>
        <nav className="flex shrink-0 items-center gap-4 text-sm">
          {/* Datum nur, wenn der Dienst ausgefallen ist und ein älterer Stand gezeigt wird */}
          {quelle === "snapshot" && (
            <span className="text-muted-foreground hidden sm:inline">Datenstand {formatStand(stand)}</span>
          )}
          <Link href="/daten" className="hover:text-primary whitespace-nowrap underline-offset-4 hover:underline">
            <span className="hidden sm:inline">Über die </span>Daten
          </Link>
          <FarbschemaUmschalter />
        </nav>
      </header>
      <ToilettenKarte toiletten={toiletten} />
    </main>
  );
}

function formatStand(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });
}
