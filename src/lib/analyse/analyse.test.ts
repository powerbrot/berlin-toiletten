import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { Toilette } from "../data/aufbereitung";
import { parseEinwohnerCsv } from "./einwohner";
import {
  analysiere,
  fasseZusammen,
  imPolygon,
  naechsteEntfernungen,
  projiziere,
  rasterpunkte,
  schlageStandorteVor,
  verteileEinwohner,
  zurueck,
  type Planungsraum,
  type Wohnpunkt,
} from "./versorgung";

const toilette = (lon: number, lat: number, extra: Partial<Toilette> = {}): Toilette => ({
  id: Math.round(lon * 1e6 + lat),
  lon,
  lat,
  standort: null,
  bezirk: null,
  kategorie: null,
  typ: "toilette",
  betreiber: null,
  modelltyp: null,
  entgeltEur: null,
  kostenlos: null,
  zahlungsart: null,
  barrierefrei: null,
  barrierearm: null,
  wickeltisch: null,
  kabinen: null,
  oeffnungszeitenText: null,
  oeffnungszeitenOsm: null,
  oeffnungszeitenStatus: "unbekannt",
  oeffnungszeitenHinweise: [],
  ...extra,
});

/** Quadrat mit Kantenlänge seiteM, linke untere Ecke bei (x0, y0) in projizierten Metern */
function quadrat(id: string, x0: number, y0: number, seiteM: number): Planungsraum {
  const ecken: [number, number][] = [
    [x0, y0],
    [x0 + seiteM, y0],
    [x0 + seiteM, y0 + seiteM],
    [x0, y0 + seiteM],
    [x0, y0],
  ];
  return { id, name: id, bezirk: "Test", flaechen: [[ecken.map(([x, y]) => zurueck(x, y))]] };
}

const [X0, Y0] = projiziere(13.4, 52.5).map((v) => Math.round(v / 1000) * 1000) as [number, number];

describe("Einwohner-CSV", () => {
  const csv = readFileSync(path.join(process.cwd(), "data/raw/einwohner_lor_2025-12.csv"), "utf8");
  const ew = parseEinwohnerCsv(csv);

  it("liest alle 542 Planungsräume mit Stand Dezember 2025", () => {
    expect(ew.size).toBe(542);
    expect(new Set([...ew.values()].map((e) => e.stand))).toEqual(new Set(["202512"]));
  });

  it("summiert sich zur Berliner Einwohnerzahl", () => {
    const summe = [...ew.values()].reduce((s, e) => s + e.gesamt, 0);
    expect(summe).toBe(3_913_644);
  });

  it("Altersgruppen sind Teilmengen der Gesamtzahl", () => {
    for (const e of ew.values()) {
      expect(e.ab65).toBeLessThanOrEqual(e.gesamt);
      expect(e.unter6).toBeLessThanOrEqual(e.gesamt);
    }
  });

  it("zählt Räume ohne veröffentlichte Werte mit 0", () => {
    const ohne = [...ew.values()].filter((e) => e.ohneAngabe);
    expect(ohne.map((e) => e.id).sort()).toEqual(["03400831", "06200418"]);
    expect(ohne.every((e) => e.gesamt === 0)).toBe(true);
  });

  it("meldet fehlende Spalten", () => {
    expect(() => parseEinwohnerCsv('"RAUMID";"E_E"\n"01100101";1')).toThrow(/Spalte/);
  });
});

describe("Geometrie", () => {
  it("erkennt Punkte in Flächen mit Loch", () => {
    const aussen: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const loch: [number, number][] = [
      [4, 4],
      [6, 4],
      [6, 6],
      [4, 6],
      [4, 4],
    ];
    expect(imPolygon(2, 2, [aussen, loch])).toBe(true);
    expect(imPolygon(5, 5, [aussen, loch])).toBe(false);
    expect(imPolygon(12, 5, [aussen, loch])).toBe(false);
  });

  it("verteilt das Raster ohne Überschneidung auf benachbarte Räume", () => {
    const a = quadrat("a", X0, Y0, 1000);
    const b = quadrat("b", X0 + 1000, Y0, 1000);
    const r = rasterpunkte([a, b], 100);
    const alle = [...r.get("a")!, ...r.get("b")!].map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);
    expect(new Set(alle).size).toBe(alle.length);
    // 1 km² bei 100 m Abstand: rund 100 Punkte je Raum
    expect(r.get("a")!.length).toBeGreaterThan(90);
    expect(r.get("a")!.length).toBeLessThan(125);
  });

  it("gibt sehr kleinen Räumen wenigstens einen Punkt", () => {
    const r = rasterpunkte([quadrat("klein", X0 + 10, Y0 + 10, 30)], 100);
    expect(r.get("klein")!.length).toBe(1);
  });

  it("misst die Entfernung zur nächsten Toilette", () => {
    expect(
      naechsteEntfernungen(
        [[0, 0]],
        [
          [300, 400],
          [1000, 0],
        ],
      ),
    ).toEqual([500]);
    expect(naechsteEntfernungen([[0, 0]], [])).toEqual([Infinity]);
  });
});

