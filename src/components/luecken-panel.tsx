"use client";

import { ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  KLASSEN_TEXT,
  LUECKEN_FARBEN,
  LUECKEN_KATEGORIEN,
  LUECKEN_UNBEWOHNT,
  SCHWELLE_TEXT,
  type Kategorie,
} from "@/lib/luecken";
import { radioTasten } from "@/lib/radiogruppe";

/** Eigenschaften eines Planungsraums in public/daten/versorgung.geojson */
export interface RaumInfo {
  id: string;
  name: string;
  bezirk: string;
  einwohner: number;
  /** mindestens 50 Einwohner; sonst ist ein Anteil wenig aussagekräftig */
  bewohnt: boolean;
  anteil: number;
  mittel: number;
  weit: number;
}

/** Ein Standortvorschlag aus public/daten/vorschlaege.geojson */
export interface VorschlagInfo {
  kategorie: Kategorie;
  rang: number;
  gewinn: number;
  raum: string;
  bezirk: string;
  lon: number;
  lat: number;
}

const zahl = (n: number) => n.toLocaleString("de-DE");
const rund = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10).toLocaleString("de-DE");
const prozent = (x: number) => x.toLocaleString("de-DE", { style: "percent" });
const meter = (m: number) =>
  m >= 1000 ? `${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km` : `${Math.round(m / 10) * 10} m`;

export function LueckenPanel({
  kategorie,
  onKategorie,
  an,
  onAn,
  laedt,
  fehler,
  raum,
  dunkel,
  vorschlaege,
}: {
  kategorie: Kategorie;
  onKategorie: (k: Kategorie) => void;
  an: boolean;
  onAn: (an: boolean) => void;
  laedt: boolean;
  fehler: boolean;
  raum: RaumInfo | null;
  dunkel: boolean;
  vorschlaege: number;
}) {
  const farben = dunkel ? LUECKEN_FARBEN.dunkel : LUECKEN_FARBEN.hell;
  const kText = LUECKEN_KATEGORIEN.find((k) => k.wert === kategorie)!;

  return (
    <section aria-labelledby="luecken-titel" className="space-y-3 border-t px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="luecken-an" id="luecken-titel" className="flex-1 text-sm font-medium pointer-coarse:py-2">
          Versorgungslücken zeigen
        </Label>
        <Switch id="luecken-an" checked={an} onCheckedChange={onAn} />
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Wie viele Bewohner:innen eines Planungsraums wohnen weiter als {SCHWELLE_TEXT} von der nächsten Toilette
        entfernt? Gezählt wird, wo Menschen tatsächlich wohnen, nicht Wald oder Gewerbe.
      </p>

      {an && (
        <>
          <div
            role="radiogroup"
            aria-label="Welche Toiletten zählen"
            onKeyDown={radioTasten}
            className="bg-muted grid grid-cols-4 gap-0.5 rounded-md p-0.5"
          >
            {LUECKEN_KATEGORIEN.map((k) => (
              <button
                key={k.wert}
                type="button"
                role="radio"
                aria-checked={kategorie === k.wert}
                tabIndex={kategorie === k.wert ? 0 : -1}
                aria-label={k.text}
                title={k.text}
                onClick={() => onKategorie(k.wert)}
                className="text-muted-foreground hover:text-foreground aria-checked:bg-background aria-checked:text-foreground focus-visible:ring-ring/50 rounded-[calc(var(--radius)-2px)] px-1 py-1.5 text-xs font-medium outline-none focus-visible:ring-3 aria-checked:shadow-sm pointer-coarse:py-2.5"
              >
                {k.kurz}
              </button>
            ))}
          </div>

          <figure className="space-y-1.5">
            <figcaption className="text-muted-foreground text-xs">
              Anteil der Bewohner:innen weiter als 500 m, {kText.text.toLowerCase()}
            </figcaption>
            <ol className="flex gap-0.5" aria-label="Legende">
              {KLASSEN_TEXT.map((t, i) => (
                <li key={t} className="min-w-0 flex-1">
                  <span aria-hidden className="block h-2.5 rounded-[3px]" style={{ backgroundColor: farben[i] }} />
                  <span className="text-muted-foreground mt-1 block text-[0.68rem] leading-tight">{t}</span>
                </li>
              ))}
            </ol>
            <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[0.68rem] leading-tight">
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="block size-2.5 rounded-[3px] opacity-60"
                  style={{ backgroundColor: LUECKEN_UNBEWOHNT[dunkel ? "dunkel" : "hell"] }}
                />
                kaum bewohnt
              </li>
              {vorschlaege > 0 && (
                <li className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="bg-foreground text-background grid size-4 place-items-center rounded-full text-[0.6rem] font-semibold"
                  >
                    1
                  </span>
                  Vorschlag für eine neue Toilette
                </li>
              )}
            </ul>
          </figure>

          {laedt && <p className="text-muted-foreground text-xs">Lade Planungsräume …</p>}
          {fehler && (
            <p className="text-destructive text-xs">Die Planungsräume konnten nicht geladen werden. Bitte neu laden.</p>
          )}

          {!raum && (
            <p className="text-muted-foreground text-xs">
              Einen Planungsraum oder eine Nummer auf der Karte antippen für Details.
            </p>
          )}

          <Link
            href="/daten#versorgung"
            className="text-primary inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
          >
            Rangliste und Methode
            <ArrowRightIcon aria-hidden className="size-3.5" />
          </Link>
        </>
      )}
    </section>
  );
}

