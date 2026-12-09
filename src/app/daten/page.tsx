import { ArrowLeftIcon, CaretRightIcon } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";

import versorgung from "../../../data/derived/versorgung.json";

import { FarbschemaUmschalter } from "@/components/farbschema-umschalter";
import { VersorgungAuswertung } from "@/components/versorgung-auswertung";
import { getDatenstand } from "@/lib/data/toiletten";
import { DATASET_URL, WFS_BASE } from "@/lib/data/wfs";

export const metadata: Metadata = { title: "Über die Daten | Öffentliche Toiletten in Berlin" };

/** Was die Karte aus dem jeweiligen Status macht, steht direkt dabei */
const STATUS_TEXT: Record<string, { text: string; karte: string }> = {
  rund_um_die_uhr: { text: "Rund um die Uhr geöffnet", karte: "immer „offen“" },
  feste_zeiten: { text: "Feste Öffnungszeiten", karte: "„offen“ oder „geschlossen“" },
  bedingt: {
    text: "Hängt von etwas anderem ab, etwa von den Öffnungszeiten eines Friedhofs",
    karte: "„unklar“, außer es steht eine Uhrzeit dabei",
  },
  unbekannt: { text: "Keine Angabe", karte: "„unklar“" },
  nicht_auswertbar: { text: "Angabe nicht eindeutig", karte: "„unklar“" },
};

const FELD_TEXT: Record<string, string> = {
  bezirk: "Bezirk",
  kategorie: "Art der Toilette",
  betreiber: "Betreiber",
  modelltyp: "Modell",
  oeffnungszeiten: "Öffnungszeiten",
  nutzungsentgelt: "Preis",
  zahlungsart: "Zahlungsart",
  barrierefrei: "Barrierefrei",
  barrierearm: "Barrierearm",
  wickeltisch: "Wickeltisch",
  kabinen: "Anzahl Kabinen",
  raucherlokal: "Raucherlokal",
};

const ABSCHNITTE = [
  { id: "warum", text: "Warum diese Karte" },
  { id: "versorgung", text: "Wo Toiletten fehlen" },
  { id: "quellen", text: "Woher die Daten kommen" },
  { id: "qualitaet", text: "Wie verlässlich sie sind" },
  { id: "rueckmeldung", text: "Was besser werden könnte" },
  { id: "datenschutz", text: "Datenschutz" },
];

const auswertung = versorgung as unknown as {
  meta: { quellen: Record<string, { datensatz: string }> };
  raeume: { ab65: number; kategorien: { alle: { anteilWeit: number } } }[];
};
const quellen = auswertung.meta.quellen;

/** Ab 65 weiter als 500 m: Anteil je Planungsraum auf die Älteren übertragen (gleiche Verteilung angenommen) */
const aelter = auswertung.raeume.reduce(
  (s, r) => ({ weit: s.weit + r.ab65 * r.kategorien.alle.anteilWeit, alle: s.alle + r.ab65 }),
  { weit: 0, alle: 0 },
);

/** Stand der App-Store-Angaben; bei einer Überarbeitung neu prüfen */
const APP = {
  url: "https://apps.apple.com/de/app/berliner-toilette/id1443789528",
  sterne: "2,4",
  bewertungen: 43,
  stand: "Dezember 2026",
  letztesUpdate: "Juli 2025",
};

const pct = (x: number) => x.toLocaleString("de-DE", { style: "percent" });
const link = "underline decoration-border underline-offset-4 hover:decoration-primary";
const h2 = "scroll-mt-8 text-xl font-semibold tracking-tight";
const absatz = "text-muted-foreground mt-3 max-w-[65ch] leading-relaxed";
const klein = "text-muted-foreground mt-2 max-w-[65ch] text-sm leading-relaxed";
const liste = "marker:text-muted-foreground max-w-[65ch] list-disc space-y-2 pl-5 text-sm leading-relaxed";
const aufklapper =
  "flex cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden pointer-coarse:py-2";

