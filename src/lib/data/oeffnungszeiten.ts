/**
 * Übersetzt die Freitext-Öffnungszeiten des Berliner Toiletten-Datensatzes
 * in die maschinenlesbare OpenStreetMap-Syntax `opening_hours`.
 *
 * Grundsatz: lieber ehrlich "bedingt" oder "nicht_auswertbar" als geraten.
 * Was der Parser nicht kann, wird über data/manual/oeffnungszeiten_overrides.json
 * von Hand ergänzt.
 */

export type OeffnungsStatus =
  | "rund_um_die_uhr"
  | "feste_zeiten"
  | "bedingt"
  | "unbekannt"
  | "nicht_auswertbar";

export interface OeffnungszeitenResult {
  /** opening_hours-String oder null, wenn nichts auswertbar ist */
  osm: string | null;
  status: OeffnungsStatus;
  /** Textteile, die nicht in `osm` eingeflossen sind */
  hinweise: string[];
}

// --- Wörterbücher -------------------------------------------------------------

const WB = "(?<![a-zäöüß])"; // Wortgrenze links (auch für Umlaute)
const WE = "(?![a-zäöüß])"; // Wortgrenze rechts

const DAYS: Record<string, string> = {
  mo: "Mo", montag: "Mo",
  di: "Tu", dienstag: "Tu",
  mi: "We", mittwoch: "We",
  do: "Th", donnerstag: "Th",
  fr: "Fr", freitag: "Fr",
  sa: "Sa", samstag: "Sa", sonnabend: "Sa",
  so: "Su", sonntag: "Su",
};

