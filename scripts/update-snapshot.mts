/**
 * Aktualisiert den eingecheckten Rohstand in data/raw/ (für Nachvollziehbarkeit und als Fallback).
 * Läuft lokal mit `npm run snapshot`.
 */

import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { DATASET_URL, LICENSE, WFS_BASE, WFS_URL, fetchWfs } from "../src/lib/data/wfs";

const dir = path.join(process.cwd(), "data", "raw");

const data = await fetchWfs(60_000);
await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, "toiletten_wfs.geojson"), JSON.stringify(data));
await writeFile(
  path.join(dir, "toiletten_wfs.meta.json"),
  JSON.stringify(
    {
      quelle: WFS_BASE,
      abfrage: WFS_URL,
      datensatz: DATASET_URL,
      lizenz: LICENSE,
      abgerufen: new Date().toISOString(),
      anzahl: data.features.length,
    },
    null,
    2,
  ) + "\n",
);
console.log(`${data.features.length} Standorte gespeichert in data/raw/`);
