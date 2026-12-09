"use client";

import { CircleNotchIcon, MagnifyingGlassIcon, MapPinSimpleIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { sucheOrt, type Ort } from "@/lib/ortssuche";

type Zustand =
  | { art: "leer" }
  | { art: "laeuft" }
  | { art: "treffer"; orte: Ort[] }
  | { art: "keine" }
  | { art: "fehler"; text: string };

export function OrtSuche({ onOrt }: { onOrt: (o: Ort) => void }) {
  const [text, setText] = useState("");
  const [zustand, setZustand] = useState<Zustand>({ art: "leer" });
  const abbruch = useRef<AbortController | null>(null);

  const suche = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (q.length < 3) return;
    abbruch.current?.abort();
    abbruch.current = new AbortController();
    setZustand({ art: "laeuft" });
    try {
      const orte = await sucheOrt(q, abbruch.current.signal);
      if (orte.length === 1) {
        onOrt(orte[0]);
        setZustand({ art: "leer" });
      } else {
        setZustand(orte.length ? { art: "treffer", orte } : { art: "keine" });
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setZustand({ art: "fehler", text: "Die Suche ist gerade nicht erreichbar. Bitte später erneut versuchen." });
    }
  };

  return (
    <div className="space-y-2">
      <form role="search" onSubmit={suche} className="flex gap-2">
        <label htmlFor="ortssuche" className="sr-only">
          Adresse oder Ort in Berlin
        </label>
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <input
            id="ortssuche"
            type="search"
            enterKeyHint="search"
            autoComplete="street-address"
            placeholder="Adresse oder Ort in Berlin"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="border-input bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-full rounded-md border pointer-coarse:h-11 pr-2.5 pl-8 text-sm outline-none focus-visible:ring-3"
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          className="h-9 pointer-coarse:h-11"
          disabled={text.trim().length < 3 || zustand.art === "laeuft"}
        >
          {zustand.art === "laeuft" ? <CircleNotchIcon aria-hidden className="motion-safe:animate-spin" /> : null}
          Suchen
        </Button>
      </form>

      <div aria-live="polite">
        {zustand.art === "treffer" && (
          <ul className="-mx-1 rounded-md border p-1">
            {zustand.orte.map((o) => (
              <li key={`${o.lon},${o.lat}`}>
                <button
                  type="button"
                  onClick={() => {
                    onOrt(o);
                    setZustand({ art: "leer" });
                  }}
                  className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-start gap-2 rounded px-2 py-1.5 text-left pointer-coarse:py-2.5 outline-none focus-visible:ring-3"
                >
                  <MapPinSimpleIcon aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm leading-snug">{o.name}</span>
                    {o.detail && <span className="text-muted-foreground block truncate text-xs">{o.detail}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {zustand.art === "keine" && <p className="text-muted-foreground text-xs">Kein Ort in Berlin gefunden.</p>}
        {zustand.art === "fehler" && <p className="text-destructive text-xs">{zustand.text}</p>}
      </div>
    </div>
  );
}
