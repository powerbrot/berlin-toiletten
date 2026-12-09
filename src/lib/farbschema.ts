/**
 * Farbschema: Ohne eigene Wahl gilt die Systemeinstellung. Wer umschaltet, legt Hell oder Dunkel fest;
 * wer wieder das wählt, was das System vorgibt, folgt danach wieder dem System.
 * Die Wahl liegt in localStorage, das Ergebnis als data-theme="light|dark" auf <html>.
 * Ein Inline-Skript im Layout setzt es vor dem ersten Zeichnen (kein Aufblitzen).
 */

export type FarbschemaWahl = "hell" | "dunkel" | "system";

const SCHLUESSEL = "farbschema";
const DUNKEL_MQ = "(prefers-color-scheme: dark)";
const EREIGNIS = "farbschema-geaendert";

/** Farbe der Browserleiste/Statusleiste = Seitenhintergrund (--background als Hex) */
export const THEME_FARBE = { hell: "#f9fafb", dunkel: "#0e1217" } as const;

/** Läuft im <head>, bevor React lädt. Muss ohne Abhängigkeiten auskommen. */
export const FARBSCHEMA_SKRIPT = `(function(){try{var w=localStorage.getItem("${SCHLUESSEL}")||"system";var d=w==="dunkel"||(w==="system"&&matchMedia("${DUNKEL_MQ}").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");var c=d?"${THEME_FARBE.dunkel}":"${THEME_FARBE.hell}";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",c)})}catch(e){}})()`;

function leseWahl(): FarbschemaWahl {
  try {
    const w = localStorage.getItem(SCHLUESSEL);
    return w === "hell" || w === "dunkel" ? w : "system";
  } catch {
    return "system";
  }
}

function anwenden(wahl: FarbschemaWahl) {
  const dunkel = wahl === "dunkel" || (wahl === "system" && window.matchMedia(DUNKEL_MQ).matches);
  document.documentElement.setAttribute("data-theme", dunkel ? "dark" : "light");
  // Bei manueller Wahl passen die media-Varianten nicht mehr: beide Tags auf die gewählte Farbe setzen
  const farbe = dunkel ? THEME_FARBE.dunkel : THEME_FARBE.hell;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", farbe));
}

/** Hell oder Dunkel wählen; entspricht das dem System, wird keine feste Wahl gespeichert. */
export function waehleDunkel(dunkel: boolean) {
  const system = window.matchMedia(DUNKEL_MQ).matches;
  setzeFarbschema(dunkel === system ? "system" : dunkel ? "dunkel" : "hell");
}

function setzeFarbschema(wahl: FarbschemaWahl) {
  try {
    if (wahl === "system") localStorage.removeItem(SCHLUESSEL);
    else localStorage.setItem(SCHLUESSEL, wahl);
  } catch {
    // ohne localStorage gilt die Wahl nur bis zum Neuladen
  }
  anwenden(wahl);
  window.dispatchEvent(new Event(EREIGNIS));
}

/** Abo für useSyncExternalStore: eigene Änderungen, andere Tabs, Systemwechsel. */
export function aboFarbschema(cb: () => void) {
  const mq = window.matchMedia(DUNKEL_MQ);
  const systemWechsel = () => {
    if (leseWahl() === "system") anwenden("system");
    cb();
  };
  const andererTab = (e: StorageEvent) => {
    if (e.key === SCHLUESSEL) {
      anwenden(leseWahl());
      cb();
    }
  };
  mq.addEventListener("change", systemWechsel);
  window.addEventListener("storage", andererTab);
  window.addEventListener(EREIGNIS, cb);
  return () => {
    mq.removeEventListener("change", systemWechsel);
    window.removeEventListener("storage", andererTab);
    window.removeEventListener(EREIGNIS, cb);
  };
}

export const istDunkel = () => document.documentElement.getAttribute("data-theme") === "dark";