const MONTHS: Record<string, string> = {
  januar: "Jan", jan: "Jan",
  februar: "Feb", feb: "Feb",
  märz: "Mar", mär: "Mar", maerz: "Mar",
  april: "Apr", apr: "Apr",
  mai: "May",
  juni: "Jun", jun: "Jun",
  juli: "Jul", jul: "Jul",
  august: "Aug", aug: "Aug",
  september: "Sep", sept: "Sep", sep: "Sep",
  oktober: "Oct", okt: "Oct",
  november: "Nov", nov: "Nov",
  dezember: "Dec", dez: "Dec",
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// längste zuerst, damit "montag" vor "mo" greift
const alt = (words: Record<string, string>) =>
  Object.keys(words).sort((a, b) => b.length - a.length).map(escape).join("|");

const DAY_WORD = `${WB}(?:${alt(DAYS)})${WE}\\.?`;
const MONTH_WORD = `${WB}(?:${alt(MONTHS)})${WE}\\.?`;

const SRC = {
  skip: String.raw`[\s,:.\-]+`,
  month: `(${MONTH_WORD})(?:\\s*(?:-|bis|/)\\s*(${MONTH_WORD}))?`,
  day: `(${DAY_WORD})(?:\\s*(?:-|bis)\\s*(${DAY_WORD}))?`,
  daily: `${WB}(?:täglich|tgl${WE}\\.?)`,
  holiday: `${WB}feiertag(?:e|en)?${WE}`,
  weekend: `${WB}we${WE}`,
  time:
    String.raw`(\d{1,2})(?:[:.](\d{1,2}))?\s*(?:uhr|h)?\s*-\s*(\d{1,2})(?:[:.](\d{1,2}))?` +
    `(?:\\s*(?:uhr|uhe|uh|h)${WE})?`,
  closed: `${WB}geschlossen${WE}`,
  filler: `${WB}(?:und|zusätzlich)${WE}`,
} as const;

type TokenKind = keyof typeof SRC;
const TOKEN_ORDER: TokenKind[] = [
  "skip", "month", "day", "daily", "holiday", "weekend", "time", "closed", "filler",
];
// "y" = sticky: passt nur genau an der aktuellen Position (wie re.match(s, pos))
const STICKY = Object.fromEntries(
  TOKEN_ORDER.map((k) => [k, new RegExp(SRC[k], "y")]),
) as Record<TokenKind, RegExp>;

const RE_TIME = new RegExp(SRC.time);
const RE_DAYRANGE = new RegExp(SRC.day);
const RE_MONTHRANGE = new RegExp(SRC.month);
const RE_DAILY = new RegExp(SRC.daily);

/** Wörter, die auf eine Bedingung hinweisen (Öffnung hängt von etwas anderem ab) */
const CONDITION_WORDS = [
  "während", "bei ", "nur ", "schlüssel", "veranstaltung", "winterschließ",
  "weihnacht", "türen offen", "betriebsablauf",
];
/** Zeilen, die reine Zusatzhinweise sind und nicht als Regel gelesen werden dürfen */
const NOTE_LINE_WORDS = [
  "türen offen", "weihnacht", "winterschließ", "anlagen öffnen",
  "schließung", "öffnung ca", "termine werden",
];
const SEASONS = /(frühling\/herbst|frühling|herbst|sommer|winter)\s*/gi;

class ParseError extends Error {}

interface Rule {
  months: string[];
  days: string[];
  times: string[];
  off: boolean;
}

const newRule = (months: string[] = []): Rule => ({ months, days: [], times: [], off: false });
const isEmpty = (r: Rule) => !(r.months.length || r.days.length || r.times.length || r.off);

function ruleToOsm(r: Rule): string {
  const parts: string[] = [];
  if (r.months.length) parts.push(r.months.join(","));
  if (r.days.length) parts.push(r.days.join(","));
  if (r.off) parts.push("off");
  else if (r.times.length) parts.push(r.times.join(","));
  else parts.push("00:00-24:00"); // nur Monate angegeben: ganztägig (als Annahme vermerkt)
  return parts.join(" ");
}

/** Endet eine Zeitspanne erst nach Mitternacht (z. B. 18:00-02:00)? */
const crossesMidnight = (r: Rule) =>
  r.times.some((t) => {
    const [a, b] = t.split("-");
    return b < a;
  });

/**
 * Regeln verbinden. Normalerweise mit ";" (spätere Regel ersetzt frühere für dieselben Tage).
 * Folgt eine Regel auf eine, die über Mitternacht reicht, wird sie mit "," angehängt –
 * sonst würde sie die Nachtstunden des Vortags überschreiben.
 */
function joinRules(rules: Rule[]): string {
  return rules
    .map((r, i) => (i === 0 ? "" : crossesMidnight(rules[i - 1]) ? ", " : "; ") + ruleToOsm(r))
    .join("");
}

// --- Hilfsfunktionen --------------------------------------------------------------

function hhmm(h: string, m: string | undefined, isEnd: boolean): string {
  let hour = Number(h);
  const minute = m ? Number(m.padEnd(2, "0")) : 0; // "12:0" -> 12:00
  if (hour > 24 || minute > 59) throw new ParseError(`ungültige Uhrzeit ${h}:${m}`);
  if (isEnd && hour === 0 && minute === 0) hour = 24; // OSM: Ende um Mitternacht = 24:00
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function preprocess(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/(Fr)-(\d)/g, "$1 $2") // "Fr-7-15 Uhr" -> "Fr 7-15 Uhr"
    .replace(SEASONS, ""); // "Sommer (Mai bis August)" -> "(Mai bis August)"
}

/** Klammern mit Zahlen oder Monaten auflösen, reine Textklammern als Hinweis ablegen. */
function splitParens(text: string, hinweise: string[]): string {
  return text.replace(/\(([^()]*)\)/g, (_, inner: string) => {
    const t = inner.trim();
    if (/\d/.test(t) || RE_MONTHRANGE.test(t.toLowerCase())) return ` ${t} `;
    hinweise.push(t);
    return " ";
  });
}

/** Entfernt einleitenden Bedingungstext vor der ersten Zeitangabe. */
function stripConditionPrefix(line: string): [string, boolean] {
  const low = line.toLowerCase();
  let first = low.length;
  for (const rx of [RE_DAYRANGE, RE_MONTHRANGE, /\d/, RE_DAILY]) {
    const m = rx.exec(low);
    if (m) first = Math.min(first, m.index);
  }
  const prefix = low.slice(0, first);
  if (prefix.trim() && CONDITION_WORDS.some((w) => prefix.includes(w))) {
    return [line.slice(first), true];
  }
  return [line, false];
}

function parseLine(line: string): Rule[] {
  const s = line.toLowerCase().trim();
  const rules: Rule[] = [];
  let months: string[] = [];
  let cur = newRule();
  let pos = 0;
  let last: TokenKind | null = null;

  const flush = () => {
    if (!isEmpty(cur)) {
      if (!cur.months.length && months.length) cur.months = [...months];
      rules.push(cur);
    }
    cur = newRule();
  };

  while (pos < s.length) {
    let kind: TokenKind | null = null;
    let m: RegExpExecArray | null = null;
    for (const k of TOKEN_ORDER) {
      const rx = STICKY[k];
      rx.lastIndex = pos;
      const hit = rx.exec(s);
      if (hit && rx.lastIndex > pos) {
        kind = k;
        m = hit;
        break;
      }
    }
    if (!kind || !m) throw new ParseError(`nicht verstanden: ${JSON.stringify(s.slice(pos))}`);
    pos = STICKY[kind].lastIndex;

    if (kind === "skip" || kind === "filler") continue;

    if (kind === "month") {
      if (last !== "month" && last !== null) {
        flush();
        months = [];
      }
      const a = MONTHS[m[1].replace(/\.$/, "")];
      const b = m[2] ? MONTHS[m[2].replace(/\.$/, "")] : null;
      months.push(b ? `${a}-${b}` : a);
    } else if (kind === "day" || kind === "daily" || kind === "holiday" || kind === "weekend") {
      if (cur.times.length || cur.off) flush();
      if (kind === "day") {
        const a = DAYS[m[1].replace(/\.$/, "")];
        const b = m[2] ? DAYS[m[2].replace(/\.$/, "")] : null;
        cur.days.push(b ? `${a}-${b}` : a);
      } else if (kind === "daily") cur.days.push("Mo-Su");
      else if (kind === "holiday") cur.days.push("PH");
      else cur.days.push("Sa-Su");
    } else if (kind === "time") {
      cur.times.push(`${hhmm(m[1], m[2], false)}-${hhmm(m[3], m[4], true)}`);
    } else if (kind === "closed") {
      cur.off = true;
    }
    last = kind;
  }

  if (cur.days.length && !(cur.times.length || cur.off)) {
    throw new ParseError(`Tage ohne Uhrzeit: ${JSON.stringify(line)}`);
  }
  flush();
  if (!rules.length && months.length) rules.push(newRule([...months])); // z. B. "April-Oktober"
  return rules;
}

// --- Öffentliche Funktion ---------------------------------------------------------

export function parseOeffnungszeiten(
  text: string | null | undefined,
  overrides: Record<string, string> = {},
): OeffnungszeitenResult {
  if (text == null || !text.trim()) return { osm: null, status: "unbekannt", hinweise: [] };

  if (Object.hasOwn(overrides, text)) {
    const osm = overrides[text];
    return {
      osm,
      status: osm === "24/7" ? "rund_um_die_uhr" : "feste_zeiten",
      hinweise: ["von Hand ergänzt"],
    };
  }

  const hinweise: string[] = [];
  let conditional = CONDITION_WORDS.some((w) => text.toLowerCase().includes(w));

  const t = splitParens(preprocess(text), hinweise);
  const lines = t.split(/[\n;]/).map((l) => l.trim()).filter(Boolean);

  const rules: Rule[] = [];
  let always = false;

  for (const line of lines) {
    const llow = line.toLowerCase();
    if (/^(24\s*h|24\/7|rund um die uhr)$/.test(llow)) {
      always = true;
      continue;
    }
    if (NOTE_LINE_WORDS.some((w) => llow.includes(w))) {
      hinweise.push(line);
      conditional = true;
      continue;
    }
    const [line2, stripped] = stripConditionPrefix(line);
    if (stripped) conditional = true;
    let parsed: Rule[];
    try {
      parsed = parseLine(line2);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      if (RE_TIME.test(llow) || RE_DAYRANGE.test(llow)) {
        return { osm: null, status: "nicht_auswertbar", hinweise: [text.trim()] };
      }
      hinweise.push(line); // reiner Text ohne Zeiten
      continue;
    }
    if (parsed.length) rules.push(...parsed);
    else hinweise.push(line);
  }

  if (always && !rules.length) {
    return { osm: "24/7", status: conditional ? "bedingt" : "rund_um_die_uhr", hinweise };
  }
  if (!rules.length) {
    return { osm: null, status: "bedingt", hinweise: hinweise.length ? hinweise : [text.trim()] };
  }
  if (rules.some((r) => r.months.length && !r.days.length && !r.times.length)) {
    hinweise.push("Annahme: im genannten Zeitraum ganztägig geöffnet");
  }
  return {
    osm: joinRules(rules),
    status: conditional ? "bedingt" : "feste_zeiten",
    hinweise,
  };
}
