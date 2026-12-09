/**
 * Rechnet die Versorgungsanalyse und schreibt das Ergebnis nach data/derived/.
 * Eingaben (alle in data/raw/): Toiletten-Snapshot, Einwohner je Planungsraum, Grenzen der Planungsräume,
 * bewohnte Blöcke mit Einwohnerzahl (Umweltatlas).
 * Methode und Grenzen: siehe src/lib/analyse/versorgung.ts
 *
 * Aufruf: npm run versorgung
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { parseEinwohnerCsv, EINWOHNER_DATENSATZ, EINWOHNER_LIZENZ } from "../src/lib/analyse/einwohner";
import {
  analysiere,
  fasseZusammen,
  KATEGORIEN,
  orteJeKategorie,
  projiziere,
  RASTER_M,
  schlageStandorteVor,
  SCHWELLE_M,
  verteileEinwohner,
  WOHN_RASTER_M,
  zurueck,
  type Kategorie,
  type Planungsraum,
  type Polygon,
  type Vorschlag,
  type Wohnblock,
} from "../src/lib/analyse/versorgung";
import { bereinige } from "../src/lib/data/aufbereitung";
import type { WfsFeatureCollection } from "../src/lib/data/wfs";

const roh = path.join(process.cwd(), "data", "raw");
const ziel = path.join(process.cwd(), "data", "derived");
const lese = async (datei: string) => readFile(path.join(roh, datei), "utf8");

interface GeoFeature {
  properties: Record<string, unknown>;
  geometry: { type: "Polygon"; coordinates: Polygon } | { type: "MultiPolygon"; coordinates: Polygon[] };
}

// --- Eingaben ---------------------------------------------------------------------------------

const toilettenRoh = JSON.parse(await lese("toiletten_wfs.geojson")) as WfsFeatureCollection;
const toilettenMeta = JSON.parse(await lese("toiletten_wfs.meta.json"));
const overrides = JSON.parse(
  await readFile(path.join(process.cwd(), "data", "manual", "oeffnungszeiten_overrides.json"), "utf8"),
);
const toiletten = bereinige(toilettenRoh, overrides);

const einwohner = parseEinwohnerCsv(await lese("einwohner_lor_2025-12.csv"));

const grenzen = JSON.parse(await lese("lor_planungsraeume_2021.geojson")) as { features: GeoFeature[] };
const grenzenMeta = JSON.parse(await lese("lor_planungsraeume_2021.meta.json"));

// Feldnamen des WFS erkennen statt sie fest zu verdrahten
const felder = Object.keys(grenzen.features[0].properties);
const feld = (muster: RegExp, beschreibung: string) => {
  const f = felder.find((k) => muster.test(k));
  if (!f) throw new Error(`Feld für ${beschreibung} nicht gefunden in: ${felder.join(", ")}`);
  return f;
};
const idFeld = feld(/^plr_id$|plr.*id|^schluessel$/i, "Planungsraum-ID");
const nameFeld = feld(/^plr_name$|plr.*name|^name$/i, "Planungsraum-Name");
const bezirkFeld = felder.find((k) => /bez.*name|^bezirk|^bez$/i.test(k));

const raeume: Planungsraum[] = grenzen.features.map((f) => ({
  id: String(f.properties[idFeld]).padStart(8, "0"),
  name: String(f.properties[nameFeld]),
  // "01 - Mitte" → "Mitte"
  bezirk: bezirkFeld ? String(f.properties[bezirkFeld]).replace(/^\d+\s*-\s*/, "") : "",
  flaechen: f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates,
}));

const bloeckeRoh = JSON.parse(await lese("einwohnerdichte_2024_bewohnt.geojson")) as { features: GeoFeature[] };
const bloeckeMeta = JSON.parse(await lese("einwohnerdichte_2024_bewohnt.meta.json"));
const bloecke: Wohnblock[] = bloeckeRoh.features.map((f) => ({
  ew: Number(f.properties.ew),
  flaechen: f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates,
}));

const ohneEinwohnerdaten = raeume.filter((r) => !einwohner.has(r.id)).map((r) => r.id);
if (ohneEinwohnerdaten.length) console.warn(`Ohne Einwohnerdaten: ${ohneEinwohnerdaten.join(", ")}`);

// --- Rechnung -------------------------------------------------------------------------------

console.time("Verteilung");
const verteilung = verteileEinwohner(raeume, einwohner, bloecke);
console.timeEnd("Verteilung");
const ersatz = [...verteilung].filter(([id, v]) => v.verteilung === "flaeche" && (einwohner.get(id)?.gesamt ?? 0) > 0);
if (ersatz.length) console.warn(`Ohne bewohnte Blöcke, gleichmäßig verteilt: ${ersatz.map(([id]) => id).join(", ")}`);

console.time("Analyse");
const ergebnisse = analysiere(raeume, einwohner, toiletten, { verteilung });
console.timeEnd("Analyse");

console.time("Vorschläge");
const allePunkte = [...verteilung.values()].flatMap((v) => v.punkte);
const orte = orteJeKategorie(toiletten);
const vorschlaege = Object.fromEntries(
  KATEGORIEN.map((k) => [k.wert, schlageStandorteVor(allePunkte, orte[k.wert], { anzahl: 15 })]),
) as Record<Kategorie, Vorschlag[]>;
console.timeEnd("Vorschläge");
for (const v of vorschlaege.alle.slice(0, 5)) {
  const r = raeume.find((x) => x.id === v.raumId);
  console.log(`  ${v.rang}. ${r?.name} (${r?.bezirk}): +${v.gewinn}`);
}
const zusammenfassung = fasseZusammen(ergebnisse);
console.log(
  Object.entries(zusammenfassung.weit)
    .map(([k, v]) => `${k}: ${v.einwohner.toLocaleString("de-DE")} Einwohner (${(v.anteil * 100).toFixed(1)} %)`)
    .join("\n"),
);

