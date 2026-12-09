"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useSyncExternalStore, type ReactNode, type Ref, type RefObject } from "react";

/**
 * Bedienfeld: ab md eine normale Seitenleiste, darunter ein Bottom Sheet.
 *
 * Das Sheet ist der Drawer von Base UI (schon über shadcn im Projekt), nicht-modal und immer offen,
 * mit drei Rastpunkten wie bei Karten-Apps: klein (nur Hauptbutton), halbe Höhe, fast ganz offen.
 * Ziehen, Wischen mit Schwung, Scrollen im Inhalt und Gummiband übernimmt Base UI.
 * Vor der Hydrierung zeigt das Server-HTML die Seitenleiste; auf Mobilgeräten sieht sie per CSS
 * (".blatt" in globals.css) schon aus wie das kleine Sheet, damit nichts springt.
 */

export type Stufe = "klein" | "mittel" | "gross";
export type Hoehen = Record<Stufe, number>;

/** Griff + Überschrift + Hauptbutton, siehe Aufbau in toiletten-karte.tsx */
const KOPF_PX = 120;
/** So viel Karte bleibt oben sichtbar, wenn das Sheet ganz offen ist */
const LUECKE_OBEN_PX = 48;
const MOBIL_MQ = "(max-width: 47.99rem)";

export const istMobil = () => typeof window !== "undefined" && window.matchMedia(MOBIL_MQ).matches;

const aboMobil = (cb: () => void) => {
  const mq = window.matchMedia(MOBIL_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const nichtMobil = () => false;

/** Sichtbare Höhe je Stufe in px, aus verfügbarer Höhe und unterem Safe-Area-Abstand */
export function berechneHoehen(raum: number, sicherUnten: number): Hoehen {
  const gross = Math.max(raum - LUECKE_OBEN_PX, 0);
  const mittel = Math.round(raum * 0.5);
  const klein = Math.min(KOPF_PX + sicherUnten, mittel - 24);
  return { klein, mittel, gross };
}

export function MobilesBlatt({
  stufe,
  onStufe,
  hoehen,
  container,
  inhaltRef,
  titel,
  className,
  children,
}: {
  stufe: Stufe;
  onStufe: (s: Stufe) => void;
  hoehen: Hoehen | null;
  /** Element, in dem das Sheet liegt (Kartenbereich) */
  container: RefObject<HTMLElement | null>;
  inhaltRef?: Ref<HTMLDivElement>;
  titel: string;
  className?: string;
  children: ReactNode;
}) {
  const mobil = useSyncExternalStore(aboMobil, istMobil, nichtMobil);

  if (!mobil || !hoehen) {
    return (
      <aside aria-label={titel} className={`blatt bg-background flex flex-col ${className ?? ""}`}>
        <div aria-hidden className="flex h-7 shrink-0 items-center justify-center md:hidden">
          <span className="bg-muted-foreground/35 h-1.5 w-10 rounded-full" />
        </div>
        <div
          ref={inhaltRef}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
        >
          {children}
        </div>
      </aside>
    );
  }

  // Rastpunkte: px-Werte > 1, Bruchteile beziehen sich auf die Höhe des Kartenbereichs
  const punkte: Record<Stufe, number> = { klein: hoehen.klein, mittel: 0.5, gross: 1 };
  const zuStufe = (p: Drawer.Root.SnapPoint | null): Stufe =>
    p === punkte.gross ? "gross" : p === punkte.mittel ? "mittel" : "klein";

  return (
    <Drawer.Root
      open
      modal={false}
      disablePointerDismissal
      onOpenChange={(offen, details) => {
        // Das Sheet bleibt immer offen; nach unten Wischen rastet nur auf "klein" ein
        if (!offen) details.cancel();
      }}
      snapPoints={[punkte.klein, punkte.mittel, punkte.gross]}
      snapPoint={punkte[stufe]}
      onSnapPointChange={(p, details) => {
        // Schnelles Wischen nach unten will das Sheet schließen (Rastpunkt null). Ließe man das zu und
        // bräche erst das Schließen ab, spränge Base UI auf die vorherige Stufe zurück. Deshalb hier
        // abfangen und stattdessen auf "klein" einrasten.
        if (p === null) {
          details.cancel();
          onStufe("klein");
          return;
        }
        onStufe(zuStufe(p));
      }}
    >
      <Drawer.Portal container={container}>
        <Drawer.Viewport className="pointer-events-none absolute inset-0 z-10 flex items-end">
          <Drawer.Popup
            initialFocus={false}
            style={{ "--blatt-h": `${hoehen.gross}px` } as React.CSSProperties}
            className="bg-background pointer-events-auto relative flex h-(--blatt-h) w-full touch-none flex-col rounded-t-2xl border-t shadow-[0_-6px_24px_oklch(0.21_0.015_255/0.12)] outline-none [padding-bottom:max(0px,calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] [transform:translateY(calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] transition-transform duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-swiping:select-none motion-reduce:transition-none"
          >
            <button
              type="button"
              onClick={() => onStufe(stufe === "gross" ? "klein" : stufe === "klein" ? "mittel" : "gross")}
              aria-label={stufe === "gross" ? "Bedienfeld verkleinern" : "Bedienfeld vergrößern"}
              className="focus-visible:[&>span]:bg-ring flex h-7 w-full shrink-0 cursor-grab items-center justify-center outline-none"
            >
              <span aria-hidden className="bg-muted-foreground/35 h-1.5 w-10 rounded-full" />
            </button>
            <Drawer.Title className="sr-only">{titel}</Drawer.Title>
            <Drawer.Content
              ref={inhaltRef}
              onFocus={(e) => {
                // Eingabefeld: ganz öffnen, damit die Tastatur nichts verdeckt
                if (stufe !== "gross" && (e.target as HTMLElement).matches("input, textarea, select")) onStufe("gross");
              }}
              className="flex min-h-0 flex-1 touch-auto flex-col overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
            >
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
