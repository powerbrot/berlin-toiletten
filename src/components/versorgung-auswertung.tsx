import versorgung from "../../data/derived/versorgung.json";

import type { Kategorie, RaumErgebnis, Vorschlag, Zusammenfassung } from "@/lib/analyse/versorgung";
import { LUECKEN_KATEGORIEN } from "@/lib/luecken";

/**
 * Auswertung der Versorgungsanalyse für die Datenseite (Server-Komponente, liest data/derived/versorgung.json).
 * Erzeugt mit `npm run versorgung`.
 */

const daten = versorgung as unknown as {
  meta: {
    erstellt: string;
    methode: { rasterM: number; wohnRasterM: number; schwelleM: number };
    quellen: Record<
      "toiletten" | "einwohner" | "planungsraeume" | "bloecke",
      { datensatz: string; lizenz: string; abgerufen?: string; stand?: string }
    >;
  };
  zusammenfassung: Zusammenfassung;
  vorschlaege: Record<Kategorie, (Vorschlag & { raum: string; bezirk: string })[]>;
  raeume: RaumErgebnis[];
};

const zahl = (n: number) => n.toLocaleString("de-DE");
const prozent = (x: number) => x.toLocaleString("de-DE", { style: "percent", maximumFractionDigits: 0 });
const mio = (n: number) => `${(n / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 2 })} Mio.`;
const rund = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10).toLocaleString("de-DE");
const meter = (m: number) =>
  m >= 1000 ? `${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km` : `${Math.round(m / 10) * 10} m`;

const STAT_TEXT: Record<Kategorie, string> = {
  alle: "wohnen weiter als 500 m von jeder Toilette",
  barrierefrei: "weiter als 500 m von einer barrierefreien",
  rundUmDieUhr: "weiter als 500 m von einer, die rund um die Uhr offen hat",
  kostenlos: "weiter als 500 m von einer kostenlosen",
};

const link = "underline decoration-border underline-offset-4 hover:decoration-primary";

function bezirke(k: Kategorie) {
  const summe = new Map<string, { einwohner: number; weit: number }>();
  for (const r of daten.raeume) {
    const b = summe.get(r.bezirk) ?? { einwohner: 0, weit: 0 };
    b.einwohner += r.einwohner;
    b.weit += r.kategorien[k].einwohnerWeit;
    summe.set(r.bezirk, b);
  }
  return [...summe]
    .map(([name, v]) => ({ name, ...v, anteil: v.einwohner ? v.weit / v.einwohner : 0 }))
    .sort((a, b) => b.anteil - a.anteil);
}

