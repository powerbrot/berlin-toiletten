"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import {
  ArrowCounterClockwiseIcon,
  CircleNotchIcon,
  CrosshairIcon,
  MapPinIcon,
  NavigationArrowIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Map, {
  Layer,
  Marker,
  NavigationControl,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";

import type { FeatureCollection, Point } from "geojson";

import { KartenartWahl, useKartenart } from "@/components/kartenart-wahl";
import { LueckenPanel, RaumKarte, VorschlagKarte, type RaumInfo, type VorschlagInfo } from "@/components/luecken-panel";
import { berechneHoehen, istMobil, MobilesBlatt, type Hoehen, type Stufe } from "@/components/mobiles-blatt";
import { OrtSuche } from "@/components/ort-suche";
import { entfernung, formatEntfernung, ToiletteDetails, Zeichen, type Punkt } from "@/components/toilette-details";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Toilette } from "@/lib/data/aufbereitung";
import { aboFarbschema, istDunkel } from "@/lib/farbschema";
import { KARTENGRENZE, kartenstil } from "@/lib/kartenarten";
import { KLASSEN, LUECKEN_FARBEN, LUECKEN_UNBEWOHNT, type Kategorie } from "@/lib/luecken";
import { ZUSTAND_TEXT, zustand, type Zustand } from "@/lib/oeffnungsstatus";

const PUNKTFARBEN = {
  hell: {
    offen: "#12825a",
    geschlossen: "#d03a52",
    unklar: "#8a909a",
    fuellungGeschlossen: "#ffffff",
    rand: "#ffffff",
    auswahl: "#1b2130",
  },
  dunkel: {
    offen: "#34c48b",
    geschlossen: "#f0647a",
    unklar: "#8a909a",
    fuellungGeschlossen: "#1b2130",
    rand: "#1b2130",
    auswahl: "#f3f4f6",
  },
};

// --- Browser-Zustände ohne setState im Effect ----------------------------------------

const keinAbo = () => () => {};
// "Jetzt" gibt es nur im Browser. Beim Prerender ist der Wert null.
let geladenUm: Date | null = null;
const jetztImBrowser = () => (geladenUm ??= new Date());
const nurAufDemServer = () => null;
const hellAufDemServer = () => false;
const wenigerBewegung = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// --- Typen und Konstanten ----------------------------------------------------------------

interface Filter {
  nurGeoeffnet: boolean;
  kostenlos: boolean;
  barrierefrei: boolean;
  wickeltisch: boolean;
  ohnePissoirs: boolean;
}

const STANDARD_FILTER: Filter = {
  nurGeoeffnet: false,
  kostenlos: false,
  barrierefrei: false,
  wickeltisch: false,
  ohnePissoirs: true,
};

const FILTER_TEXT: Record<keyof Filter, string> = {
  nurGeoeffnet: "Nur geöffnete",
  kostenlos: "Kostenlos",
  barrierefrei: "Barrierefrei",
  wickeltisch: "Mit Wickeltisch",
  ohnePissoirs: "Pissoirs ausblenden",
};

/** Von wo aus gesucht wird: eigener Standort, gesetzter Punkt oder Suchergebnis */
interface Bezugspunkt extends Punkt {
  art: "standort" | "gesetzt" | "suche";
  name?: string;
}

const bezugText = (b: Bezugspunkt) =>
  b.art === "standort"
    ? "Ihrem Standort"
    : b.art === "gesetzt"
      ? "dem gesetzten Punkt"
      : (b.name ?? "dem Suchergebnis");

/** Deutsche Texte für die Bedienelemente von MapLibre (Standard ist Englisch) */
const KARTEN_TEXTE = {
  "Map.Title": "Karte der öffentlichen Toiletten. Pfeiltasten verschieben, Plus und Minus zoomen.",
  "Marker.Title": "Markierung",
  "NavigationControl.ZoomIn": "Vergrößern",
  "NavigationControl.ZoomOut": "Verkleinern",
  "NavigationControl.ResetBearing": "Ziehen zum Drehen, Klicken richtet nach Norden aus",
  "AttributionControl.ToggleAttribution": "Quellenangaben ein- oder ausblenden",
  "Popup.Close": "Schließen",
};

const START = { longitude: 13.404, latitude: 52.515, zoom: 10.5 };

/** Datum als Wert für <input type="datetime-local"> in lokaler Zeit */
const alsInputWert = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