// --- Ausgabe: Kennzahlen und vereinfachte Flächen für die Karte -----------------------------------

/** Douglas-Peucker in projizierten Metern, damit die Karte schnell lädt (Toleranz 8 m) */
function vereinfache(ring: [number, number][], toleranzM = 8): [number, number][] {
  if (ring.length <= 4) return ring;
  const p = ring.map(([lon, lat]) => projiziere(lon, lat));
  const behalten = new Uint8Array(p.length);
  behalten[0] = behalten[p.length - 1] = 1;
  // Geschlossener Ring: Anfang = Ende, deshalb zuerst am weitesten entfernten Punkt teilen
  let fern = 1;
  for (let i = 1; i < p.length - 1; i++)
    if (Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) > Math.hypot(p[fern][0] - p[0][0], p[fern][1] - p[0][1]))
      fern = i;
  behalten[fern] = 1;
  const stapel: [number, number][] = [
    [0, fern],
    [fern, p.length - 1],
  ];
  while (stapel.length) {
    const [a, b] = stapel.pop()!;
    const [ax, ay] = p[a];
    const [bx, by] = p[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > toleranzM && idx > 0) {
      behalten[idx] = 1;
      stapel.push([a, idx], [idx, b]);
    }
  }
  const erg = p.filter((_, i) => behalten[i]).map(([x, y]) => zurueck(x, y).map((v) => Math.round(v * 1e5) / 1e5));
  return erg.length >= 4 ? (erg as [number, number][]) : ring;
}

const nachId = new Map(ergebnisse.map((e) => [e.id, e]));
const karte = {
  type: "FeatureCollection",
  features: raeume.map((r) => {
    const e = nachId.get(r.id)!;
    return {
      type: "Feature",
      id: Number(r.id),
      geometry: { type: "MultiPolygon", coordinates: r.flaechen.map((poly) => poly.map((ring) => vereinfache(ring))) },
      properties: {
        id: r.id,
        name: r.name,
        bezirk: r.bezirk,
        einwohner: e.einwohner,
        // unter 50 Einwohnern ist ein Anteil wenig aussagekräftig; die Karte zeigt solche Räume grau
        bewohnt: e.einwohner >= 50,
        ...Object.fromEntries(
          Object.entries(e.kategorien).flatMap(([k, v]) => [
            [`${k}_mittel`, v.mittelM],
            [`${k}_anteil`, Math.round(v.anteilWeit * 1000) / 1000],
            [`${k}_weit`, v.einwohnerWeit],
          ]),
        ),
      },
    };
  }),
};

const raumName = new Map(raeume.map((r) => [r.id, r]));
const vorschlaegeMitNamen = Object.fromEntries(
  Object.entries(vorschlaege).map(([k, l]) => [
    k,
    l.map((v) => ({ ...v, raum: raumName.get(v.raumId)?.name ?? "", bezirk: raumName.get(v.raumId)?.bezirk ?? "" })),
  ]),
);
const vorschlagKarte = {
  type: "FeatureCollection",
  features: Object.entries(vorschlaegeMitNamen).flatMap(([kategorie, l]) =>
    l.map((v) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [v.lon, v.lat] },
      properties: { kategorie, rang: v.rang, gewinn: v.gewinn, raum: v.raum, bezirk: v.bezirk },
    })),
  ),
};

const meta = {
  erstellt: new Date().toISOString(),
  methode: {
    rasterM: RASTER_M,
    wohnRasterM: WOHN_RASTER_M,
    schwelleM: SCHWELLE_M,
    entfernung: "Luftlinie",
    verteilung: "Einwohnerdichte je Block, je Planungsraum auf die amtliche Zahl hochgerechnet",
  },
  quellen: {
    toiletten: { datensatz: toilettenMeta.datensatz, lizenz: toilettenMeta.lizenz, abgerufen: toilettenMeta.abgerufen },
    einwohner: { datensatz: EINWOHNER_DATENSATZ, lizenz: EINWOHNER_LIZENZ, stand: [...einwohner.values()][0]?.stand },
    planungsraeume: { datensatz: grenzenMeta.datensatz, lizenz: grenzenMeta.lizenz, abgerufen: grenzenMeta.abgerufen },
    bloecke: {
      datensatz: bloeckeMeta.datensatz,
      lizenz: bloeckeMeta.lizenz,
      stand: bloeckeMeta.stand,
      abgerufen: bloeckeMeta.abgerufen,
    },
  },
  bloeckeErsatz: ersatz.map(([id]) => id),
};

await mkdir(ziel, { recursive: true });
await writeFile(
  path.join(ziel, "versorgung.json"),
  JSON.stringify({ meta, zusammenfassung, vorschlaege: vorschlaegeMitNamen, raeume: ergebnisse }, null, 1) + "\n",
);
// Kartenflächen lädt die App erst bei Bedarf, deshalb als statische Datei
const oeffentlich = path.join(process.cwd(), "public", "daten");
await mkdir(oeffentlich, { recursive: true });
await writeFile(path.join(oeffentlich, "versorgung.geojson"), JSON.stringify(karte));
await writeFile(path.join(oeffentlich, "vorschlaege.geojson"), JSON.stringify(vorschlagKarte));
console.log(
  "Geschrieben: data/derived/versorgung.json, public/daten/versorgung.geojson, public/daten/vorschlaege.geojson",
);