export function VersorgungAuswertung() {
  const { zusammenfassung: z, meta } = daten;
  const bez = bezirke("alle");
  const groessteLuecken = [...daten.raeume]
    .sort((a, b) => b.kategorien.alle.einwohnerWeit - a.kategorien.alle.einwohnerWeit)
    .slice(0, 10);
  const vorschlaege = daten.vorschlaege.alle;
  const zehn = vorschlaege[Math.min(9, vorschlaege.length - 1)];
  const blockStand = meta.quellen.bloecke.stand;
  const einwohnerStand = meta.quellen.einwohner.stand?.replace(/^(\d{4})(\d{2})$/, "$2/$1");

  return (
    <section aria-labelledby="versorgung" className="mt-16">
      <h2 id="versorgung" className="scroll-mt-8 text-xl font-semibold tracking-tight">
        Wo fehlen Toiletten?
      </h2>
      <p className="text-muted-foreground mt-3 max-w-[65ch] leading-relaxed">
        Für jeden der 542 Planungsräume Berlins habe ich geschätzt, wie viele Menschen weiter als{" "}
        {meta.methode.schwelleM} m Luftlinie von der nächsten öffentlichen Toilette entfernt wohnen. Das sind etwa 8 bis
        10 Minuten zu Fuß. Gezählt wird dort, wo die Menschen tatsächlich wohnen: Wald, Wasser und Gewerbegebiete fallen
        heraus. Auf der Karte lassen sich die Lücken unter „Versorgungslücken zeigen“ einblenden.
      </p>

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-y py-6 md:grid-cols-4">
        {LUECKEN_KATEGORIEN.map((k) => {
          const w = z.weit[k.wert];
          return (
            <div key={k.wert} className="flex flex-col-reverse justify-end">
              <dt className="text-muted-foreground mt-1 text-sm leading-snug">{STAT_TEXT[k.wert]}</dt>
              <dd>
                <span className="text-3xl font-semibold tracking-tight tabular-nums">{prozent(w.anteil)}</span>
                <span className="text-muted-foreground ml-1.5 text-sm tabular-nums">{mio(w.einwohner)}</span>
              </dd>
            </div>
          );
        })}
      </dl>

      <h3 className="mt-10 text-base font-semibold">Bezirke</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        Anteil der Einwohner:innen weiter als 500 m von jeder Toilette, größte Lücke oben.
      </p>
      <ul className="mt-4 space-y-2">
        {bez.map((b) => (
          <li
            key={b.name}
            className="grid grid-cols-[9.5rem_1fr_3rem] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_3rem]"
          >
            <span className="truncate">{b.name}</span>
            <span className="bg-muted h-2.5 overflow-hidden rounded-full" aria-hidden>
              <span className="block h-full rounded-full bg-[#338ced]" style={{ width: `${b.anteil * 100}%` }} />
            </span>
            <span className="text-right tabular-nums">{prozent(b.anteil)}</span>
          </li>
        ))}
      </ul>

      <h3 className="mt-10 text-base font-semibold">Wo eine neue Toilette am meisten bringt</h3>
      {zehn && (
        <p className="mt-2 max-w-[65ch] leading-relaxed">
          Mit {zehn.rang} neuen Toiletten an den richtigen Stellen hätten rund{" "}
          <strong className="font-semibold tabular-nums">{rund(zehn.kumuliert)} Menschen</strong> mehr eine Toilette in
          höchstens {meta.methode.schwelleM} m Entfernung.
        </p>
      )}
      <p className="text-muted-foreground mt-1 max-w-[65ch] text-sm leading-relaxed">
        Schritt für Schritt gewählt: Jeder Ort ist der, an dem eine neue Toilette die meisten bisher unversorgten
        Menschen erreicht. Auf der Karte sind die Orte als Nummern eingezeichnet.
      </p>
      <div role="region" aria-label="Tabelle: Wo eine neue Toilette am meisten bringt" tabIndex={0} className="focus-visible:ring-ring/50 mt-4 overflow-x-auto rounded-sm outline-none focus-visible:ring-3">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-xs">
              <th className="py-2 pr-3 font-medium">Nr.</th>
              <th className="py-2 pr-3 font-medium">Gegend</th>
              <th className="py-2 pr-3 font-medium">Bezirk</th>
              <th className="py-2 pr-3 text-right font-medium">neu versorgt</th>
              <th className="py-2 text-right font-medium">zusammen</th>
            </tr>
          </thead>
          <tbody>
            {vorschlaege.map((v) => (
              <tr key={v.rang} className="border-b last:border-0">
                <td className="py-2 pr-3 tabular-nums">{v.rang}</td>
                <td className="py-2 pr-3">{v.raum}</td>
                <td className="text-muted-foreground py-2 pr-3">{v.bezirk}</td>
                <td className="py-2 pr-3 text-right font-medium tabular-nums">{rund(v.gewinn)}</td>
                <td className="text-muted-foreground py-2 text-right tabular-nums">{rund(v.kumuliert)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mt-10 text-base font-semibold">Die zehn größten Lücken</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        Planungsräume mit den meisten Einwohner:innen weiter als 500 m.
      </p>
      <div role="region" aria-label="Tabelle: Die zehn größten Lücken" tabIndex={0} className="focus-visible:ring-ring/50 mt-4 overflow-x-auto rounded-sm outline-none focus-visible:ring-3">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-xs">
              <th className="py-2 pr-3 font-medium">Planungsraum</th>
              <th className="py-2 pr-3 font-medium">Bezirk</th>
              <th className="py-2 pr-3 text-right font-medium">Einwohner:innen</th>
              <th className="py-2 pr-3 text-right font-medium">davon weiter weg</th>
              <th className="py-2 text-right font-medium">im Mittel</th>
            </tr>
          </thead>
          <tbody>
            {groessteLuecken.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="py-2 pr-3">{r.name}</td>
                <td className="text-muted-foreground py-2 pr-3">{r.bezirk}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{zahl(r.einwohner)}</td>
                <td className="py-2 pr-3 text-right font-medium tabular-nums">
                  {zahl(r.kategorien.alle.einwohnerWeit)}
                </td>
                <td className="py-2 text-right tabular-nums">{meter(r.kategorien.alle.mittelM)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mt-10 text-base font-semibold">So habe ich gerechnet</h3>
      <ul className="marker:text-muted-foreground mt-3 max-w-[65ch] list-disc space-y-2 pl-5 text-sm leading-relaxed">
        <li>
          Wo Menschen wohnen, weiß ich aus der Einwohnerdichte je Wohnblock (Stand {blockStand}). In jeden bewohnten
          Block lege ich Punkte im Abstand von {meta.methode.wohnRasterM} m und verteile seine Einwohner:innen darauf.
          Je Planungsraum rechne ich die Punkte auf die aktuelle amtliche Einwohnerzahl hoch.
        </li>
        <li>
          Für jeden Punkt messe ich die Luftlinie zur nächsten passenden Toilette. Pissoirs und Veranstaltungstoiletten
          zählen nicht. Je Planungsraum ergibt das, wie viele Menschen weiter als {meta.methode.schwelleM} m entfernt
          wohnen. Räume mit weniger als 50 Einwohner:innen sind auf der Karte grau.
        </li>
        <li>
          Für die Vorschläge prüfe ich jede 100-m-Zelle, in der unversorgte Menschen wohnen, und nehme die mit den
          meisten Menschen im Umkreis von {meta.methode.schwelleM} m. Diese gelten dann als versorgt, und die Suche
          beginnt von vorn.
        </li>
        <li>
          Grenzen der Schätzung: Fußwege sind in der Stadt etwa 20 bis 40 % länger als die Luftlinie. Gezählt werden nur
          Bewohner:innen. Wer pendelt, einkauft, ausgeht oder im Park ist, fehlt; dort kann der Bedarf auch ohne
          Anwohner:innen groß sein. Bei den Öffnungszeiten zählt nur „rund um die Uhr“. Die 500 m sind eine eigene
          Annahme, keine amtliche Norm. Ob an einem vorgeschlagenen Ort Platz, Wasser und Strom vorhanden sind, ist
          nicht geprüft.
        </li>
        <li>Einwohner:innen am Hauptwohnsitz, Stand {einwohnerStand}.</li>
      </ul>

      <p className="text-muted-foreground mt-6 text-sm">
        Die verwendeten Datensätze stehen unter{" "}
        <a href="#quellen" className={link}>
          Woher die Daten kommen
        </a>
        .
      </p>
    </section>
  );
}
