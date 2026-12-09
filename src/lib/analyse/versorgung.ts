/**
 * Versorgungsanalyse: Wie weit haben die Menschen in jedem Planungsraum zur nächsten passenden Toilette?
 *
 * Methode (bewusst einfach und nachvollziehbar):
 * - Wo Menschen wohnen, kommt aus der Einwohnerdichte je Block (Umweltatlas). In jeden bewohnten Block
 *   lege ich Punkte im Abstand von WOHN_RASTER_M Metern und verteile seine Einwohner gleichmäßig darauf.
 *   Wald, Parks, Gewässer und Gewerbe ohne Bewohner zählen damit nicht mit.
 * - Je Planungsraum werden diese Gewichte auf die aktuelle amtliche Einwohnerzahl hochgerechnet
 *   (Blockdaten und Planungsraum-Statistik haben verschiedene Stichtage).
 * - Für jeden Punkt wird die Luftlinie zur nächsten Toilette einer Kategorie bestimmt.
 * - Je Planungsraum: Einwohner weiter als SCHWELLE_M, ihr Anteil und die mittlere Entfernung (nach Einwohnern gewichtet).
 * - Standortvorschläge: Schritt für Schritt der Ort, an dem eine neue Toilette die meisten bisher
 *   unversorgten Menschen in SCHWELLE_M erreichen würde (gierige Maximalabdeckung).
 *
 * Grenzen: Luftlinie statt Fußweg (Fußwege sind in der Stadt etwa 20 bis 40 % länger), innerhalb eines
 * Blocks gleichmäßig verteilt, nur Bewohner (keine Pendler, Touristen, Parkbesucher), Öffnungszeiten nur als
 * „rund um die Uhr“ berücksichtigt.
 */

import type { Toilette } from "../data/aufbereitung";

export const RASTER_M = 100;
/** Punktabstand in bewohnten Blöcken; fein genug, dass auch kleine Blöcke mehrere Punkte bekommen */
export const WOHN_RASTER_M = 50;
/** 500 m Luftlinie ≈ 600 bis 700 m Fußweg ≈ 8 bis 10 Minuten zu Fuß */
export const SCHWELLE_M = 500;

export type Kategorie = "alle" | "barrierefrei" | "rundUmDieUhr" | "kostenlos";

export const KATEGORIEN: { wert: Kategorie; text: string; passt: (t: Toilette) => boolean }[] = [
  { wert: "alle", text: "Alle Toiletten", passt: () => true },
  { wert: "barrierefrei", text: "Barrierefrei", passt: (t) => t.barrierefrei === "ja" },
  {
    wert: "rundUmDieUhr",
    text: "Rund um die Uhr geöffnet",
    passt: (t) => t.oeffnungszeitenStatus === "rund_um_die_uhr",
  },
  { wert: "kostenlos", text: "Kostenlos", passt: (t) => t.kostenlos === true },
];

// --- Geometrie ---------------------------------------------------------------------------

/** Ring aus [lon, lat]-Paaren; erster Ring eines Polygons ist die Außengrenze, weitere sind Löcher */
export type Ring = [number, number][];
export type Polygon = Ring[];

export interface Planungsraum {
  id: string;
  name: string;
  bezirk: string;
  /** Mehrere Polygone, falls der Raum aus getrennten Teilen besteht */
  flaechen: Polygon[];
}

/** Lokale ebene Projektion um Berlin (Fehler unter 0,5 % im Stadtgebiet) */
const LAT0 = 52.52;
const M_PRO_GRAD_LAT = 111_320;
const M_PRO_GRAD_LON = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
export const projiziere = (lon: number, lat: number): [number, number] => [lon * M_PRO_GRAD_LON, lat * M_PRO_GRAD_LAT];
export const zurueck = (x: number, y: number): [number, number] => [x / M_PRO_GRAD_LON, y / M_PRO_GRAD_LAT];

function imRing(x: number, y: number, ring: [number, number][]): boolean {
  let drin = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) drin = !drin;
  }
  return drin;
}

