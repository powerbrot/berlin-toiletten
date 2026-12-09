import type { LayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";

export type Kartenart = "schlicht" | "osm" | "luftbild";

export const KARTENARTEN: { wert: Kartenart; text: string; beschreibung: string }[] = [
  { wert: "schlicht", text: "Schlicht", beschreibung: "OpenStreetMap, farblich zurückgenommen" },
  { wert: "osm", text: "Stadtplan", beschreibung: "OpenStreetMap in Originalfarben" },
  { wert: "luftbild", text: "Luftbild", beschreibung: "Digitale Orthophotos 2024, Land Berlin" },
];

const OSM: SourceSpecification = {
  type: "raster",
  // Nutzungsrichtlinie: https://operations.osmfoundation.org/policies/tiles/ (Namensnennung Pflicht)
  tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
  tileSize: 256,
  maxzoom: 19,
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
};

/** Grenzen des Stadtgebiets Berlin (lon/lat) */
export const BERLIN: [number, number, number, number] = [13.08, 52.33, 13.77, 52.68];
/** So weit lässt sich die Karte verschieben: Berlin plus etwas Rand */
export const KARTENGRENZE: [number, number, number, number] = [12.9, 52.25, 13.95, 52.76];

/** WMS-Ebene direkt in Web Mercator abfragen (die WMTS gibt es nur in EPSG:25833) */
const wms = (
  dienst: string,
  ebene: string,
  bounds: [number, number, number, number],
  attribution: string,
): SourceSpecification => ({
  type: "raster",
  tiles: [
    `${dienst}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${ebene}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image%2Fjpeg`,
  ],
  tileSize: 256,
  bounds,
  minzoom: 9,
  maxzoom: 20,
  attribution,
});

// Luftbild: Digitale Orthophotos DOP20c Berlin-Brandenburg der LGB, ein Dienst für Stadt und Umland.
// Lizenz dl-de/by-2.0; weil Berliner Daten enthalten sind, gehört auch das Geoportal Berlin in die Namensnennung.
const LUFTBILD = wms(
  "https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms",
  "bebb_dop20c",
  KARTENGRENZE,
  'Luftbild: © <a href="https://geobasis-bb.de">GeoBasis-DE/LGB</a>, dl-de/by-2-0; © <a href="https://gdi.berlin.de">Geoportal Berlin</a>, dl-de/by-2-0',
);

type Paint = Extract<LayerSpecification, { type: "raster" }>["paint"];

// Dunkel: Helligkeit invertiert (min > max) und Farbton gedreht, damit Wasser blau bleibt.
const INVERTIERT: Paint = {
  "raster-brightness-min": 0.92,
  "raster-brightness-max": 0.08,
  "raster-hue-rotate": 180,
  "raster-saturation": -0.65,
  "raster-contrast": -0.1,
};
const GEDIMMT: Paint = { "raster-brightness-max": 0.7, "raster-saturation": -0.2 };

export function kartenstil(art: Kartenart, dunkel: boolean): StyleSpecification {
  const osm = (paint: Paint): LayerSpecification => ({ id: "osm", type: "raster", source: "osm", paint });

  switch (art) {
    case "schlicht":
      return {
        version: 8,
        sources: { osm: OSM },
        layers: [osm(dunkel ? INVERTIERT : { "raster-saturation": -0.75, "raster-contrast": -0.05 })],
      };
    case "osm":
      return { version: 8, sources: { osm: OSM }, layers: [osm(dunkel ? GEDIMMT : {})] };
    case "luftbild":
      return {
        version: 8,
        // Ohne OSM darunter: sonst erscheint beim Laden erst der Stadtplan und dann das Luftbild darüber
        sources: { luftbild: LUFTBILD },
        layers: [
          { id: "hintergrund", type: "background", paint: { "background-color": dunkel ? "#1b2130" : "#dfe3e6" } },
          { id: "luftbild", type: "raster", source: "luftbild", paint: { "raster-fade-duration": 150 } },
        ],
      };
  }
}