// --- Komponente ----------------------------------------------------------------------------

export function ToilettenKarte({ toiletten }: { toiletten: Toilette[] }) {
  const karte = useRef<MapRef>(null);
  const details = useRef<HTMLDivElement>(null);
  const huelle = useRef<HTMLDivElement>(null);
  const inhalt = useRef<HTMLDivElement>(null);
  const [stufe, setStufe] = useState<Stufe>("klein");
  const [hoehen, setHoehen] = useState<Hoehen | null>(null);
  const [filter, setFilter] = useState<Filter>(STANDARD_FILTER);
  const [gewaehlt, setZeitpunkt] = useState<Date | null>(null);
  const [ausgewaehlt, setAusgewaehlt] = useState<number | null>(null);
  const [mitte, setMitte] = useState<Punkt>({
    lon: START.longitude,
    lat: START.latitude,
  });
  const [bezug, setBezug] = useState<Bezugspunkt | null>(null);
  const [setzModus, setSetzModus] = useState(false);
  const [ortung, setOrtung] = useState<"bereit" | "laeuft">("bereit");
  const [hinweis, setHinweis] = useState<string | null>(null);
  // Versorgungslücken: Flächen werden erst beim Einschalten geladen
  const [lueckenAn, setLueckenAn] = useState(false);
  const [lueckenKat, setLueckenKat] = useState<Kategorie>("alle");
  const [flaechen, setFlaechen] = useState<FeatureCollection | null>(null);
  const [flaechenStatus, setFlaechenStatus] = useState<"leer" | "laedt" | "fehler" | "da">("leer");
  const [raumId, setRaumId] = useState<string | null>(null);
  const [vorschlaege, setVorschlaege] = useState<VorschlagInfo[]>([]);
  const [vorschlagRang, setVorschlagRang] = useState<number | null>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const [hoverRaum, setHoverRaum] = useState<{ id: string; name: string; anteil: number; bewohnt: boolean } | null>(
    null,
  );
  const [kartenart, setKartenart] = useKartenart();

  const jetzt = useSyncExternalStore(keinAbo, jetztImBrowser, nurAufDemServer);
  const dunkel = useSyncExternalStore(aboFarbschema, istDunkel, hellAufDemServer);
  const zeitpunkt = gewaehlt ?? jetzt;
  const farben = dunkel ? PUNKTFARBEN.dunkel : PUNKTFARBEN.hell;
  const stil = useMemo(() => kartenstil(kartenart, dunkel), [kartenart, dunkel]);

  const mitZustand = useMemo(
    () =>
      toiletten.map((t) => ({
        t,
        z: (zeitpunkt ? zustand(t, zeitpunkt) : "unklar") as Zustand,
      })),
    [toiletten, zeitpunkt],
  );

  const sichtbar = useMemo(
    () =>
      mitZustand.filter(({ t, z }) => {
        if (filter.ohnePissoirs && t.typ === "pissoir") return false;
        if (filter.kostenlos && t.kostenlos !== true) return false;
        if (filter.barrierefrei && t.barrierefrei !== "ja") return false;
        if (filter.wickeltisch && t.wickeltisch !== "ja") return false;
        if (filter.nurGeoeffnet && z !== "offen") return false;
        return true;
      }),
    [mitZustand, filter],
  );

  const ursprung: Punkt = bezug ?? mitte;
  const naechste = useMemo(
    () =>
      sichtbar
        .map((e) => ({ ...e, m: entfernung(ursprung, e.t) }))
        .sort((a, b) => a.m - b.m)
        .slice(0, 6),
    [sichtbar, ursprung],
  );

  const geojson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: sichtbar.map(({ t, z }) => ({
        type: "Feature" as const,
        id: t.id,
        geometry: { type: "Point" as const, coordinates: [t.lon, t.lat] },
        properties: { id: t.id, zustand: z, ausgewaehlt: t.id === ausgewaehlt },
      })),
    }),
    [sichtbar, ausgewaehlt],
  );

  const zaehler = useMemo(() => {
    const c: Record<Zustand, number> = { offen: 0, geschlossen: 0, unklar: 0 };
    for (const { z } of sichtbar) c[z]++;
    return c;
  }, [sichtbar]);

  const auswahl = mitZustand.find(({ t }) => t.id === ausgewaehlt);
  const raum = useMemo((): RaumInfo | null => {
    const f = raumId && flaechen?.features.find((x) => x.properties?.id === raumId);
    if (!f || !f.properties) return null;
    const p = f.properties;
    return {
      id: p.id,
      name: p.name,
      bezirk: p.bezirk,
      einwohner: p.einwohner,
      bewohnt: p.bewohnt,
      anteil: p[`${lueckenKat}_anteil`],
      mittel: p[`${lueckenKat}_mittel`],
      weit: p[`${lueckenKat}_weit`],
    };
  }, [raumId, flaechen, lueckenKat]);
  const vorschlaegeKat = useMemo(
    () => vorschlaege.filter((v) => v.kategorie === lueckenKat),
    [vorschlaege, lueckenKat],
  );
  const vorschlag = vorschlaegeKat.find((v) => v.rang === vorschlagRang) ?? null;

  const lueckenSchalten = (an: boolean) => {
    setLueckenAn(an);
    if (!an) {
      setRaumId(null);
      setVorschlagRang(null);
      setHoverRaum(null);
    }
    if (an && flaechenStatus !== "da" && flaechenStatus !== "laedt") {
      setFlaechenStatus("laedt");
      const laden = (url: string) =>
        fetch(url).then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        });
      Promise.all([laden("/daten/versorgung.geojson"), laden("/daten/vorschlaege.geojson")])
        .then(([d, v]: [FeatureCollection, FeatureCollection]) => {
          setFlaechen(d);
          setVorschlaege(
            v.features.map((f) => {
              const [lon, lat] = (f.geometry as Point).coordinates;
              return { ...(f.properties as Omit<VorschlagInfo, "lon" | "lat">), lon, lat };
            }),
          );
          setFlaechenStatus("da");
        })
        .catch(() => setFlaechenStatus("fehler"));
    }
  };

  const lueckenFarben = dunkel ? LUECKEN_FARBEN.dunkel : LUECKEN_FARBEN.hell;
  const filterAktiv = (Object.keys(filter) as (keyof Filter)[]).some((k) => filter[k] !== STANDARD_FILTER[k]);

  // Verfügbare Höhe für das Bottom Sheet messen (ändert sich mit Drehen und Bildschirmtastatur)
  useEffect(() => {
    const el = huelle.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const sicherUnten = inhalt.current ? parseFloat(getComputedStyle(inhalt.current).paddingBottom) || 0 : 0;
      setHoehen(berechneHoehen(el.clientHeight, sicherUnten));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Gewählte Details ins Bild scrollen (mobil stehen sie oben im Sheet).
  // Nur den Inhalt scrollen: scrollIntoView würde auch den Kartenbereich verschieben, in dem das Sheet liegt.
  useEffect(() => {
    const el = details.current;
    const box = inhalt.current;
    if ((ausgewaehlt === null && raumId === null) || !el || !box) return;
    const e = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (e.top >= b.top && e.bottom <= b.bottom) return;
    box.scrollTo({ top: box.scrollTop + e.top - b.top, behavior: wenigerBewegung() ? "auto" : "smooth" });
  }, [ausgewaehlt, raumId]);

  // Fokus für Tastatur und Screenreader: Beim Öffnen springt er auf die Überschrift der Details,
  // damit sie vorgelesen werden. Beim Schließen über den Schließen-Button (der dann verschwindet)
  // geht er zurück dorthin, wo er vorher war, etwa auf den Listeneintrag.
  const detailsOffen = auswahl ? `t${auswahl.t.id}` : vorschlag ? `v${vorschlag.rang}` : raum ? `r${raum.id}` : null;
  const oeffner = useRef<HTMLElement | null>(null);
  const warOffen = useRef(false);
  useEffect(() => {
    if (detailsOffen) {
      if (!warOffen.current) oeffner.current = document.activeElement as HTMLElement | null;
      details.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    } else if (warOffen.current) {
      const ziel = oeffner.current;
      const fokusWeg = !document.activeElement || document.activeElement === document.body;
      if (fokusWeg && ziel?.isConnected) ziel.focus({ preventScroll: true });
      oeffner.current = null;
    }
    warOffen.current = detailsOffen !== null;
  }, [detailsOffen]);

  // --- Aktionen -------------------------------------------------------------------------

  const dauer = () => (wenigerBewegung() ? 0 : 900);

  /** Mobil verdeckt das Blatt den unteren Teil der Karte: Kartenmitte entsprechend nach oben schieben */
  const unten = (s: Stufe) => (hoehen && istMobil() ? hoehen[s] : 0);
  const rand = (s: Stufe, extra = 0) => ({ top: extra, left: extra, right: extra, bottom: unten(s) + extra });

  /** Stufe wechseln (nur mobil von Bedeutung), gibt die neue Stufe zurück */
  const stufeFuer = (s: Stufe) => {
    if (istMobil()) setStufe(s);
    return s;
  };

  const waehle = (id: number) => {
    setAusgewaehlt(id);
    return stufeFuer("mittel");
  };

  const zeige = (t: Toilette) => {
    const s = waehle(t.id);
    karte.current?.flyTo({
      center: [t.lon, t.lat],
      zoom: Math.max(karte.current.getZoom(), 15),
      padding: rand(s),
      duration: dauer(),
    });
  };

  /** Nächste passende Toilette zum Punkt, bevorzugt eine geöffnete. Zeigt beide auf der Karte. */
  const findeNaechste = (p: Punkt) => {
    const sortiert = sichtbar.map((e) => ({ ...e, m: entfernung(p, e.t) })).sort((a, b) => a.m - b.m);
    const treffer = sortiert.find((e) => e.z === "offen") ?? sortiert[0];
    if (!treffer) {
      setHinweis("Keine Toilette passt zu den gewählten Filtern.");
      return;
    }
    setHinweis(
      treffer.z === "offen"
        ? null
        : "Zu diesem Zeitpunkt ist keine passende Toilette sicher geöffnet. Gezeigt wird die nächstgelegene.",
    );
    const s = waehle(treffer.t.id);
    karte.current?.fitBounds(
      [
        [Math.min(p.lon, treffer.t.lon), Math.min(p.lat, treffer.t.lat)],
        [Math.max(p.lon, treffer.t.lon), Math.max(p.lat, treffer.t.lat)],
      ],
      { padding: rand(s, istMobil() ? 56 : 90), maxZoom: 16.5, duration: dauer() },
    );
  };

  const orten = (danach?: (p: Punkt) => void) => {
    if (!("geolocation" in navigator)) {
      setHinweis(
        "Dieser Browser kann den Standort nicht bestimmen. Bitte eine Adresse suchen oder einen Punkt setzen.",
      );
      return;
    }
    setOrtung("laeuft");
    setHinweis(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrtung("bereit");
        const p = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        setBezug({ ...p, art: "standort" });
        if (danach) danach(p);
        else
          karte.current?.flyTo({
            center: [p.lon, p.lat],
            zoom: 15,
            padding: rand(stufeFuer("klein")),
            duration: dauer(),
          });
      },
      (err) => {
        setOrtung("bereit");
        setHinweis(
          err.code === err.PERMISSION_DENIED
            ? "Der Standortzugriff ist blockiert. Freigeben lässt er sich in den Website-Einstellungen des Browsers, auf dem iPhone zusätzlich unter Einstellungen › Datenschutz › Ortungsdienste. Alternativ eine Adresse suchen oder einen Punkt setzen."
            : "Der Standort konnte nicht bestimmt werden. Alternativ eine Adresse suchen oder einen Punkt auf der Karte setzen.",
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const naechsteFinden = () => (bezug ? findeNaechste(bezug) : orten(findeNaechste));

  const onKlick = (e: MapLayerMouseEvent) => {
    if (setzModus) {
      setBezug({ lon: e.lngLat.lng, lat: e.lngLat.lat, art: "gesetzt" });
      setSetzModus(false);
      setHinweis(null);
      return;
    }
    const toilette = e.features?.find((f) => f.layer.id === "toiletten");
    const flaeche = e.features?.find((f) => f.layer.id === "luecken-flaeche");
    setVorschlagRang(null);
    if (typeof toilette?.properties?.id === "number") {
      setRaumId(null);
      waehle(toilette.properties.id);
    } else if (flaeche) {
      setAusgewaehlt(null);
      setRaumId(String(flaeche.properties?.id));
      stufeFuer("mittel");
    } else {
      // Tippen ins Leere: Auswahl aufheben und mobil das Sheet einklappen
      setAusgewaehlt(null);
      setRaumId(null);
      stufeFuer("klein");
    }
  };

  // --- Darstellung --------------------------------------------------------------------------

  return (
    <div
      ref={huelle}
      className="blatt-karte relative flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row"
      style={
        hoehen
          ? ({ "--blatt-sicht": `${hoehen[stufe]}px`, "--blatt-klein": `${hoehen.klein}px` } as React.CSSProperties)
          : undefined
      }
    >
      {/* Mobil: Karte füllt alles, Bedienung als Bottom Sheet darüber. Ab md: Bedienung links. */}
      <MobilesBlatt
        stufe={stufe}
        onStufe={setStufe}
        hoehen={hoehen}
        inhaltRef={inhalt}
        container={huelle}
        titel="Suche und Filter"
        className="md:order-1 md:w-[23rem] md:shrink-0 md:border-r md:pl-[env(safe-area-inset-left)]"
      >
        <section aria-labelledby="finden-titel" className="space-y-3 px-5 pt-1 pb-4 md:pt-5">
          <h2 id="finden-titel" className="text-sm font-medium">
            Toilette in der Nähe finden
          </h2>
          <Button
            onClick={naechsteFinden}
            disabled={ortung === "laeuft"}
            className="h-11 w-full active:scale-[0.98] md:h-10"
          >
            <NavigationArrowIcon aria-hidden weight="fill" />
            Nächste Toilette finden
          </Button>
          <OrtSuche
            onOrt={(o) => {
              setBezug({ lon: o.lon, lat: o.lat, art: "suche", name: o.name });
              setHinweis(null);
              // Tastatur schließen und Karte freigeben
              (document.activeElement as HTMLElement | null)?.blur();
              karte.current?.flyTo({
                center: [o.lon, o.lat],
                zoom: 15,
                padding: rand(stufeFuer("klein")),
                duration: dauer(),
              });
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              onClick={() => orten()}
              disabled={ortung === "laeuft"}
              className="active:scale-[0.98] pointer-coarse:h-10"
            >
              {ortung === "laeuft" ? (
                <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <CrosshairIcon aria-hidden />
              )}
              Mein Standort
            </Button>
            <Button
              variant={setzModus ? "secondary" : "outline"}
              aria-pressed={setzModus}
              onClick={() => {
                if (!setzModus) stufeFuer("klein");
                setSetzModus((s) => !s);
              }}
              className="active:scale-[0.98] pointer-coarse:h-10"
            >
              <MapPinIcon aria-hidden />
              {setzModus ? "Abbrechen" : "Punkt setzen"}
            </Button>
          </div>

          <div aria-live="polite" className="space-y-2 empty:hidden">
            {setzModus && (
              <p className="text-muted-foreground text-xs">Auf die Karte tippen, um einen Punkt zu setzen.</p>
            )}
            {hinweis && <p className="text-xs leading-relaxed">{hinweis}</p>}
            {bezug && !setzModus && (
              <p className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
                <span>
                  Suche ab {bezugText(bezug)}
                  {bezug.art !== "standort" && ", Punkt verschiebbar"}
                </span>
                <button
                  type="button"
                  onClick={() => setBezug(null)}
                  className="hover:text-foreground inline-flex items-center gap-1 underline-offset-4 hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
                >
                  <XIcon aria-hidden className="size-3.5" />
                  Entfernen
                </button>
              </p>
            )}
          </div>
        </section>

        <div ref={details} className="empty:hidden max-md:order-first">
          {vorschlag && !auswahl && (
            <VorschlagKarte
              vorschlag={vorschlag}
              anzahl={vorschlaegeKat.length}
              kategorie={lueckenKat}
              onSchliessen={() => setVorschlagRang(null)}
            />
          )}
          {raum && !auswahl && !vorschlag && (
            <RaumKarte raum={raum} kategorie={lueckenKat} onSchliessen={() => setRaumId(null)} />
          )}
          {auswahl && (
            <ToiletteDetails
              key={auswahl.t.id}
              toilette={auswahl.t}
              zustand={auswahl.z}
              von={bezug}
              vonText={bezug ? bezugText(bezug) : null}
              onSchliessen={() => setAusgewaehlt(null)}
            />
          )}
        </div>

        <section aria-labelledby="naechste-titel" className="border-t px-5 py-4">
          <h2 id="naechste-titel" className="text-sm font-medium">
            In der Nähe von {bezug ? bezugText(bezug) : "der Kartenmitte"}
          </h2>
          {naechste.length === 0 ? (
            <div className="space-y-3 py-3 text-sm">
              <p className="text-muted-foreground">Keine Toilette passt zu allen gewählten Filtern.</p>
              <Button variant="outline" size="sm" onClick={() => setFilter(STANDARD_FILTER)}>
                Filter zurücksetzen
              </Button>
            </div>
          ) : (
            <ul className="-mx-2 mt-1">
              {naechste.map(({ t, z, m }) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => zeige(t)}
                    aria-current={t.id === ausgewaehlt ? "true" : undefined}
                    className="hover:bg-muted focus-visible:ring-ring/50 aria-[current=true]:bg-accent flex w-full items-start gap-3 rounded-md px-2 py-2 text-left outline-none pointer-coarse:py-2.5 focus-visible:ring-3"
                  >
                    <Zeichen art={z} className="mt-1.5" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm leading-snug">{t.standort ?? "Ohne Bezeichnung"}</span>
                      <span className="text-muted-foreground text-xs">{ZUSTAND_TEXT[z]}</span>
                    </span>
                    <span className="text-muted-foreground shrink-0 pt-0.5 text-xs tabular-nums">
                      {formatEntfernung(m)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="zeit-titel" className="space-y-2 border-t px-5 py-4">
          <Label id="zeit-titel" htmlFor="zeitpunkt" className="text-sm font-medium">
            Geöffnet am
          </Label>
          <div className="flex gap-2">
            <input
              id="zeitpunkt"
              type="datetime-local"
              className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/40 h-9 min-w-0 flex-1 rounded-md border px-2.5 text-sm pointer-coarse:h-11 tabular-nums outline-none focus-visible:ring-3"
              value={zeitpunkt ? alsInputWert(zeitpunkt) : ""}
              onChange={(e) => e.target.value && setZeitpunkt(new Date(e.target.value))}
            />
            <Button
              variant="outline"
              className="h-9 active:scale-[0.98] pointer-coarse:h-11"
              onClick={() => setZeitpunkt(null)}
              disabled={!gewaehlt}
            >
              Jetzt
            </Button>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Beliebigen Zeitpunkt wählen, etwa Sonntag 3 Uhr nachts. Feiertage in Berlin werden berücksichtigt.
          </p>
        </section>

        <section aria-labelledby="filter-titel" className="space-y-3 border-t px-5 py-4 pointer-coarse:space-y-1">
          <div className="flex items-center justify-between">
            <h2 id="filter-titel" className="text-sm font-medium">
              Filter
            </h2>
            {filterAktiv && (
              <button
                type="button"
                onClick={() => setFilter(STANDARD_FILTER)}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
              >
                <ArrowCounterClockwiseIcon aria-hidden className="size-3.5" />
                Zurücksetzen
              </button>
            )}
          </div>
          {(Object.keys(FILTER_TEXT) as (keyof Filter)[]).map((k) => (
            <div key={k} className="flex items-center justify-between gap-3">
              <Label htmlFor={`f-${k}`} className="flex-1 font-normal pointer-coarse:py-2">
                {FILTER_TEXT[k]}
              </Label>
              <Switch id={`f-${k}`} checked={filter[k]} onCheckedChange={(v) => setFilter((f) => ({ ...f, [k]: v }))} />
            </div>
          ))}
        </section>

        <LueckenPanel
          kategorie={lueckenKat}
          onKategorie={setLueckenKat}
          an={lueckenAn}
          onAn={lueckenSchalten}
          laedt={flaechenStatus === "laedt"}
          fehler={flaechenStatus === "fehler"}
          raum={raum}
          dunkel={dunkel}
          vorschlaege={vorschlaegeKat.length}
        />

        <section aria-labelledby="ergebnis-titel" aria-live="polite" className="space-y-3 border-t px-5 py-4">
          <h2 id="ergebnis-titel" className="text-sm">
            <span className="text-2xl font-semibold tabular-nums">{sichtbar.length}</span>
            <span className="text-muted-foreground"> von {toiletten.length} Standorten</span>
          </h2>
          <ul className="grid grid-cols-3 gap-2 text-xs">
            <Legende art="offen" anzahl={zaehler.offen} />
            <Legende art="geschlossen" anzahl={zaehler.geschlossen} />
            <Legende art="unklar" anzahl={zaehler.unklar} />
          </ul>
        </section>
      </MobilesBlatt>

      <div className="bg-muted absolute inset-0 md:relative md:inset-auto md:order-2 md:flex-1">
        <Map
          ref={karte}
          initialViewState={START}
          maxBounds={KARTENGRENZE}
          locale={KARTEN_TEXTE}
          minZoom={9}
          mapStyle={stil}
          // Worker als statische Datei, siehe scripts/copy-maplibre-worker.mjs
          workerUrl="/maplibre/maplibre-gl-worker.mjs"
          interactiveLayerIds={
            setzModus ? [] : lueckenAn && flaechen ? ["toiletten", "luecken-flaeche"] : ["toiletten"]
          }
          onClick={onKlick}
          onMouseMove={(e) => {
            // Tooltip nur mit Maus; Position direkt am Element setzen statt per State
            if (!lueckenAn || !window.matchMedia("(hover: hover)").matches) return;
            const f = e.features?.find((x) => x.layer.id === "luecken-flaeche");
            if (tooltip.current)
              tooltip.current.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
            const id = f ? String(f.properties?.id) : null;
            if (id !== (hoverRaum?.id ?? null))
              setHoverRaum(
                f && id
                  ? {
                      id,
                      name: f.properties?.name,
                      anteil: f.properties?.[`${lueckenKat}_anteil`],
                      bewohnt: f.properties?.bewohnt,
                    }
                  : null,
              );
          }}
          onMouseLeave={() => setHoverRaum(null)}
          onLoad={(e) => {
            // Quellenangabe ist beim Laden ausgeklappt; nach 5 Sekunden auf das "i" einklappen
            // (MapLibre klappt sie sonst erst bei der ersten Kartenbewegung ein)
            const container = e.target.getContainer();
            setTimeout(() => {
              const a = container.querySelector(".maplibregl-ctrl-attrib");
              a?.classList.remove("maplibregl-compact-show");
              a?.removeAttribute("open");
            }, 5000);
          }}
          onMoveStart={(e) => {
            // Mobil: Wer die Karte selbst verschiebt oder zoomt, will sie sehen, also Sheet einklappen.
            // Nur bei Gesten (originalEvent), nicht bei flyTo/fitBounds aus der App.
            if (e.originalEvent && istMobil()) setStufe("klein");
          }}
          onMoveEnd={(e) => setMitte({ lon: e.viewState.longitude, lat: e.viewState.latitude })}
          cursor={setzModus ? "crosshair" : "auto"}
          style={{ position: "absolute", inset: 0 }}
        >
          <NavigationControl position="top-right" showCompass={false} />
          {lueckenAn && flaechen && (
            <Source id="luecken" type="geojson" data={flaechen}>
              <Layer
                id="luecken-flaeche"
                beforeId="toiletten"
                type="fill"
                paint={{
                  "fill-color": [
                    "case",
                    ["!", ["get", "bewohnt"]],
                    LUECKEN_UNBEWOHNT[dunkel ? "dunkel" : "hell"],
                    [
                      "step",
                      ["get", `${lueckenKat}_anteil`],
                      lueckenFarben[0],
                      KLASSEN[0],
                      lueckenFarben[1],
                      KLASSEN[1],
                      lueckenFarben[2],
                      KLASSEN[2],
                      lueckenFarben[3],
                      KLASSEN[3],
                      lueckenFarben[4],
                    ],
                  ],
                  "fill-opacity": ["case", ["get", "bewohnt"], 0.62, 0.35],
                }}
              />
              <Layer
                id="luecken-grenze"
                beforeId="toiletten"
                type="line"
                paint={{ "line-color": dunkel ? "#0e1217" : "#ffffff", "line-width": 0.6, "line-opacity": 0.7 }}
              />
              <Layer
                id="luecken-auswahl"
                beforeId="toiletten"
                type="line"
                filter={["==", ["get", "id"], raumId ?? ""]}
                paint={{ "line-color": dunkel ? "#f3f4f6" : "#1b2130", "line-width": 2.5 }}
              />
            </Source>
          )}
          <Source id="toiletten" type="geojson" data={geojson}>
            <Layer
              id="toiletten"
              type="circle"
              paint={{
                // Form statt nur Farbe: gefüllt = offen, Ring = geschlossen, klein = unklar
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  10,
                  ["match", ["get", "zustand"], "unklar", 2.5, 4.5],
                  15,
                  ["match", ["get", "zustand"], "unklar", 5, 9],
                ],
                "circle-color": [
                  "match",
                  ["get", "zustand"],
                  "offen",
                  farben.offen,
                  "geschlossen",
                  farben.fuellungGeschlossen,
                  farben.unklar,
                ],
                "circle-stroke-color": [
                  "case",
                  ["get", "ausgewaehlt"],
                  farben.auswahl,
                  ["match", ["get", "zustand"], "geschlossen", farben.geschlossen, farben.rand],
                ],
                "circle-stroke-width": [
                  "case",
                  ["get", "ausgewaehlt"],
                  3,
                  ["match", ["get", "zustand"], "geschlossen", 2, 1],
                ],
              }}
            />
          </Source>

          {lueckenAn &&
            vorschlaegeKat.map((v) => (
              <Marker
                key={`${v.kategorie}-${v.rang}`}
                longitude={v.lon}
                latitude={v.lat}
                anchor="center"
                onClick={(e) => {
                  // sonst wählt der Klick zusätzlich den Planungsraum darunter
                  e.originalEvent.stopPropagation();
                  setAusgewaehlt(null);
                  setRaumId(null);
                  setVorschlagRang(v.rang);
                  // Ort sichtbar halten (mobil über dem Sheet), Zoom nur erhöhen, nicht verringern
                  karte.current?.flyTo({
                    center: [v.lon, v.lat],
                    zoom: Math.max(karte.current.getZoom(), 13),
                    padding: rand(stufeFuer("mittel")),
                    duration: dauer(),
                  });
                }}
              >
                <button
                  type="button"
                  aria-label={`Vorschlag ${v.rang}: neue Toilette bei ${v.raum}, erreicht rund ${v.gewinn.toLocaleString("de-DE")} Menschen`}
                  title={`Vorschlag ${v.rang}: +${v.gewinn.toLocaleString("de-DE")} Menschen in 500 m`}
                  aria-pressed={vorschlagRang === v.rang}
                  className="bg-foreground text-background ring-background aria-pressed:ring-primary focus-visible:ring-primary grid size-6 cursor-pointer place-items-center rounded-full text-[0.7rem] font-semibold tabular-nums shadow-md ring-2 outline-none aria-pressed:scale-125 motion-safe:transition-transform pointer-coarse:size-8 pointer-coarse:text-xs"
                >
                  {v.rang}
                </button>
              </Marker>
            ))}

          {bezug && (
            <Marker
              longitude={bezug.lon}
              latitude={bezug.lat}
              anchor={bezug.art === "standort" ? "center" : "bottom"}
              draggable={bezug.art !== "standort"}
              onDragEnd={(e) =>
                setBezug({
                  lon: e.lngLat.lng,
                  lat: e.lngLat.lat,
                  art: "gesetzt",
                })
              }
            >
              {bezug.art === "standort" ? (
                <span
                  role="img"
                  aria-label="Ihr Standort"
                  className="block size-4 rounded-full border-[3px] border-white bg-sky-600 shadow-[0_0_0_6px_rgb(2_132_199/0.25)]"
                />
              ) : (
                <MapPinIcon
                  role="img"
                  aria-label={bezug.art === "suche" ? `Suchergebnis: ${bezug.name}` : "Gesetzter Punkt"}
                  weight="fill"
                  className="text-foreground size-9 cursor-grab drop-shadow-[0_1px_1px_rgb(0_0_0/0.35)] active:cursor-grabbing"
                />
              )}
            </Marker>
          )}
        </Map>

        <div className="absolute top-2.5 left-2.5">
          <KartenartWahl art={kartenart} onWahl={setKartenart} />
        </div>

        <div
          ref={tooltip}
          aria-hidden
          className={`bg-popover text-popover-foreground pointer-events-none absolute top-0 left-0 z-10 rounded-md border px-2.5 py-1.5 text-xs shadow-sm ${hoverRaum ? "" : "hidden"}`}
        >
          {hoverRaum && (
            <>
              <span className="font-medium">{hoverRaum.name}</span>
              <span className="text-muted-foreground block tabular-nums">
                {hoverRaum.bewohnt
                  ? `${hoverRaum.anteil.toLocaleString("de-DE", { style: "percent" })} der Bewohner:innen weiter als 500 m`
                  : "kaum bewohnt"}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Legende({ art, anzahl }: { art: Zustand; anzahl: number }) {
  return (
    <li className="flex items-center gap-2">
      <Zeichen art={art} />
      <span>
        <span className="font-medium tabular-nums">{anzahl}</span>{" "}
        <span className="text-muted-foreground">{art === "unklar" ? "unklar" : ZUSTAND_TEXT[art]}</span>
      </span>
    </li>
  );
}