/** Punkt in Fläche (Löcher berücksichtigt); Koordinaten projiziert */
export function imPolygon(x: number, y: number, polygon: [number, number][][]): boolean {
  if (!imRing(x, y, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) if (imRing(x, y, polygon[k])) return false;
  return true;
}

// --- Wo die Menschen wohnen ----------------------------------------------------------------

export interface KategorieErgebnis {
  /** mittlere Luftlinie zur nächsten passenden Toilette, Meter, nach Einwohnern gewichtet */
  mittelM: number;
  /** Anteil der Einwohner weiter als SCHWELLE_M entfernt, 0 bis 1 */
  anteilWeit: number;
  /** geschätzte Einwohner weiter als SCHWELLE_M entfernt */
  einwohnerWeit: number;
}

export interface RaumErgebnis {
  id: string;
  name: string;
  bezirk: string;
  einwohner: number;
  ab65: number;
  unter6: number;
  /** woher die Verteilung im Raum kommt: Blockdaten oder (ersatzweise) gleichmäßig über die Fläche */
  verteilung: "bloecke" | "flaeche";
  kategorien: Record<Kategorie, KategorieErgebnis>;
}

export interface EinwohnerJeRaum {
  gesamt: number;
  ab65: number;
  unter6: number;
}

/** Bewohnter Block mit seiner Einwohnerzahl; Koordinaten [lon, lat] */
export interface Wohnblock {
  ew: number;
  flaechen: Polygon[];
}

/** Punkt (projiziert, Meter), an dem w Menschen wohnen */
export interface Wohnpunkt {
  x: number;
  y: number;
  w: number;
  raumId: string;
}

type PolyXY = [number, number][][];
type Box = [number, number, number, number];

function projizierePolys(flaechen: Polygon[]): { polys: PolyXY[]; box: Box } {
  const polys = flaechen.map((poly) => poly.map((ring) => ring.map(([lon, lat]) => projiziere(lon, lat))));
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of polys)
    for (const [x, y] of poly[0]) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return { polys, box: [x0, y0, x1, y1] };
}

/** Punkte eines global ausgerichteten Rasters in der Fläche; ohne Treffer der Mittelpunkt der Außengrenze */
function punkteIn({ polys, box }: { polys: PolyXY[]; box: Box }, abstandM: number): [number, number][] {
  const punkte: [number, number][] = [];
  const [x0, y0, x1, y1] = box;
  // Raster global ausrichten, damit benachbarte Flächen sich nicht überschneiden
  for (let x = Math.ceil(x0 / abstandM) * abstandM; x <= x1; x += abstandM)
    for (let y = Math.ceil(y0 / abstandM) * abstandM; y <= y1; y += abstandM)
      if (polys.some((poly) => imPolygon(x, y, poly))) punkte.push([x, y]);
  if (punkte.length === 0) {
    const ring = polys[0][0];
    const sx = ring.reduce((s, [x]) => s + x, 0) / ring.length;
    const sy = ring.reduce((s, [, y]) => s + y, 0) / ring.length;
    punkte.push([sx, sy]);
  }
  return punkte;
}

/** Rasterpunkte je Planungsraum (projiziert). Räume ohne Punkt bekommen ihren Flächenmittelpunkt. */
export function rasterpunkte(raeume: Planungsraum[], abstandM = RASTER_M): Map<string, [number, number][]> {
  return new Map(raeume.map((r) => [r.id, punkteIn(projizierePolys(r.flaechen), abstandM)]));
}

/**
 * Verteilt die Einwohner jedes Planungsraums auf Punkte: nach den Blöcken, in denen Menschen wohnen,
 * hochgerechnet auf die amtliche Zahl des Raums. Räume ohne passende Blöcke (oder ohne Blockdaten)
 * bekommen ersatzweise ein gleichmäßiges Raster über ihre Fläche.
 */
