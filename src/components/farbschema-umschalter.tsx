"use client";

import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useSyncExternalStore } from "react";

import { aboFarbschema, istDunkel, waehleDunkel } from "@/lib/farbschema";
import { radioTasten } from "@/lib/radiogruppe";

const OPTIONEN = [
  { dunkel: false, text: "Hell", icon: <SunIcon aria-hidden /> },
  { dunkel: true, text: "Dunkel", icon: <MoonIcon aria-hidden /> },
];

/** Zeigt das aktive Farbschema; ohne eigene Wahl ist das die Systemeinstellung. */
export function FarbschemaUmschalter() {
  const dunkel = useSyncExternalStore(aboFarbschema, istDunkel, () => false);

  return (
    <div
      role="radiogroup"
      aria-label="Farbschema"
      onKeyDown={radioTasten}
      className="bg-muted inline-flex rounded-md p-0.5"
    >
      {OPTIONEN.map((o) => (
        <button
          key={o.text}
          type="button"
          role="radio"
          aria-checked={dunkel === o.dunkel}
          tabIndex={dunkel === o.dunkel ? 0 : -1}
          aria-label={o.text}
          title={o.text}
          onClick={() => waehleDunkel(o.dunkel)}
          className="text-muted-foreground hover:text-foreground aria-checked:bg-background aria-checked:text-foreground focus-visible:ring-ring/50 grid size-7 place-items-center pointer-coarse:size-9 rounded-[calc(var(--radius)-2px)] outline-none focus-visible:ring-3 aria-checked:shadow-sm [&>svg]:size-4"
        >
          {o.icon}
        </button>
      ))}
    </div>
  );
}
