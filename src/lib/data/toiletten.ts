import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";

import overridesJson from "../../../data/manual/oeffnungszeiten_overrides.json";
import { bereinige, datenqualitaet, type Datenqualitaet, type Toilette } from "./aufbereitung";
import { fetchWfs, type WfsFeatureCollection } from "./wfs";

const SNAPSHOT = path.join(process.cwd(), "data", "raw", "toiletten_wfs.geojson");
const SNAPSHOT_META = path.join(process.cwd(), "data", "raw", "toiletten_wfs.meta.json");

const overrides: Record<string, string> = Object.fromEntries(
  Object.entries(overridesJson as Record<string, string>).filter(([k]) => !k.startsWith("_")),
);

export interface Datenstand {
  toiletten: Toilette[];
  qualitaet: Datenqualitaet;
  /** "live": frisch vom WFS; "snapshot": eingecheckter Rohstand, weil der WFS nicht erreichbar war */
  quelle: "live" | "snapshot";
  /** ISO-Zeitpunkt des Abrufs */
  stand: string;
}

/**
 * Lädt die Toiletten einmal täglich neu vom WFS (Cache Components, Profil "days").
 * Ist der WFS nicht erreichbar, wird der eingecheckte Rohstand aus data/raw verwendet.
 */
export async function getDatenstand(): Promise<Datenstand> {
  "use cache";
  cacheLife("days");

  let raw: WfsFeatureCollection;
  let quelle: Datenstand["quelle"];
  let stand: string;
  try {
    raw = await fetchWfs();
    quelle = "live";
    stand = new Date().toISOString();
  } catch (err) {
    console.warn("WFS nicht erreichbar, verwende Snapshot:", err);
    raw = JSON.parse(await readFile(SNAPSHOT, "utf-8"));
    const meta = JSON.parse(await readFile(SNAPSHOT_META, "utf-8").catch(() => "{}"));
    quelle = "snapshot";
    stand = meta.abgerufen ?? "unbekannt";
  }

  const toiletten = bereinige(raw, overrides);
  return { toiletten, qualitaet: datenqualitaet(raw, toiletten), quelle, stand };
}
