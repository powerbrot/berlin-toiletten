/**
 * Adresssuche über Nominatim (OpenStreetMap).
 * Nutzungsrichtlinie: https://operations.osmfoundation.org/policies/nominatim/
 * - nur auf ausdrückliches Absenden, keine Vorschläge beim Tippen
 * - höchstens eine Anfrage pro Sekunde
 * - Ergebnisse auf Berlin begrenzt
 */

export interface Ort {
  name: string;
  detail: string;
  lon: number;
  lat: number;
}

const ENDPUNKT = "https://nominatim.openstreetmap.org/search";
const BERLIN_VIEWBOX = "13.08,52.68,13.77,52.33"; // links, oben, rechts, unten

let letzteAnfrage = 0;

export async function sucheOrt(text: string, signal?: AbortSignal): Promise<Ort[]> {
  const warten = 1100 - (Date.now() - letzteAnfrage);
  if (warten > 0) await new Promise((r) => setTimeout(r, warten));
  letzteAnfrage = Date.now();

  const url = `${ENDPUNKT}?${new URLSearchParams({
    q: text,
    format: "jsonv2",
    limit: "5",
    countrycodes: "de",
    viewbox: BERLIN_VIEWBOX,
    bounded: "1",
    "accept-language": "de",
  })}`;
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Suche fehlgeschlagen (HTTP ${res.status})`);
  const daten = (await res.json()) as { display_name: string; name?: string; lon: string; lat: string }[];

  return daten.map((d) => {
    const teile = d.display_name.split(", ");
    const name = d.name || teile[0];
    return {
      name,
      // "Berlin, Deutschland" und Postleitzahl am Ende weglassen, das ist bei Berlin klar
      detail: teile
        .filter((t, i) => (i > 0 || t !== name) && t !== "Berlin" && t !== "Deutschland" && !/^\d{5}$/.test(t))
        .slice(0, 3)
        .join(", "),
      lon: Number(d.lon),
      lat: Number(d.lat),
    };
  });
}
