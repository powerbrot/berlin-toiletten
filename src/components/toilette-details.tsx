"use client";

import {
  ArrowSquareOutIcon,
  BabyIcon,
  ClockIcon,
  CoinsIcon,
  PersonSimpleWalkIcon,
  WheelchairIcon,
  XIcon,
} from "@phosphor-icons/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Toilette } from "@/lib/data/aufbereitung";
import { ZUSTAND_TEXT, type Zustand } from "@/lib/oeffnungsstatus";

export interface Punkt {
  lon: number;
  lat: number;
}

/** Näherungsweise Entfernung in Metern (für Berlin genau genug) */
export function entfernung(a: Punkt, b: Punkt) {
  const k = Math.PI / 180;
  const x = (b.lon - a.lon) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  const y = (b.lat - a.lat) * k;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

export const formatEntfernung = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km`;

/** Fußweg-Route auf openstreetmap.org (Routing: FOSSGIS OSRM) */
function routeLink(von: Punkt | null, nach: Punkt) {
  const p = (x: Punkt) => `${x.lat.toFixed(6)},${x.lon.toFixed(6)}`;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${von ? p(von) : ""};${p(nach)}`;
}

/** Zeichen wie auf der Karte: gefüllt, Ring oder klein. */
export function Zeichen({ art, className = "" }: { art: Zustand; className?: string }) {
  const form = {
    offen: "size-3 rounded-full bg-[var(--punkt-offen)]",
    geschlossen: "size-3 rounded-full border-2 border-[var(--punkt-geschlossen)] bg-background",
    unklar: "size-2 rounded-full bg-[var(--punkt-unklar)] m-0.5",
  }[art];
  return <span aria-hidden className={`inline-block shrink-0 ${form} ${className}`} />;
}

export function ToiletteDetails({
  toilette: t,
  zustand: z,
  von,
  vonText,
  onSchliessen,
}: {
  toilette: Toilette;
  zustand: Zustand;
  von: Punkt | null;
  vonText: string | null;
  onSchliessen: () => void;
}) {
  const jaNein = (v: string | null) =>
    v === "ja" ? "Ja" : v === "nein" ? "Nein" : v === "teilweise" ? "Teilweise" : "Keine Angabe";
  const entgelt =
    t.entgeltEur == null
      ? "Keine Angabe"
      : t.entgeltEur === 0
        ? "Kostenlos"
        : t.entgeltEur.toLocaleString("de-DE", { style: "currency", currency: "EUR" }) +
          (t.zahlungsart ? `, ${t.zahlungsart}` : "");
  const m = von ? entfernung(von, t) : null;

  return (
    <section
      aria-labelledby="details-titel"
      className="bg-accent/40 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 space-y-4 border-b px-5 py-5 motion-safe:duration-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <h2 id="details-titel" tabIndex={-1} className="outline-none text-base leading-snug font-semibold">
            {t.standort ?? "Ohne Bezeichnung"}
          </h2>
          <p className="text-muted-foreground text-xs">{[t.kategorie, t.bezirk].filter(Boolean).join(", ")}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-10"
          onClick={onSchliessen}
          aria-label="Details schließen"
        >
          <XIcon aria-hidden />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Badge variant={z === "offen" ? "default" : "outline"} className="gap-1.5">
          <Zeichen art={z} className={z === "offen" ? "bg-primary-foreground" : ""} />
          {ZUSTAND_TEXT[z]}
        </Badge>
        {m != null && (
          <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
            <PersonSimpleWalkIcon aria-hidden className="size-4" />
            {formatEntfernung(m)} Luftlinie{vonText ? ` von ${vonText}` : ""}
          </span>
        )}
      </div>

      <dl className="space-y-2.5 text-sm">
        <Fakt icon={<CoinsIcon aria-hidden />} name="Entgelt" wert={entgelt} />
        <Fakt icon={<WheelchairIcon aria-hidden />} name="Barrierefrei" wert={jaNein(t.barrierefrei)} />
        <Fakt icon={<BabyIcon aria-hidden />} name="Wickeltisch" wert={jaNein(t.wickeltisch)} />
        <Fakt
          icon={<ClockIcon aria-hidden />}
          name="Öffnungszeiten"
          wert={<span className="whitespace-pre-line">{t.oeffnungszeitenText ?? "Keine Angabe"}</span>}
        />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {t.betreiber ? <p className="text-muted-foreground text-xs">Betrieben von {t.betreiber}</p> : <span />}
        <a
          href={routeLink(von, t)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
        >
          Fußweg anzeigen
          <ArrowSquareOutIcon aria-hidden className="size-4" />
          <span className="sr-only">(öffnet OpenStreetMap in neuem Tab)</span>
        </a>
      </div>
    </section>
  );
}

function Fakt({ icon, name, wert }: { icon: React.ReactNode; name: string; wert: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[1.25rem_1fr] gap-x-2.5">
      <span className="text-muted-foreground pt-0.5 [&>svg]:size-4.5">{icon}</span>
      <div>
        <dt className="text-muted-foreground text-xs">{name}</dt>
        <dd className="leading-snug">{wert}</dd>
      </div>
    </div>
  );
}
