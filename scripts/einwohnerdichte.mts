/**
 * Lädt die Einwohnerdichte je Block (Umweltatlas, Stand 31.12.2024) aus dem WFS des Landes Berlin
 * und speichert nur die bewohnten Blöcke verkleinert in data/raw/. Die Versorgungsanalyse nutzt sie,
 * um zu wissen, wo innerhalb eines Planungsraums tatsächlich Menschen wohnen (statt Wald, Gewerbe, Wasser).
 *
 * Datensatz: https://daten.berlin.de/datensaetze/einwohnerdichte-2024-umweltatlas-wfs-c085adc5
 * Lizenz: CC BY 3.0 DE, „Amt für Statistik Berlin-Brandenburg“
 *
 * Aufruf: npm run einwohnerdichte
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const WFS = "https://gdi.berlin.de/services/wfs/ua_einwohnerdichte_2024";
const DATENSATZ = "https://daten.berlin.de/datensaetze/einwohnerdichte-2024-umweltatlas-wfs-c085adc5";
const LIZENZ = "CC BY 3.0 DE, Amt für Statistik Berlin-Brandenburg / Einwohnerdichte 2024 (Umweltatlas)";

type Ring = [number, number][];
interface Feature {
  properties: Record<string, unknown>;
  geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] } | null;
}

async function holen(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} für ${url}`);
  return res;
}

const caps = await (await holen(`${WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities`)).text();
const ebenen = [...caps.matchAll(/<(?:wfs:)?Name>([^<]+)<\/(?:wfs:)?Name>/g)].map((m) => m[1]);
// Hauptebene, nicht die Entwicklungsebene „…_entw“
const ebene = ebenen.find((e) => /einwohnerdichte/i.test(e) && !/entw/i.test(e));
if (!ebene) throw new Error(`Keine Einwohnerdichte-Ebene gefunden in: ${ebenen.join(", ")}`);

const abfrage = `${WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${encodeURIComponent(ebene)}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326`;
console.log("Lade", ebene, "…");
const daten = (await (await holen(abfrage)).json()) as { features: Feature[] };
const felder = Object.keys(daten.features[0]?.properties ?? {});
const ewFeld = felder.find((f) => /^ew\d{4}$/.test(f));
if (!ewFeld) throw new Error(`Kein Einwohnerfeld (ewJJJJ) in: ${felder.join(", ")}`);
const zahl = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// 5 Nachkommastellen ≈ 1 m, reicht für Blockgrenzen
const runde = (ring: Ring): Ring => ring.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);

const bewohnt = daten.features
  .filter((f) => f.geometry && zahl(f.properties[ewFeld]) > 0)
  .map((f) => {
    const p = f.properties;
    const g = f.geometry!;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    return {
      type: "Feature",
      properties: {
        schluessel: String(p.schluessel),
        ew: zahl(p[ewFeld]),
        ab65: zahl(p.alter_65_u70) + zahl(p.alter_70_u75) + zahl(p.alter75_u80) + zahl(p.alter_80plus),
        unter6: zahl(p.alter_u6),
      },
      geometry: { type: "MultiPolygon", coordinates: polys.map((poly) => poly.map(runde)) },
    };
  });

const summe = bewohnt.reduce((s, f) => s + f.properties.ew, 0);
console.log(
  `${daten.features.length} Blöcke, davon ${bewohnt.length} bewohnt, ${summe.toLocaleString("de-DE")} Einwohner`,
);

const dir = path.join(process.cwd(), "data", "raw");
await mkdir(dir, { recursive: true });
await writeFile(
  path.join(dir, "einwohnerdichte_2024_bewohnt.geojson"),
  JSON.stringify({ type: "FeatureCollection", features: bewohnt }),
);
await writeFile(
  path.join(dir, "einwohnerdichte_2024_bewohnt.meta.json"),
  JSON.stringify(
    {
      quelle: WFS,
      ebene,
      abfrage,
      datensatz: DATENSATZ,
      lizenz: LIZENZ,
      stand: ewFeld.slice(2),
      abgerufen: new Date().toISOString(),
      bloeckeGesamt: daten.features.length,
      bloeckeBewohnt: bewohnt.length,
      einwohner: summe,
    },
    null,
    2,
  ) + "\n",
);
