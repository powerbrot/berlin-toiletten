import type { KeyboardEvent } from "react";

/**
 * Tastatur für Gruppen aus role="radio"-Buttons wie bei echten Radiobuttons:
 * Tab springt in die Gruppe und wieder hinaus, Pfeiltasten (sowie Pos1/Ende) wählen innerhalb.
 * Dazu bekommt nur der gewählte Button tabIndex 0, alle anderen -1.
 */
export function radioTasten(e: KeyboardEvent<HTMLElement>) {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const i = radios.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const n = radios.length;
  const ziel =
    e.key === "ArrowRight" || e.key === "ArrowDown"
      ? (i + 1) % n
      : e.key === "ArrowLeft" || e.key === "ArrowUp"
        ? (i - 1 + n) % n
        : e.key === "Home"
          ? 0
          : e.key === "End"
            ? n - 1
            : null;
  if (ziel === null) return;
  e.preventDefault();
  radios[ziel].focus();
  radios[ziel].click();
}
