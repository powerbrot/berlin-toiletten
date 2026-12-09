/**
 * Lädt die Grenzen der 542 LOR-Planungsräume (Stand 2021) aus dem WFS des Landes Berlin
 * und speichert sie in data/raw/ (wird selten geändert, deshalb als feste Kopie im Repo).
 *
 * Datensatz: https://daten.berlin.de/datensaetze/lebensweltlich-orientierte-raume-lor-01-01-2021-wfs-34c86848
 * Lizenz: CC BY 3.0 DE, „Amt für Statistik Berlin-Brandenburg / Lebensweltlich orientierte Räume (LOR) (01.01.2021)“
 *
 * Aufruf: npm run lor
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const WFS = "https://gdi.berlin.de/services/wfs/lor_2021";
const DATENSATZ = "https://daten.berlin.de/datensaetze/lebensweltlich-orientierte-raume-lor-01-01-2021-wfs-34c86848";
const LIZENZ =
  "CC BY 3.0 DE, Amt für Statistik Berlin-Brandenburg / Lebensweltlich orientierte Räume (LOR) (01.01.2021)";

async function holen(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} für ${url}`);
  return res;
}

// Ebenennamen aus den Capabilities lesen, statt ihn zu raten
const caps = await (await holen(`${WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities`)).text();
const ebenen = [...caps.matchAll(/<(?:wfs:)?Name>([^<]+)<\/(?:wfs:)?Name>/g)].map((m) => m[1]);
console.log("Ebenen im Dienst:", ebenen.join(", "));
const ebene = ebenen.find((e) => /plr|planungsr/i.test(e));
if (!ebene) throw new Error("Keine Planungsraum-Ebene im Dienst gefunden");

const abfrage = `${WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${encodeURIComponent(ebene)}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326`;
const daten = (await (await holen(abfrage)).json()) as { features: { properties: Record<string, unknown> }[] };
console.log(
  `${daten.features.length} Planungsräume, Felder: ${Object.keys(daten.features[0]?.properties ?? {}).join(", ")}`,
);
if (daten.features.length !== 542) console.warn("Achtung: erwartet waren 542 Planungsräume");

const dir = path.join(process.cwd(), "data", "raw");
await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, "lor_planungsraeume_2021.geojson"), JSON.stringify(daten));
await writeFile(
  path.join(dir, "lor_planungsraeume_2021.meta.json"),
  JSON.stringify(
    {
      quelle: WFS,
      ebene,
      abfrage,
      datensatz: DATENSATZ,
      lizenz: LIZENZ,
      abgerufen: new Date().toISOString(),
      anzahl: daten.features.length,
    },
    null,
    2,
  ) + "\n",
);
