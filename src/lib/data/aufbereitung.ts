/**
 * Bereinigt die Rohdaten des WFS für die App und wertet die Datenqualität aus.
 * Reine Funktionen ohne Netz- oder Dateizugriff.
 */

import { parseOeffnungszeiten, type OeffnungsStatus } from "./oeffnungszeiten";
import type { WfsFeatureCollection, WfsProperties } from "./wfs";

export type JaNein = "ja" | "nein" | "teilweise" | null;
/** Pissoirs und Veranstaltungstoiletten zählen in der Versorgungsanalyse nicht als vollwertige Toilette. */
export type ToilettenTyp = "toilette" | "pissoir" | "veranstaltung";

export interface Toilette {
  id: number;
  lon: number;
  lat: number;
  standort: string | null;
  bezirk: string | null;
  kategorie: string | null;
  typ: ToilettenTyp;
  betreiber: string | null;
  modelltyp: string | null;
  entgeltEur: number | null;
  kostenlos: boolean | null;
  zahlungsart: string | null;
  barrierefrei: JaNein;
  barrierearm: JaNein;
  wickeltisch: JaNein;
  kabinen: string | null;
  oeffnungszeitenText: string | null;
  oeffnungszeitenOsm: string | null;
  oeffnungszeitenStatus: OeffnungsStatus;
  oeffnungszeitenHinweise: string[];
}

// grober Rahmen um Berlin zur Plausibilitätsprüfung der Koordinaten
const BERLIN_BBOX = [13.08, 52.33, 13.77, 52.68] as const;

const KEINE_VOLLE_TOILETTE: Record<string, ToilettenTyp> = {
  Pissoir: "pissoir",
  Veranstaltungstoilette: "veranstaltung",
};

const cleanStr = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
};

const janein = (v: unknown): JaNein => {
  const s = cleanStr(v)?.toLowerCase();
  if (s === "ja") return "ja";
  if (s === "nein") return "nein";
  if (s === "zum teil") return "teilweise";
  return null;
};

const kategorie = (v: unknown): string | null => {
  const s = cleanStr(v);
  return s?.toLowerCase() === "im straßenland" ? "im Straßenland" : s; // Daten enthalten beide Schreibweisen
};

export function bereinige(raw: WfsFeatureCollection, overrides: Record<string, string> = {}): Toilette[] {
  return raw.features.map(({ geometry, properties: p }) => {
    const [lon, lat] = geometry.coordinates;
    const kat = kategorie(p.kategorie);
    const entgelt = p.nutzungsentgelt == null ? null : Number(p.nutzungsentgelt);
    const oz = parseOeffnungszeiten(p.oeffnungszeiten, overrides);
    return {
      id: p.fid,
      lon: Math.round(lon * 1e6) / 1e6,
      lat: Math.round(lat * 1e6) / 1e6,
      standort: cleanStr(p.standort),
      bezirk: cleanStr(p.bezirk),
      kategorie: kat,
      typ: (kat && KEINE_VOLLE_TOILETTE[kat]) || "toilette",
      betreiber: cleanStr(p.betreiber),
      modelltyp: cleanStr(p.modelltyp),
      entgeltEur: entgelt,
      kostenlos: entgelt == null ? null : entgelt === 0,
      zahlungsart: cleanStr(p.zahlungsart),
      barrierefrei: janein(p.barrierefrei),
      barrierearm: janein(p.barrierearm),
      wickeltisch: janein(p.wickeltisch),
      kabinen: cleanStr(p.kabinen),
      oeffnungszeitenText: cleanStr(p.oeffnungszeiten),
      oeffnungszeitenOsm: oz.osm,
      oeffnungszeitenStatus: oz.status,
      oeffnungszeitenHinweise: oz.hinweise,
    };
  });
}

// --- Datenqualität -------------------------------------------------------------------

const FELDER: (keyof WfsProperties)[] = [
  "bezirk",
  "kategorie",
  "betreiber",
  "modelltyp",
  "oeffnungszeiten",
  "nutzungsentgelt",
  "zahlungsart",
  "barrierefrei",
  "barrierearm",
  "wickeltisch",
  "kabinen",
  "raucherlokal",
];

