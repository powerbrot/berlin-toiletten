/**
 * Einwohnerregister des Amts für Statistik Berlin-Brandenburg, je LOR-Planungsraum (Stand 2021, 542 Räume).
 * Datensatz: https://daten.berlin.de/datensaetze/einwohnerinnen-und-einwohner-in-berlin-in-lor-planungsraumen-am-31-12-2025
 * Lizenz CC BY, Namensnennung „Amt für Statistik Berlin-Brandenburg“.
 *
 * Aufbau der CSV: Semikolon, Felder in Anführungszeichen, RAUMID = 8-stellige Planungsraum-ID,
 * E_E = Einwohner gesamt, E_E65U80 / E_E80U110 = 65 bis unter 80 / 80 und älter, E_EU1 / E_E1U6 = unter 6 Jahre.
 * "NA" steht für Räume ohne veröffentlichte Werte (kaum bewohnt, Geheimhaltung); sie zählen mit 0.
 */

export const EINWOHNER_DATENSATZ =
  "https://daten.berlin.de/datensaetze/einwohnerinnen-und-einwohner-in-berlin-in-lor-planungsraumen-am-31-12-2025";
export const EINWOHNER_LIZENZ = "CC BY, Amt für Statistik Berlin-Brandenburg";

export interface Einwohner {
  /** 8-stellige Planungsraum-ID (LOR 2021) */
  id: string;
  /** Stichtag als JJJJMM, z. B. "202512" */
  stand: string;
  gesamt: number;
  /** 65 Jahre und älter */
  ab65: number;
  /** unter 6 Jahre */
  unter6: number;
  /** true, wenn das Amt keine Werte veröffentlicht hat ("NA") */
  ohneAngabe: boolean;
}

const ohneAnfuehrung = (s: string) => s.trim().replace(/^"(.*)"$/, "$1");

export function parseEinwohnerCsv(text: string): Map<string, Einwohner> {
  const zeilen = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((z) => z.trim() !== "");
  if (zeilen.length < 2) throw new Error("Einwohner-CSV ist leer");
  const kopf = zeilen[0].split(";").map(ohneAnfuehrung);
  const spalte = (name: string) => {
    const i = kopf.indexOf(name);
    if (i < 0) throw new Error(`Spalte ${name} fehlt in der Einwohner-CSV`);
    return i;
  };
  const s = {
    zeit: spalte("ZEIT"),
    id: spalte("RAUMID"),
    gesamt: spalte("E_E"),
    a65: spalte("E_E65U80"),
    a80: spalte("E_E80U110"),
    u1: spalte("E_EU1"),
    u6: spalte("E_E1U6"),
  };

  const ergebnis = new Map<string, Einwohner>();
  for (const zeile of zeilen.slice(1)) {
    const f = zeile.split(";").map(ohneAnfuehrung);
    const ohneAngabe = f[s.gesamt] === "NA";
    const zahl = (i: number) => {
      if (f[i] === "NA") return 0;
      const n = Number(f[i]);
      if (!Number.isFinite(n) || n < 0) throw new Error(`Ungültige Zahl "${f[i]}" in Zeile ${zeile.slice(0, 40)}`);
      return n;
    };
    const id = f[s.id];
    if (!/^\d{8}$/.test(id)) throw new Error(`Ungültige Planungsraum-ID "${id}"`);
    ergebnis.set(id, {
      id,
      stand: f[s.zeit],
      gesamt: zahl(s.gesamt),
      ab65: zahl(s.a65) + zahl(s.a80),
      unter6: zahl(s.u1) + zahl(s.u6),
      ohneAngabe,
    });
  }
  return ergebnis;
}
