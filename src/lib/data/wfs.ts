/**
 * Zugriff auf den WFS "Öffentliche Toiletten" des Landes Berlin.
 *
 * Herausgeber: Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin
 * Datensatz:   https://daten.berlin.de/datensaetze/offentliche-toiletten-wfs-ad2c0c24
 * Lizenz:      Datenlizenz Deutschland – Zero – Version 2.0 (dl-de-zero-2.0)
 */

export const WFS_BASE = "https://gdi.berlin.de/services/wfs/toiletten";
export const DATASET_URL = "https://daten.berlin.de/datensaetze/offentliche-toiletten-wfs-ad2c0c24";
export const LICENSE = "dl-de-zero-2.0";

export const WFS_URL =
  `${WFS_BASE}?` +
  new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "2.0.0",
    REQUEST: "GetFeature",
    TYPENAMES: "toiletten:toiletten",
    OUTPUTFORMAT: "application/json",
    SRSNAME: "EPSG:4326",
  }).toString();

/** Eigenschaften eines Standorts, wie der WFS sie liefert. */
export interface WfsProperties {
  fid: number;
  bezirk: string | null;
  standort: string | null;
  kategorie: string | null;
  betreiber: string | null;
  modelltyp: string | null;
  symbol: string | null;
  oeffnungszeiten: string | null;
  nutzungsentgelt: number | null;
  zahlungsart: string | null;
  barrierefrei: string | null;
  barrierearm: string | null;
  wickeltisch: string | null;
  kabinen: string | null;
  raucherlokal: string | null;
}

export interface WfsFeatureCollection {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: WfsProperties;
  }[];
}

export async function fetchWfs(timeoutMs = 20_000): Promise<WfsFeatureCollection> {
  const res = await fetch(WFS_URL, {
    headers: { "User-Agent": "berlin-toiletten-open-data/0.1" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`WFS antwortet mit HTTP ${res.status}`);
  const data = (await res.json()) as WfsFeatureCollection;
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features) || !data.features.length) {
    throw new Error("WFS lieferte keine gültige FeatureCollection");
  }
  return data;
}