/** Kennzahlen des angetippten Planungsraums; steht mobil oben im Sheet wie die Toiletten-Details */
export function RaumKarte({
  raum,
  kategorie,
  onSchliessen,
}: {
  raum: RaumInfo;
  kategorie: Kategorie;
  onSchliessen: () => void;
}) {
  const kText = LUECKEN_KATEGORIEN.find((k) => k.wert === kategorie)!;
  return (
    <section
      aria-labelledby="raum-titel"
      className="bg-accent/40 motion-safe:animate-in motion-safe:fade-in space-y-3 border-b px-5 py-5 motion-safe:duration-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="raum-titel" tabIndex={-1} className="outline-none text-base leading-snug font-semibold">
            {raum.name}
          </h2>
          <p className="text-muted-foreground text-xs">Planungsraum in {raum.bezirk}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-10"
          onClick={onSchliessen}
          aria-label="Planungsraum schließen"
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      {!raum.bewohnt && (
        <p className="text-sm leading-relaxed">
          Hier wohnt kaum jemand ({zahl(raum.einwohner)} Einwohner:innen). Deshalb ist der Raum auf der Karte grau.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Bewohner:innen weiter als 500 m</dt>
          <dd className="text-lg font-semibold tabular-nums">{raum.bewohnt ? prozent(raum.anteil) : "-"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Im Mittel zur nächsten</dt>
          <dd className="text-lg font-semibold tabular-nums">{meter(raum.mittel)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Einwohner:innen</dt>
          <dd className="tabular-nums">{zahl(raum.einwohner)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">davon weiter als 500 m</dt>
          <dd className="tabular-nums">{zahl(raum.weit)}</dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Gezählt: {kText.text.toLowerCase()}, Luftlinie. Wo im Raum die Menschen wohnen, kommt aus der Einwohnerdichte je
        Wohnblock. Die Zahlen sind Schätzungen.
      </p>
    </section>
  );
}

const ART: Record<Kategorie, string> = {
  alle: "Toilette",
  barrierefrei: "barrierefreie Toilette",
  rundUmDieUhr: "rund um die Uhr geöffnete Toilette",
  kostenlos: "kostenlose Toilette",
};

/** Details zu einem Standortvorschlag; gleiche Stelle wie die Planungsraum-Karte */
export function VorschlagKarte({
  vorschlag,
  anzahl,
  kategorie,
  onSchliessen,
}: {
  vorschlag: VorschlagInfo;
  anzahl: number;
  kategorie: Kategorie;
  onSchliessen: () => void;
}) {
  const art = ART[kategorie];
  return (
    <section
      aria-labelledby="vorschlag-titel"
      className="bg-accent/40 motion-safe:animate-in motion-safe:fade-in space-y-3 border-b px-5 py-5 motion-safe:duration-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">
            Vorschlag {vorschlag.rang} von {anzahl}
          </p>
          <h2 id="vorschlag-titel" tabIndex={-1} className="outline-none text-base leading-snug font-semibold">
            Neue {art} bei {vorschlag.raum}
          </h2>
          <p className="text-muted-foreground text-xs">{vorschlag.bezirk}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-10"
          onClick={onSchliessen}
          aria-label="Vorschlag schließen"
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      <div className="text-xs">
        <p className="text-muted-foreground">Hätten dann eine in 500 m</p>
        <p className="text-lg font-semibold tabular-nums">rund {rund(vorschlag.gewinn)} Menschen</p>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Gerechnet wird Schritt für Schritt: Jeder Vorschlag zählt nur die Menschen, die von den Vorschlägen davor noch
        nicht erreicht werden. Der Punkt markiert eine Gegend, keinen geprüften Bauplatz. Ob dort Platz, Wasser und
        Strom vorhanden sind, ist nicht berücksichtigt.
      </p>
    </section>
  );
}