export function verteileEinwohner(
  raeume: Planungsraum[],
  einwohner: Map<string, EinwohnerJeRaum>,
  bloecke: Wohnblock[] | undefined,
  { abstandM = RASTER_M, wohnAbstandM = WOHN_RASTER_M } = {},
): Map<string, { punkte: Wohnpunkt[]; verteilung: RaumErgebnis["verteilung"] }> {
  const projRaeume = raeume.map((r) => ({ id: r.id, ...projizierePolys(r.flaechen) }));

  // Grobes Gitter (2 km) über die Raum-Boxen, damit nicht jeder Block gegen 542 Räume geprüft wird
  const ZELLE = 2000;
  const index = new Map<string, number[]>();
  projRaeume.forEach((r, i) => {
    const [x0, y0, x1, y1] = r.box;
    for (let gx = Math.floor(x0 / ZELLE); gx <= Math.floor(x1 / ZELLE); gx++)
      for (let gy = Math.floor(y0 / ZELLE); gy <= Math.floor(y1 / ZELLE); gy++) {
        const k = `${gx},${gy}`;
        const l = index.get(k);
        if (l) l.push(i);
        else index.set(k, [i]);
      }
  });
  const raumVon = (x: number, y: number): string | undefined => {
    for (const i of index.get(`${Math.floor(x / ZELLE)},${Math.floor(y / ZELLE)}`) ?? []) {
      const r = projRaeume[i];
      if (x < r.box[0] || x > r.box[2] || y < r.box[1] || y > r.box[3]) continue;
      if (r.polys.some((poly) => imPolygon(x, y, poly))) return r.id;
    }
    return undefined;
  };

  const roh = new Map<string, Wohnpunkt[]>();
  for (const b of bloecke ?? []) {
    if (!(b.ew > 0)) continue;
    const punkte = punkteIn(projizierePolys(b.flaechen), wohnAbstandM);
    // Blöcke liegen innerhalb der Planungsräume; der erste Punkt entscheidet, zur Sicherheit alle prüfen
    const w = b.ew / punkte.length;
    for (const [x, y] of punkte) {
      const raumId = raumVon(x, y);
      if (!raumId) continue;
      const l = roh.get(raumId);
      const p = { x, y, w, raumId };
      if (l) l.push(p);
      else roh.set(raumId, [p]);
    }
  }

  const ergebnis = new Map<string, { punkte: Wohnpunkt[]; verteilung: RaumErgebnis["verteilung"] }>();
  for (const r of projRaeume) {
    const gesamt = einwohner.get(r.id)?.gesamt ?? 0;
    const ausBloecken = roh.get(r.id) ?? [];
    const summe = ausBloecken.reduce((s, p) => s + p.w, 0);
    if (summe > 0) {
      // auf die amtliche Zahl hochrechnen; ohne amtliche Zahl die Blockzahl behalten
      const faktor = gesamt > 0 ? gesamt / summe : 1;
      ergebnis.set(r.id, {
        punkte: ausBloecken.map((p) => ({ ...p, w: p.w * faktor })),
        verteilung: "bloecke",
      });
    } else {
      const punkte = punkteIn(r, abstandM);
      ergebnis.set(r.id, {
        punkte: punkte.map(([x, y]) => ({ x, y, w: gesamt / punkte.length, raumId: r.id })),
        verteilung: "flaeche",
      });
    }
  }
  return ergebnis;
}

// --- Analyse -------------------------------------------------------------------------------

