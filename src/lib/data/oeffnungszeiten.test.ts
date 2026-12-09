import { readFileSync } from "node:fs";
import path from "node:path";
import opening_hours from "opening_hours";
import { describe, expect, it } from "vitest";

import { bereinige } from "./aufbereitung";
import { parseOeffnungszeiten, type OeffnungsStatus } from "./oeffnungszeiten";
import type { WfsFeatureCollection } from "./wfs";

// Echte Schreibweisen aus dem WFS-Datensatz (Stand 23.11.2026)
const CASES: [string | null, string | null, OeffnungsStatus][] = [
  ["24h", "24/7", "rund_um_die_uhr"],
  [null, null, "unbekannt"],
  ["Mo-Sa: 10-19 Uhr", "Mo-Sa 10:00-19:00", "feste_zeiten"],
  ["08:00 Uhr - 20:00 Uhr", "08:00-20:00", "feste_zeiten"],
  ["tgl. 6-22 Uhr", "Mo-Su 06:00-22:00", "feste_zeiten"],
  ["Montag bis Freitag 7:30-15:30\n\n\n\n", "Mo-Fr 07:30-15:30", "feste_zeiten"],
  ["Mo-So 10:00-18.30 ", "Mo-Su 10:00-18:30", "feste_zeiten"],
  // Mitternacht als Ende -> 24:00, über Mitternacht bleibt erhalten
  ["Mo-Sa 17:00-00:00", "Mo-Sa 17:00-24:00", "feste_zeiten"],
  ["Mo-So 18:00-02:00", "Mo-Su 18:00-02:00", "feste_zeiten"],
  // Tippfehler und Sonderformen
  ["Mo-Do 6-18 Uhr, Fr-7-15 Uhr", "Mo-Th 06:00-18:00; Fr 07:00-15:00", "feste_zeiten"],
  ["Mo-Di: 9-19 Uhr\nMi: 13-19 Uhr\nDo-Sa: 9-18 Uhe", "Mo-Tu 09:00-19:00; We 13:00-19:00; Th-Sa 09:00-18:00", "feste_zeiten"],
  ["Mo-Fr 8:00 - 18:00 Uhr; WE 10:00 - 17:00 Uhr\n\n\n", "Mo-Fr 08:00-18:00; Sa-Su 10:00-17:00", "feste_zeiten"],
  ["Mo-Fr 08:00-23:00\nSa, So, Feiertag 10:00-22:00", "Mo-Fr 08:00-23:00; Sa,Su,PH 10:00-22:00", "feste_zeiten"],
  ["Mo: 10:30 - 18:30 Uhr, Di: Geschlossen, Mi-So: 10:30 - 18:30 Uhr", "Mo 10:30-18:30; Tu off; We-Su 10:30-18:30", "feste_zeiten"],
  ["Mo, Di: 08-12 Uhr, 13-18 Uhr  \nMi: 8-14 Uhr", "Mo,Tu 08:00-12:00,13:00-18:00; We 08:00-14:00", "feste_zeiten"],
  ["Mo, Mi, Fr: 08:00-15:00; Di, Do: 10:00-18:00 (Öffnungszeiten des Bürgeramts)", "Mo,We,Fr 08:00-15:00; Tu,Th 10:00-18:00", "feste_zeiten"],
  // Saisonale Zeiten
  ["April-Sept. 07:00 -22:00 \nOkt. - März 08:00-20:00", "Apr-Sep 07:00-22:00; Oct-Mar 08:00-20:00", "feste_zeiten"],
  [
    "Frühling/Herbst (März/April und September/Oktober): 07:30-20:00 Uhr\nSommer (Mai bis August ) 7:30-21:00 Uhr\nWinter (November bis Februar) 8:00-18:00 Uhr\n\n\n",
    "Mar-Apr,Sep-Oct 07:30-20:00; May-Aug 07:30-21:00; Nov-Feb 08:00-18:00",
    "feste_zeiten",
  ],
  [
    "März-September: Di-So 12:0-00:00\nOktober-Februar: Do 18:00-00:00, Fr-So 12:00-22:00",
    "Mar-Sep Tu-Su 12:00-24:00; Oct-Feb Th 18:00-24:00; Oct-Feb Fr-Su 12:00-22:00",
    "feste_zeiten",
  ],
  ["April-Oktober", "Apr-Oct 00:00-24:00", "feste_zeiten"],
  // Über Mitternacht: Folgeregel wird mit "," angehängt, damit sie die Nacht des Vortags nicht überschreibt
  ["Mo-Fr 16:00-01:00, Sa, So 16:00-03:00", "Mo-Fr 16:00-01:00, Sa,Su 16:00-03:00", "feste_zeiten"],
  ["Mo-Do 12:00-22:00\nFr-So 12:00-00:00", "Mo-Th 12:00-22:00; Fr-Su 12:00-24:00", "feste_zeiten"],
  // Bedingt: Zeiten bekannt, aber an etwas anderes geknüpft
  [
    "während der Öffnungszeiten des Friedhofs (Oktober-März 7.30-18.00 Uhr; April bis September 7.30-20.00 Uhr)",
    "Oct-Mar 07:30-18:00; Apr-Sep 07:30-20:00",
    "bedingt",
  ],
  [
    "während der Öffnungszeiten der Gartenanlage (Mo-Do 8-14 Uhr, Mai-September zusätzlich Fr-So 10-18 Uhr)",
    "Mo-Th 08:00-14:00; May-Sep Fr-Su 10:00-18:00",
    "bedingt",
  ],
  ["nur während Betriebsablauf 8- 14 Uhr", "08:00-14:00", "bedingt"],
  ["24h\n Winterschließzeit bei Temperaturen unter 4 bis 5 Grad Minus oder langanhaltenden Frost ", "24/7", "bedingt"],
  [
    "Mo: 12:00-15:00\nDi-Do: 09:00-15:00\nFr: 09:00-14:30\nTüren offen Mo-Fr 8:00-15:30",
    "Mo 12:00-15:00; Tu-Th 09:00-15:00; Fr 09:00-14:30",
    "bedingt",
  ],
  // Bedingt ohne auswertbare Zeiten
  ["während Öffnungszeiten Friedhof", null, "bedingt"],
  ["Bei Öffnung des Kiosks", null, "bedingt"],
  ["Öffnungszeiten Tempelhofer Feld", null, "bedingt"],
  [
    "bei Veranstaltungen (Termine werden über Website vom Olympiastadion abgerufen)\nAnlagen öffnen ca. 2h vor Veranstaltungen\nSchließung ca. 1h nach Veranstaltungsende\n",
    null,
    "bedingt",
  ],
];

