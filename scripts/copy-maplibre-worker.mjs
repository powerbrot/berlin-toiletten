/**
 * Kopiert den Web Worker von MapLibre nach public/maplibre/.
 *
 * MapLibre 6 sucht seinen Worker relativ zur eigenen Datei. Nach dem Bündeln durch
 * Next.js (Turbopack) liegt er dort nicht mehr ("Worker failed to load"). Deshalb
 * liefern wir ihn als statische Datei aus und übergeben die Adresse per `workerUrl`.
 * Läuft automatisch vor `npm run dev` und `npm run build`.
 */

import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
const dir = path.join(root, "public", "maplibre");

await mkdir(dir, { recursive: true });
await copyFile(src, path.join(dir, "maplibre-gl-worker.mjs"));

const { version } = JSON.parse(
  await readFile(path.join(root, "node_modules", "maplibre-gl", "package.json"), "utf-8"),
);
console.log(`MapLibre-Worker ${version} nach public/maplibre/ kopiert`);