const zaehle = <T>(xs: T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

export interface Datenqualitaet {
  anzahl: number;
  felder: { feld: string; befuellt: number; anteil: number; verschiedeneWerte: number }[];
  kategorien: [string, number][];
  oeffnungszeiten: {
    schreibweisen: number;
    status: [OeffnungsStatus, number][];
    bedingtOhneUhrzeit: [string, number][];
    nichtAuswertbar: string[];
  };
  auffaelligkeiten: string[];
}

export function datenqualitaet(raw: WfsFeatureCollection, toiletten: Toilette[]): Datenqualitaet {
  const rp = raw.features.map((f) => f.properties);
  const n = rp.length;
  const auffaelligkeiten: string[] = [];

  const schreibweisen = [...new Set(rp.map((p) => cleanStr(p.kategorie)))].filter((k) => k && k !== kategorie(k));
  if (schreibweisen.length) {
    auffaelligkeiten.push(
      `Dieselbe Kategorie ist unterschiedlich geschrieben: ${schreibweisen.map((k) => `„${k}“ neben „${kategorie(k)}“`).join(", ")}.`,
    );
  }

  const ausserhalb = toiletten.filter(
    (t) => t.lon < BERLIN_BBOX[0] || t.lon > BERLIN_BBOX[2] || t.lat < BERLIN_BBOX[1] || t.lat > BERLIN_BBOX[3],
  );
  if (ausserhalb.length) {
    auffaelligkeiten.push(
      `${ausserhalb.length === 1 ? "Ein Standort liegt" : `${ausserhalb.length} Standorte liegen`} laut Koordinaten außerhalb Berlins (Nummer ${ausserhalb.map((t) => t.id).join(", ")}).`,
    );
  }

  const doppelt = zaehle(toiletten.map((t) => t.standort)).filter(([, c]) => c > 1);
  if (doppelt.length) {
    auffaelligkeiten.push(
      `Mehrere Standorte heißen gleich und sind daher schwer auseinanderzuhalten: ${doppelt.map(([s]) => `„${s}“`).join(", ")}.`,
    );
  }

  const symbole = zaehle(rp.map((p) => p.symbol)).map(([s, c]) => `${s} (${c})`);
  auffaelligkeiten.push(`Das Feld „symbol“ enthält Werte, die nirgends erklärt sind: ${symbole.join(", ")}.`);
  auffaelligkeiten.push(
    `Öffnungszeiten stehen nur als freier Text im Datensatz, in ${new Set(rp.map((p) => p.oeffnungszeiten)).size} verschiedenen Schreibweisen. Ein festes Format wie opening_hours von OpenStreetMap würde die Auswertung sehr erleichtern.`,
  );
  auffaelligkeiten.push("Auf der Seite des Datensatzes fehlt ein direkter Download, etwa als GeoJSON oder CSV.");

  return {
    anzahl: n,
    felder: FELDER.map((feld) => {
      const vals = rp.map((p) => p[feld]);
      const befuellt = vals.filter((v) => cleanStr(v) != null).length;
      return { feld, befuellt, anteil: befuellt / n, verschiedeneWerte: new Set(vals.map(String)).size };
    }),
    kategorien: zaehle(toiletten.map((t) => t.kategorie ?? "ohne Angabe")),
    oeffnungszeiten: {
      schreibweisen: new Set(rp.map((p) => p.oeffnungszeiten)).size,
      status: zaehle(toiletten.map((t) => t.oeffnungszeitenStatus)),
      bedingtOhneUhrzeit: zaehle(
        toiletten
          .filter((t) => t.oeffnungszeitenStatus === "bedingt" && !t.oeffnungszeitenOsm)
          .map((t) =>
            (t.oeffnungszeitenText ?? "")
              .split("\n")
              .map((z) => z.trim())
              .filter(Boolean)
              .join(" / "),
          ),
      ),
      nichtAuswertbar: [
        ...new Set(
          toiletten
            .filter((t) => t.oeffnungszeitenStatus === "nicht_auswertbar")
            .map((t) => t.oeffnungszeitenText ?? ""),
        ),
      ],
    },
    auffaelligkeiten,
  };
}
