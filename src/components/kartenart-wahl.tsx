"use client";

import { Menu } from "@base-ui/react/menu";
import { CheckIcon, StackSimpleIcon } from "@phosphor-icons/react";
import { useSyncExternalStore } from "react";

import { KARTENARTEN, type Kartenart } from "@/lib/kartenarten";

// Gewählte Kartenart in localStorage merken
const SCHLUESSEL = "kartenart";
const EREIGNIS = "kartenart-geaendert";

function lese(): Kartenart {
  try {
    const w = localStorage.getItem(SCHLUESSEL);
    return KARTENARTEN.some((k) => k.wert === w) ? (w as Kartenart) : "schlicht";
  } catch {
    return "schlicht";
  }
}

function setze(art: Kartenart) {
  try {
    localStorage.setItem(SCHLUESSEL, art);
  } catch {
    // ohne localStorage gilt die Wahl nur bis zum Neuladen
  }
  window.dispatchEvent(new Event(EREIGNIS));
}

function abo(cb: () => void) {
  window.addEventListener(EREIGNIS, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EREIGNIS, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useKartenart(): [Kartenart, (a: Kartenart) => void] {
  const art = useSyncExternalStore(abo, lese, () => "schlicht" as const);
  return [art, setze];
}

/** Ebenen-Button oben links; die Kartenarten stehen in einem Menü dahinter. */
export function KartenartWahl({ art, onWahl }: { art: Kartenart; onWahl: (a: Kartenart) => void }) {
  const aktiv = KARTENARTEN.find((k) => k.wert === art)!;
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Kartenart wählen, aktuell ${aktiv.text}`}
        title="Kartenart"
        className="bg-background text-foreground hover:bg-muted focus-visible:ring-ring/50 data-popup-open:bg-muted grid size-9 place-items-center rounded-md border shadow-sm outline-none focus-visible:ring-3 pointer-coarse:size-10"
      >
        <StackSimpleIcon aria-hidden className="size-5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} className="z-30">
          <Menu.Popup className="bg-popover text-popover-foreground origin-(--transform-origin) min-w-56 rounded-lg border p-1 shadow-md outline-none motion-safe:transition-[transform,opacity] motion-safe:duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <p className="text-muted-foreground px-2.5 pt-1.5 pb-1 text-xs font-medium">Kartenart</p>
            <Menu.RadioGroup value={art} onValueChange={(v) => onWahl(v as Kartenart)}>
              {KARTENARTEN.map((k) => (
                <Menu.RadioItem
                  key={k.wert}
                  value={k.wert}
                  closeOnClick
                  className="data-highlighted:bg-muted grid cursor-default grid-cols-[1rem_1fr] items-start gap-x-2.5 rounded-md px-2.5 py-2 outline-none select-none pointer-coarse:py-2.5"
                >
                  <Menu.RadioItemIndicator className="col-start-1 mt-0.5">
                    <CheckIcon aria-hidden weight="bold" className="text-primary size-4" />
                  </Menu.RadioItemIndicator>
                  <span className="col-start-2">
                    <span className="block text-sm font-medium">{k.text}</span>
                    <span className="text-muted-foreground block text-xs">{k.beschreibung}</span>
                  </span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