describe("parseOeffnungszeiten", () => {
  it.each(CASES)("%j", (text, osm, status) => {
    const r = parseOeffnungszeiten(text);
    expect(r.osm).toBe(osm);
    expect(r.status).toBe(status);
  });

  it("Override hat Vorrang", () => {
    const r = parseOeffnungszeiten("Öffnungszeiten Tempelhofer Feld", {
      "Öffnungszeiten Tempelhofer Feld": "Mo-Su 06:00-22:00",
    });
    expect(r.osm).toBe("Mo-Su 06:00-22:00");
    expect(r.hinweise).toContain("von Hand ergänzt");
  });

  it("unbekanntes Format wird nicht geraten", () => {
    const r = parseOeffnungszeiten("Mo-Fr ab 9 Uhr bis open end");
    expect(r.osm).toBeNull();
    expect(r.status).toBe("nicht_auswertbar");
  });
});

describe("gesamter Datensatz (Snapshot in data/raw)", () => {
  const raw: WfsFeatureCollection = JSON.parse(
    readFileSync(path.join(process.cwd(), "data/raw/toiletten_wfs.geojson"), "utf-8"),
  );
  const toiletten = bereinige(raw);

  it("kein Eintrag ist nicht auswertbar", () => {
    expect(toiletten.filter((t) => t.oeffnungszeitenStatus === "nicht_auswertbar")).toEqual([]);
  });

  it("jeder OSM-String ist für die opening_hours-Bibliothek gültig", () => {
    const fehler: string[] = [];
    for (const osm of new Set(toiletten.map((t) => t.oeffnungszeitenOsm).filter(Boolean))) {
      try {
        const oh = new opening_hours(osm as string, { address: { country_code: "de", state: "Berlin" } });
        const warnungen = oh.getWarnings();
        if (warnungen.length) fehler.push(`${osm}: ${warnungen.join(" | ")}`);
      } catch (e) {
        fehler.push(`${osm}: ${e}`);
      }
    }
    expect(fehler).toEqual([]);
  });
});