/** Entfernung jedes Punkts zur nächsten Toilette (projiziert, Meter). Ohne Toilette: Infinity. */
export function naechsteEntfernungen(punkte: [number, number][], toiletten: [number, number][]): number[] {
  return punkte.map(([x, y]) => {
    let best = Infinity;
    for (const [tx, ty] of toiletten) {
      const dx = tx - x;
      const dy = ty - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  });
}

/** Volle Toiletten für die Analyse: ohne Pissoirs und Veranstaltungstoiletten */
export const zaehltFuerAnalyse = (t: Toilette) => t.typ === "toilette";

/** Projizierte Standorte der zählenden Toiletten je Kategorie */
export function orteJeKategorie(toiletten: Toilette[]): Record<Kategorie, [number, number][]> {
  const basis = toiletten.filter(zaehltFuerAnalyse);
  return Object.fromEntries(
    KATEGORIEN.map((k) => [k.wert, basis.filter(k.passt).map((t) => projiziere(t.lon, t.lat))]),
  ) as Record<Kategorie, [number, number][]>;
}

export function analysiere(
  raeume: Planungsraum[],
  einwohner: Map<string, EinwohnerJeRaum>,
  toiletten: Toilette[],
  {
    abstandM = RASTER_M,
    wohnAbstandM = WOHN_RASTER_M,
    schwelleM = SCHWELLE_M,
    bloecke,
    verteilung,
  }: {
    abstandM?: number;
    wohnAbstandM?: number;
    schwelleM?: number;
    bloecke?: Wohnblock[];
    /** bereits berechnete Verteilung (spart Rechenzeit, wenn sie auch für Vorschläge gebraucht wird) */
    verteilung?: ReturnType<typeof verteileEinwohner>;
  } = {},
): RaumErgebnis[] {
  const vert = verteilung ?? verteileEinwohner(raeume, einwohner, bloecke, { abstandM, wohnAbstandM });
  const orte = orteJeKategorie(toiletten);

  return raeume.map((raum) => {
    const { punkte, verteilung: art } = vert.get(raum.id) ?? { punkte: [], verteilung: "flaeche" as const };
    const ew = einwohner.get(raum.id) ?? { gesamt: 0, ab65: 0, unter6: 0 };
    const xy = punkte.map((p) => [p.x, p.y] as [number, number]);
    const summe = punkte.reduce((s, p) => s + p.w, 0);
    const kategorien = Object.fromEntries(
      KATEGORIEN.map((k) => {
        const d = naechsteEntfernungen(xy, orte[k.wert]);
        let weit = 0;
        let gewichtet = 0;
        d.forEach((v, i) => {
          if (v > schwelleM) weit += punkte[i].w;
          gewichtet += v * punkte[i].w;
        });
        // unbewohnter Raum: mittlere Entfernung über die Fläche, damit die Zahl nicht leer ist
        const mittelM = summe > 0 ? gewichtet / summe : d.reduce((s, v) => s + v, 0) / (d.length || 1);
        return [
          k.wert,
          {
            mittelM: Number.isFinite(mittelM) ? Math.round(mittelM) : Infinity,
            anteilWeit: summe > 0 ? weit / summe : 0,
            einwohnerWeit: Math.round(weit),
          },
        ];
      }),
    ) as Record<Kategorie, KategorieErgebnis>;
    return {
      id: raum.id,
      name: raum.name,
      bezirk: raum.bezirk,
      einwohner: ew.gesamt,
      ab65: ew.ab65,
      unter6: ew.unter6,
      verteilung: art,
      kategorien,
    };
  });
}

export interface Zusammenfassung {
  einwohner: number;
  /** je Kategorie: Einwohner weiter als die Schwelle entfernt und ihr Anteil an allen */
  weit: Record<Kategorie, { einwohner: number; anteil: number }>;
}

export function fasseZusammen(ergebnisse: RaumErgebnis[]): Zusammenfassung {
  const einwohner = ergebnisse.reduce((s, r) => s + r.einwohner, 0);
  const weit = Object.fromEntries(
    KATEGORIEN.map((k) => {
      const n = ergebnisse.reduce((s, r) => s + r.kategorien[k.wert].einwohnerWeit, 0);
      return [k.wert, { einwohner: n, anteil: einwohner ? n / einwohner : 0 }];
    }),
  ) as Zusammenfassung["weit"];
  return { einwohner, weit };
}

// --- Standortvorschläge ------------------------------------------------------------------------

export interface Vorschlag {
  /** Rang, ab 1 */
  rang: number;
  lon: number;
  lat: number;
  /** Menschen, die durch diese Toilette neu in SCHWELLE_M Entfernung kämen */
  gewinn: number;
  /** Summe der Gewinne bis einschließlich dieses Vorschlags */
  kumuliert: number;
  raumId: string;
}

/**
 * Gierige Maximalabdeckung: Kandidaten sind die Mittelpunkte der Rasterzellen (kandidatM), in denen
 * unversorgte Menschen wohnen. Es wird jeweils der Kandidat gewählt, der die meisten noch unversorgten
 * Menschen in schwelleM erreicht; deren Punkte gelten danach als versorgt.
 */
export function schlageStandorteVor(
  punkte: Wohnpunkt[],
  toiletten: [number, number][],
  { schwelleM = SCHWELLE_M, anzahl = 15, kandidatM = RASTER_M, minGewinn = 200 } = {},
): Vorschlag[] {
  const d = naechsteEntfernungen(
    punkte.map((p) => [p.x, p.y]),
    toiletten,
  );
  const offen = punkte.filter((p, i) => d[i] > schwelleM && p.w > 0);
  if (offen.length === 0) return [];
  const versorgt = new Uint8Array(offen.length);

  // Punkte in Zellen der Größe schwelleM: Nachbarn eines Kandidaten liegen in den 3 × 3 umliegenden Zellen
  const zelle = (v: number) => Math.floor(v / schwelleM);
  const nachZelle = new Map<string, number[]>();
  offen.forEach((p, i) => {
    const k = `${zelle(p.x)},${zelle(p.y)}`;
    const l = nachZelle.get(k);
    if (l) l.push(i);
    else nachZelle.set(k, [i]);
  });
  const nachbarn = (x: number, y: number, r: number, f: (i: number) => void) => {
    const n = Math.ceil(r / schwelleM);
    const r2 = r * r;
    for (let gx = zelle(x) - n; gx <= zelle(x) + n; gx++)
      for (let gy = zelle(y) - n; gy <= zelle(y) + n; gy++)
        for (const i of nachZelle.get(`${gx},${gy}`) ?? []) {
          const dx = offen[i].x - x;
          const dy = offen[i].y - y;
          if (dx * dx + dy * dy <= r2) f(i);
        }
  };

  // Kandidaten: je Rasterzelle mit unversorgten Bewohnern ihr Mittelpunkt
  const kandidaten = new Map<string, { x: number; y: number; raumId: string }>();
  for (const p of offen) {
    const kx = Math.floor(p.x / kandidatM);
    const ky = Math.floor(p.y / kandidatM);
    const k = `${kx},${ky}`;
    if (!kandidaten.has(k))
      kandidaten.set(k, { x: (kx + 0.5) * kandidatM, y: (ky + 0.5) * kandidatM, raumId: p.raumId });
  }
  const kand = [...kandidaten.values()];
  const gewinnVon = (c: { x: number; y: number }) => {
    let g = 0;
    nachbarn(c.x, c.y, schwelleM, (i) => {
      if (!versorgt[i]) g += offen[i].w;
    });
    return g;
  };
  const gewinne = kand.map(gewinnVon);

  const vorschlaege: Vorschlag[] = [];
  let kumuliert = 0;
  while (vorschlaege.length < anzahl) {
    let best = -1;
    for (let i = 0; i < kand.length; i++) if (best < 0 || gewinne[i] > gewinne[best]) best = i;
    if (best < 0 || gewinne[best] < minGewinn) break;
    const c = kand[best];
    const gewinn = Math.round(gewinne[best]);
    nachbarn(c.x, c.y, schwelleM, (i) => {
      versorgt[i] = 1;
    });
    kumuliert += gewinn;
    const [lon, lat] = zurueck(c.x, c.y);
    vorschlaege.push({
      rang: vorschlaege.length + 1,
      lon: Math.round(lon * 1e5) / 1e5,
      lat: Math.round(lat * 1e5) / 1e5,
      gewinn,
      kumuliert,
      raumId: c.raumId,
    });
    // nur Kandidaten in 2 × schwelleM teilen sich Punkte mit dem gewählten, nur diese neu rechnen
    for (let i = 0; i < kand.length; i++) {
      const dx = kand[i].x - c.x;
      const dy = kand[i].y - c.y;
      if (dx * dx + dy * dy <= 4 * schwelleM * schwelleM) gewinne[i] = gewinnVon(kand[i]);
    }
  }
  return vorschlaege;
}