export default async function DatenPage() {
  const { toiletten, qualitaet: q, quelle, stand } = await getDatenstand();
  const standDatum = new Date(stand);
  const standText = Number.isNaN(standDatum.getTime())
    ? "unbekannt"
    : standDatum.toLocaleString("de-DE", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Berlin" });
  const auswertbar = q.oeffnungszeiten.status
    .filter(([s]) => s === "rund_um_die_uhr" || s === "feste_zeiten")
    .reduce((a, [, c]) => a + c, 0);
  const felderSortiert = [...q.felder].sort((a, b) => a.anteil - b.anteil);
  const zaehle = (f: (t: (typeof toiletten)[number]) => boolean) => toiletten.filter(f).length;
  const ohneZahlungsart = 1 - (q.felder.find((f) => f.feld === "zahlungsart")?.anteil ?? 1);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 md:py-14">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Zur Karte
        </Link>
        <FarbschemaUmschalter />
      </div>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight md:text-4xl">Über die Daten</h1>
      <p className="mt-4 max-w-[60ch] text-lg leading-relaxed">
        Woher die Toiletten auf der Karte stammen, wo in Berlin Toiletten fehlen und wie verlässlich die Angaben sind.
      </p>

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-y py-6 md:grid-cols-4">
        <Kennzahl wert={q.anzahl} text="öffentliche Toiletten im Datensatz" />
        <Kennzahl wert={zaehle((t) => t.oeffnungszeitenStatus === "rund_um_die_uhr")} text="rund um die Uhr geöffnet" />
        <Kennzahl wert={zaehle((t) => t.barrierefrei === "ja")} text="barrierefrei" />
        <Kennzahl wert={zaehle((t) => t.kostenlos === true)} text="kostenlos" />
      </dl>
      <p className="text-muted-foreground mt-3 text-sm">
        Die Karte holt sich die Daten täglich neu vom Land Berlin.
        {quelle === "snapshot" &&
          ` Der Dienst war zuletzt nicht erreichbar, deshalb ist der gespeicherte Stand vom ${standText} zu sehen.`}
      </p>

      <nav aria-labelledby="inhalt-titel" className="mt-10">
        <h2 id="inhalt-titel" className="text-muted-foreground text-sm">
          Auf dieser Seite
        </h2>
        <ol className="mt-3 flex flex-wrap gap-2">
          {ABSCHNITTE.map((a) => (
            <li key={a.id}>
              <a
                href={`#${a.id}`}
                className="bg-secondary hover:bg-accent inline-flex rounded-md px-3 py-1.5 text-sm transition-colors pointer-coarse:py-2.5"
              >
                {a.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <section aria-labelledby="warum" className="mt-16">
        <h2 id="warum" className={h2}>
          Warum es diese Karte gibt
        </h2>
        <p className={absatz}>
          Wer dringend muss, hat keine Zeit zum Suchen. Für ältere Menschen, Familien mit kleinen Kindern, Menschen mit
          Darmerkrankungen oder im Rollstuhl hängt viel davon ab, ob unterwegs eine Toilette erreichbar ist und gerade
          offen hat.
        </p>
        <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
          <Grund titel="Die Daten gibt es, nutzbar sind sie kaum">
            Das Land veröffentlicht alle {q.anzahl} Standorte als offene Daten. Die Öffnungszeiten stehen dort aber als
            freier Text in {q.oeffnungszeiten.schreibweisen} Schreibweisen. Ob eine Toilette jetzt geöffnet ist, lässt
            sich daraus nicht direkt ablesen. Diese Karte rechnet es für jeden Zeitpunkt aus, mit Berliner Feiertagen.
          </Grund>
          <Grund titel="Die offizielle App ist vor allem zum Bezahlen da">
            Die App „Berliner Toilette“ des Betreibers Wall hat im App Store{" "}
            <a href={APP.url} className={link}>
              {APP.sterne} von 5 Sternen
            </a>{" "}
            ({APP.bewertungen} Bewertungen, Stand {APP.stand}). In den Bewertungen geht es meist um Probleme beim
            Bezahlen am Automaten, das letzte Update kam im {APP.letztesUpdate}. Diese Karte läuft im Browser, ohne
            Installation und ohne Konto.
          </Grund>
          <Grund titel="Wo Toiletten fehlen, war bisher nicht sichtbar">
            Eine öffentliche Auswertung, wo in Berlin Toiletten fehlen, habe ich nicht gefunden. Hier steht sie, mit
            Vorschlägen, wo eine neue Toilette die meisten Menschen erreichen würde.
          </Grund>
          <Grund titel="Ältere Menschen sind besonders betroffen">
            <span className="text-foreground block text-3xl font-semibold tracking-tight tabular-nums">
              {(Math.round(aelter.weit / 1000) * 1000).toLocaleString("de-DE")}
            </span>
            Berliner:innen ab 65 wohnen weiter als 500 m von der nächsten öffentlichen Toilette entfernt. Das ist fast
            die Hälfte dieser Altersgruppe ({pct(aelter.weit / aelter.alle)}, geschätzt).
          </Grund>
        </div>
      </section>

      <VersorgungAuswertung />

      <section aria-labelledby="quellen" className="mt-16">
        <h2 id="quellen" className={h2}>
          Woher die Daten kommen
        </h2>
        <p className={absatz}>
          Alle Daten sind offene Daten des Landes Berlin aus dem Portal{" "}
          <a href="https://daten.berlin.de" className={link}>
            daten.berlin.de
          </a>
          . Alle dürfen sie nutzen, ich bereite sie nur auf.
        </p>
        <ul className="mt-6 space-y-5">
          <Quelle
            titel="Öffentliche Toiletten"
            href={DATASET_URL}
            wozu="Alle Standorte auf der Karte, mit Öffnungszeiten, Preis und Ausstattung."
            herausgeber="Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt"
            lizenz="dl-de-zero-2.0"
          />
          <Quelle
            titel="Einwohnerinnen und Einwohner in LOR-Planungsräumen"
            href={quellen.einwohner.datensatz}
            wozu="Wie viele Menschen in jedem der 542 Planungsräume wohnen."
            herausgeber="Amt für Statistik Berlin-Brandenburg"
            lizenz="CC BY"
          />
          <Quelle
            titel="Einwohnerdichte (Umweltatlas)"
            href={quellen.bloecke.datensatz}
            wozu="Wo innerhalb eines Planungsraums die Menschen wohnen, Block für Block."
            herausgeber="Amt für Statistik Berlin-Brandenburg"
            lizenz="CC BY 3.0 DE"
          />
          <Quelle
            titel="Lebensweltlich orientierte Räume (LOR)"
            href={quellen.planungsraeume.datensatz}
            wozu="Die Grenzen der Planungsräume für die Karte der Versorgungslücken."
            herausgeber="Amt für Statistik Berlin-Brandenburg"
            lizenz="CC BY 3.0 DE"
          />
        </ul>

        <h3 className="mt-8 text-base font-semibold">Karte und Suche</h3>
        <ul className={`${liste} mt-3`}>
          <li>
            Kartenarten „Schlicht“ und „Stadtplan“:{" "}
            <a href="https://www.openstreetmap.org/copyright" className={link}>
              OpenStreetMap
            </a>
            , © OpenStreetMap-Mitwirkende.
          </li>
          <li>
            Kartenart „Luftbild“: Digitale Orthophotos Berlin-Brandenburg, © GeoBasis-DE/LGB, © Geoportal Berlin, Lizenz
            dl-de/by-2-0.
          </li>
          <li>
            Adresssuche:{" "}
            <a href="https://nominatim.org" className={link}>
              Nominatim
            </a>{" "}
            auf Basis von OpenStreetMap. Fußwege: Routenplaner auf openstreetmap.org.
          </li>
        </ul>

        <details className="group bg-muted/50 mt-8 rounded-lg px-5 py-4">
          <summary className={`${aufklapper} font-medium`}>
            <CaretRightIcon aria-hidden className="size-4 transition-transform group-open:rotate-90" />
            Technische Details
          </summary>
          <ul className={`${liste} mt-3`}>
            <li>
              Die Toiletten kommen täglich direkt vom Geodienst (WFS){" "}
              <code className="text-[0.85em] break-all">{WFS_BASE}</code>. Ist er nicht erreichbar, nimmt die App den
              zuletzt im Code-Repository gespeicherten Stand.
            </li>
            <li>
              Die Versorgungsanalyse wird vorab gerechnet und liegt als Datei bei. Einwohnerdichte und
              Planungsraum-Grenzen kommen ebenfalls über die Geodienste des Landes (gdi.berlin.de).
            </li>
            <li>
              Luftbilder: WMS{" "}
              <code className="text-[0.85em] break-all">https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms</code>,
              Ebene DOP20c.
            </li>
          </ul>
        </details>
      </section>

      <section aria-labelledby="qualitaet" className="mt-16">
        <h2 id="qualitaet" className={h2}>
          Wie verlässlich die Daten sind
        </h2>
        <p className={absatz}>
          Die meisten Angaben sind vorhanden, am schwierigsten sind die Öffnungszeiten. Bei {pct(auswertbar / q.anzahl)}{" "}
          der Toiletten kann die Karte sicher sagen, ob sie gerade geöffnet sind.
        </p>

        <h3 className="mt-8 text-base font-semibold">Öffnungszeiten</h3>
        <p className={klein}>
          Im Datensatz stehen die Zeiten als freier Text, in {q.oeffnungszeiten.schreibweisen} verschiedenen
          Schreibweisen. Ich übersetze sie in ein einheitliches Format (
          <a href="https://wiki.openstreetmap.org/wiki/Key:opening_hours" className={link}>
            opening_hours
          </a>{" "}
          von OpenStreetMap). Was nicht eindeutig ist, rate ich nicht.
        </p>
        <div role="region" aria-label="Tabelle: Öffnungszeiten im Datensatz und auf der Karte" tabIndex={0} className="focus-visible:ring-ring/50 mt-4 overflow-x-auto rounded-sm outline-none focus-visible:ring-3">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs">
                <th className="py-2 pr-3 text-right font-medium">Anzahl</th>
                <th className="py-2 pr-3 font-medium">Angabe im Datensatz</th>
                <th className="py-2 font-medium">Auf der Karte</th>
              </tr>
            </thead>
            <tbody>
              {q.oeffnungszeiten.status.map(([s, c]) => (
                <tr key={s} className="border-b last:border-0">
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums">{c}</td>
                  <td className="py-2 pr-3 leading-snug">{STATUS_TEXT[s]?.text ?? s}</td>
                  <td className="text-muted-foreground py-2 leading-snug">{STATUS_TEXT[s]?.karte}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {q.oeffnungszeiten.bedingtOhneUhrzeit.length > 0 && (
          <details className="group mt-4">
            <summary className={`${aufklapper} text-muted-foreground hover:text-foreground`}>
              <CaretRightIcon aria-hidden className="size-4 transition-transform group-open:rotate-90" />
              Beispiele für Angaben ohne Uhrzeit
            </summary>
            <ul className="mt-3 grid gap-x-6 gap-y-2 pl-6 text-sm sm:grid-cols-2">
              {q.oeffnungszeiten.bedingtOhneUhrzeit.map(([t, c]) => (
                <li key={t} className="flex gap-2">
                  <span className="text-muted-foreground w-6 shrink-0 text-right tabular-nums">{c}×</span>
                  <span className="leading-snug">{t}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <h3 className="mt-10 text-base font-semibold">Welche Angaben ausgefüllt sind</h3>
        <p className={klein}>
          Anteil der Toiletten, bei denen die Angabe im Datensatz steht, die größten Lücken zuerst. Fehlt etwa
          „Barrierefrei“, heißt das nicht, dass die Toilette es nicht ist. Es hat nur niemand eingetragen.
        </p>
        <ul className="mt-5 grid gap-x-10 gap-y-2.5 sm:grid-cols-2">
          {felderSortiert.map((f) => (
            <li key={f.feld} className="grid grid-cols-[1fr_4.5rem_2.75rem] items-center gap-3 text-sm">
              <span>{FELD_TEXT[f.feld] ?? f.feld}</span>
              <span aria-hidden className="block h-1.5">
                <span
                  className={`block h-full rounded-full ${f.anteil < 0.8 ? "bg-destructive" : "bg-muted-foreground/40"}`}
                  style={{ width: `${f.anteil * 100}%` }}
                />
              </span>
              <span
                className={`text-right tabular-nums ${f.anteil < 0.8 ? "text-destructive font-medium" : "text-muted-foreground"}`}
              >
                {pct(f.anteil)}
              </span>
            </li>
          ))}
        </ul>

        <h3 className="mt-10 text-base font-semibold">Arten von Toiletten</h3>
        <p className={klein}>
          Bezeichnungen wie im Datensatz. Pissoirs lassen sich auf der Karte ausblenden. Bei den Versorgungslücken
          zählen Pissoirs und Veranstaltungstoiletten nicht mit.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {q.kategorien.map(([k, c]) => (
            <li key={k} className="bg-secondary rounded-md px-2.5 py-1 text-sm">
              {k} <span className="text-muted-foreground tabular-nums">{c}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rueckmeldung" className="mt-16">
        <h2 id="rueckmeldung" className={h2}>
          Was am Datensatz besser werden könnte
        </h2>
        <p className={absatz}>Beim Aufbereiten ist mir einiges aufgefallen, das die Nutzung erschwert:</p>
        <ul className={`${liste} mt-4 space-y-2.5`}>
          {q.auffaelligkeiten.map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>
            Die Zahlungsart fehlt bei {pct(ohneZahlungsart)} der Toiletten. Unterwegs ist gerade das wichtig: Geht
            Karte, oder braucht man Münzen?
          </li>
        </ul>
      </section>

      <section aria-labelledby="datenschutz" className="mt-16">
        <h2 id="datenschutz" className={h2}>
          Datenschutz
        </h2>
        <ul className={`${liste} mt-3`}>
          <li>Ihr Standort bleibt in Ihrem Browser und wird nicht übertragen.</li>
          <li>Suchbegriffe gehen erst beim Absenden an den Suchdienst Nominatim der OpenStreetMap Foundation.</li>
          <li>Die Kartenbilder kommen von OpenStreetMap und vom Geoportal Berlin-Brandenburg.</li>
          <li>
            Kartenart und Farbschema speichert nur Ihr Browser. Es gibt keine Cookies und keine Nutzungsstatistik.
          </li>
        </ul>
      </section>
    </main>
  );
}

function Kennzahl({ wert, text }: { wert: number | string; text: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-muted-foreground mt-1 text-sm leading-snug">{text}</dt>
      <dd className="text-3xl font-semibold tracking-tight tabular-nums">{wert}</dd>
    </div>
  );
}

function Quelle({
  titel,
  href,
  wozu,
  herausgeber,
  lizenz,
}: {
  titel: string;
  href: string;
  wozu: string;
  herausgeber: string;
  lizenz: string;
}) {
  return (
    <li className="border-l-2 pl-4">
      <a href={href} className={`font-medium ${link}`}>
        {titel}
      </a>
      <p className="mt-1 text-sm leading-relaxed">{wozu}</p>
      <p className="text-muted-foreground mt-0.5 text-xs">
        {herausgeber}, Lizenz {lizenz}
      </p>
    </li>
  );
}

function Grund({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <div className="border-t pt-4">
      <h3 className="text-base font-semibold">{titel}</h3>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{children}</p>
    </div>
  );
}