describe("Versorgungsanalyse", () => {
  // 1 km × 1 km, Toilette in der Mitte: Fläche außerhalb von 500 m ist 1 − π/4 ≈ 21,5 %
  const raum = quadrat("q", X0, Y0, 1000);
  const [mlon, mlat] = zurueck(X0 + 500, Y0 + 500);
  const ew = new Map([["q", { gesamt: 1000, ab65: 200, unter6: 50 }]]);

  it("berechnet Flächenanteil, mittlere Entfernung und Betroffene", () => {
    const [r] = analysiere([raum], ew, [toilette(mlon, mlat, { barrierefrei: "ja" })], { abstandM: 25 });
    const k = r.kategorien.alle;
    expect(k.anteilWeit).toBeGreaterThan(0.19);
    expect(k.anteilWeit).toBeLessThan(0.24);
    // mittlere Entfernung im Quadrat zum Mittelpunkt ≈ 0,3826 × Kantenlänge
    expect(k.mittelM).toBeGreaterThan(370);
    expect(k.mittelM).toBeLessThan(395);
    expect(k.einwohnerWeit).toBe(Math.round(1000 * k.anteilWeit));
    expect(r.kategorien.barrierefrei.anteilWeit).toBe(k.anteilWeit);
  });

  it("zählt Pissoirs nicht und behandelt fehlende Kategorien als unversorgt", () => {
    const [r] = analysiere([raum], ew, [toilette(mlon, mlat, { typ: "pissoir" })]);
    expect(r.kategorien.alle.anteilWeit).toBe(1);
    expect(r.kategorien.alle.einwohnerWeit).toBe(1000);
  });

  it("fasst Betroffene für ganz Berlin zusammen", () => {
    const ergebnisse = analysiere([raum], ew, [toilette(mlon, mlat, { kostenlos: true })], { abstandM: 25 });
    const z = fasseZusammen(ergebnisse);
    expect(z.einwohner).toBe(1000);
    expect(z.weit.kostenlos.einwohner).toBe(ergebnisse[0].kategorien.kostenlos.einwohnerWeit);
    expect(z.weit.rundUmDieUhr).toEqual({ einwohner: 1000, anteil: 1 });
  });
});

describe("Verteilung nach Wohnblöcken", () => {
  // Raum 1 km × 1 km mit Toilette in der linken unteren Ecke. Bewohnt ist nur ein Block oben rechts,
  // der Rest ist z. B. Wald. Bei gleichmäßiger Verteilung wären viele versorgt, tatsächlich niemand.
  const raum = quadrat("w", X0, Y0, 1000);
  const block = { ew: 300, flaechen: quadrat("b", X0 + 800, Y0 + 800, 200).flaechen };
  const [tlon, tlat] = zurueck(X0 + 10, Y0 + 10);
  const ew = new Map([["w", { gesamt: 600, ab65: 0, unter6: 0 }]]);

  it("zählt nur, wo Menschen wohnen, und rechnet auf die amtliche Zahl hoch", () => {
    const [mitBloecken] = analysiere([raum], ew, [toilette(tlon, tlat)], { bloecke: [block] });
    expect(mitBloecken.verteilung).toBe("bloecke");
    expect(mitBloecken.kategorien.alle.anteilWeit).toBe(1);
    expect(mitBloecken.kategorien.alle.einwohnerWeit).toBe(600);
    expect(mitBloecken.kategorien.alle.mittelM).toBeGreaterThan(1100);

    const [gleich] = analysiere([raum], ew, [toilette(tlon, tlat)]);
    expect(gleich.verteilung).toBe("flaeche");
    expect(gleich.kategorien.alle.anteilWeit).toBeLessThan(0.9);
  });

  it("fällt auf die Fläche zurück, wenn im Raum kein Block liegt", () => {
    const fern = { ew: 100, flaechen: quadrat("f", X0 + 5000, Y0, 100).flaechen };
    const v = verteileEinwohner([raum], ew, [fern]);
    expect(v.get("w")!.verteilung).toBe("flaeche");
    const summe = v.get("w")!.punkte.reduce((s, p) => s + p.w, 0);
    expect(summe).toBeCloseTo(600);
  });
});

describe("Standortvorschläge", () => {
  // zwei Siedlungen ohne Toilette, 3 km auseinander: die größere zuerst
  const siedlung = (x: number, n: number, w: number): Wohnpunkt[] =>
    Array.from({ length: n }, (_, i) => ({ x: X0 + x + (i % 5) * 50, y: Y0 + Math.floor(i / 5) * 50, w, raumId: "s" }));
  const punkte = [...siedlung(0, 25, 40), ...siedlung(3000, 25, 20)];

  it("wählt zuerst den Ort, der die meisten Menschen erreicht", () => {
    const v = schlageStandorteVor(punkte, [], { minGewinn: 1 });
    expect(v).toHaveLength(2);
    expect(v[0].gewinn).toBe(1000);
    expect(v[1].gewinn).toBe(500);
    expect(v[1].kumuliert).toBe(1500);
    const [x] = projiziere(v[0].lon, v[0].lat);
    expect(x - X0).toBeLessThan(300);
  });

  it("schlägt nichts vor, wo schon eine Toilette in der Nähe ist", () => {
    const nah: [number, number] = [X0 + 100, Y0 + 100];
    const v = schlageStandorteVor(punkte, [nah], { minGewinn: 1 });
    expect(v).toHaveLength(1);
    expect(v[0].gewinn).toBe(500);
  });
});
