import opening_hours from "opening_hours";

import type { Toilette } from "./data/aufbereitung";

export type Zustand = "offen" | "geschlossen" | "unklar";

// Berlin, damit Feiertagsregeln ("PH") die Berliner Feiertage kennen
const ORT = { lat: "52.52", lon: "13.40", address: { country_code: "de", state: "Berlin" } };

const cache = new Map<string, opening_hours | null>();

function parser(osm: string): opening_hours | null {
  if (!cache.has(osm)) {
    try {
      cache.set(osm, new opening_hours(osm, ORT));
    } catch {
      cache.set(osm, null);
    }
  }
  return cache.get(osm) ?? null;
}

/**
 * Ist die Toilette zum Zeitpunkt geöffnet?
 * "unklar", wenn keine auswertbaren Zeiten vorliegen. Bei bedingten Zeiten
 * (z. B. "während der Öffnungszeiten des Friedhofs") wird "offen" zu "unklar" abgeschwächt,
 * "geschlossen" bleibt dagegen verlässlich.
 */
export function zustand(t: Toilette, zeitpunkt: Date): Zustand {
  if (!t.oeffnungszeitenOsm) return "unklar";
  const oh = parser(t.oeffnungszeitenOsm);
  if (!oh) return "unklar";
  const offen = oh.getState(zeitpunkt);
  if (!offen) return "geschlossen";
  return t.oeffnungszeitenStatus === "bedingt" ? "unklar" : "offen";
}

export const ZUSTAND_TEXT: Record<Zustand, string> = {
  offen: "geöffnet",
  geschlossen: "geschlossen",
  unklar: "Öffnung unklar",
};
