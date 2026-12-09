/**
 * Darstellung der Versorgungsanalyse: Klassen, Farben, Beschriftungen.
 * Gemessen wird der Anteil der Bewohner:innen eines Planungsraums, die weiter als 500 m (Luftlinie)
 * von der nächsten passenden Toilette entfernt wohnen; siehe src/lib/analyse/versorgung.ts.
 *
 * Farbe: eine Farbskala in Blau, hell = gut versorgt, dunkel = große Lücke (im Dunkelmodus umgekehrt,
 * hell = große Lücke). Blau, weil Grün und Rot auf der Karte schon „geöffnet“ und „geschlossen“ bedeuten.
 */

import type { Kategorie } from "./analyse/versorgung";

export type { Kategorie };

export const LUECKEN_KATEGORIEN: { wert: Kategorie; text: string; kurz: string }[] = [
  { wert: "alle", text: "Alle Toiletten", kurz: "Alle" },
  { wert: "barrierefrei", text: "Barrierefreie Toiletten", kurz: "Barrierefrei" },
  { wert: "rundUmDieUhr", text: "Rund um die Uhr geöffnet", kurz: "Nachts" },
  { wert: "kostenlos", text: "Kostenlose Toiletten", kurz: "Kostenlos" },
];

/** Klassengrenzen für den Anteil der Bewohner:innen weiter als 500 m */
export const KLASSEN = [0.1, 0.3, 0.5, 0.75] as const;
export const KLASSEN_TEXT = ["unter 10 %", "10 bis 30 %", "30 bis 50 %", "50 bis 75 %", "über 75 %"];

export const LUECKEN_FARBEN = {
  hell: ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"],
  dunkel: ["#0f4a96", "#1b64be", "#338ced", "#6aabf1", "#b6d5f8"],
} as const;

export const SCHWELLE_TEXT = "500 m Luftlinie";

/** Räume mit weniger als 50 Einwohner:innen (Wald, Gewerbe, Flughafen): neutral grau statt Blau */
export const LUECKEN_UNBEWOHNT = { hell: "#9ca3af", dunkel: "#4b5563" } as const;
