# Öffentliche Toiletten in Berlin

Wo ist die nächste öffentliche Toilette, und hat sie jetzt geöffnet? Eine Karte auf Basis offener Daten des Landes Berlin.

**Zur Karte:** https://berliner-toiletten.pered.studio

Beitrag zum [Open-Data-Ideenwettbewerb Berlin 2026/27](https://www.berlin.de/moderne-verwaltung/e-government/open-data-wettbewerb-1730431.php).

> Funktionen: Karte mit drei Kartenarten, Filtern und frei wählbarem Zeitpunkt, Suche nach der nächsten Toilette (eigener Standort, Adresse oder gesetzter Punkt), Hell- und Dunkelmodus, eine Seite zur Datenqualität und die Analyse der Versorgungslücken mit Standortvorschlägen.
>
> Barrierefreiheit: komplett per Tastatur bedienbar, für Screenreader beschriftet, Status nicht nur über Farbe. Geprüft mit axe (WCAG 2.2 AA) und von Hand.

## Daten

| Datensatz | Herausgeber | Lizenz | Zugriff |
|---|---|---|---|
| [Öffentliche Toiletten – [WFS]](https://daten.berlin.de/datensaetze/offentliche-toiletten-wfs-ad2c0c24) | Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin | dl-de-zero-2.0 | WFS `https://gdi.berlin.de/services/wfs/toiletten`, Layer `toiletten:toiletten` |
| [Einwohnerinnen und Einwohner in Berlin in LOR-Planungsräumen](https://daten.berlin.de/datensaetze/einwohnerinnen-und-einwohner-in-berlin-in-lor-planungsraumen-am-31-12-2025) (Stand 31.12.2025) | Amt für Statistik Berlin-Brandenburg | CC BY | CSV in [`data/raw/`](data/raw/) |
| [Lebensweltlich orientierte Räume (LOR) (01.01.2021) – [WFS]](https://daten.berlin.de/datensaetze/lebensweltlich-orientierte-raume-lor-01-01-2021-wfs-34c86848) | Amt für Statistik Berlin-Brandenburg | CC BY 3.0 DE | WFS `https://gdi.berlin.de/services/wfs/lor_2021`, `npm run lor` |
| [Einwohnerdichte 2024 (Umweltatlas) – [WFS]](https://daten.berlin.de/datensaetze/einwohnerdichte-2024-umweltatlas-wfs-c085adc5) | Amt für Statistik Berlin-Brandenburg | CC BY 3.0 DE | WFS `https://gdi.berlin.de/services/wfs/ua_einwohnerdichte_2024`, `npm run einwohnerdichte` (nur bewohnte Blöcke) |

Weitere Quellen:

- Kartenart „Luftbild“: Digitale Orthophotos DOP20c Berlin-Brandenburg, © GeoBasis-DE/LGB, © Geoportal Berlin, WMS `https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms`, dl-de/by-2-0
- Kartenarten „Schlicht“ und „Stadtplan“: Kacheln von [OpenStreetMap](https://www.openstreetmap.org), © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, gemäß der [Nutzungsrichtlinie](https://operations.osmfoundation.org/policies/tiles/)
- Adresssuche: [Nominatim](https://nominatim.org) (nur beim Absenden, höchstens eine Anfrage pro Sekunde, gemäß [Nutzungsrichtlinie](https://operations.osmfoundation.org/policies/nominatim/))

### Wie die Daten in die App kommen

1. Die App lädt die Daten **einmal täglich** direkt vom WFS ([`src/lib/data/toiletten.ts`](src/lib/data/toiletten.ts), Next.js Cache Components mit `cacheLife("days")`).
2. Ist der Dienst nicht erreichbar, nimmt sie den eingecheckten **Rohstand** aus [`data/raw/`](data/raw/).
3. Den Rohstand aktualisiere ich bei Bedarf mit `npm run snapshot`.

### Aufbereitung

- **Öffnungszeiten** ([`oeffnungszeiten.ts`](src/lib/data/oeffnungszeiten.ts)): Im Original stehen 105 verschiedene Freitext-Schreibweisen. Ich übersetze sie in die [OpenStreetMap-Syntax `opening_hours`](https://wiki.openstreetmap.org/wiki/Key:opening_hours) und vergeben einen Status:
  - `rund_um_die_uhr`
  - `feste_zeiten`
  - `bedingt`: hängt von etwas anderem ab, etwa „während der Öffnungszeiten des Friedhofs“
  - `unbekannt`: keine Angabe
  - `nicht_auswertbar`

  Was nicht eindeutig ist, wird nicht geraten. Belegte Ergänzungen von Hand gehören in [`data/manual/oeffnungszeiten_overrides.json`](data/manual/oeffnungszeiten_overrides.json). Ob eine Toilette zu einem Zeitpunkt geöffnet ist, berechnet die Bibliothek [opening_hours](https://github.com/opening-hours/opening_hours.js), inklusive Berliner Feiertage.
- **Typ:** Pissoirs und Veranstaltungstoiletten werden markiert, damit sie nicht als vollwertige Toilette zählen.
- **Werte vereinheitlichen:** ja/nein-Felder angleichen, das Entgelt als Zahl, uneinheitliche Schreibweisen korrigieren ([`aufbereitung.ts`](src/lib/data/aufbereitung.ts)).
- **Datenqualität:** Die Seite `/daten` zeigt, wie vollständig die Felder befüllt sind und welche Auffälligkeiten es gibt.

### Versorgungslücken

[`src/lib/analyse/versorgung.ts`](src/lib/analyse/versorgung.ts), gerechnet mit `npm run versorgung`:

1. **Wo Menschen wohnen:** In jeden bewohnten Block der Einwohnerdichte kommen Punkte im Abstand von 50 m, auf die seine Einwohner:innen verteilt werden. Wald, Wasser und Gewerbe zählen so nicht mit. Je Planungsraum wird auf die amtliche Einwohnerzahl hochgerechnet.
2. **Entfernung:** Luftlinie von jedem Punkt zur nächsten passenden Toilette (alle, barrierefrei, rund um die Uhr, kostenlos). Pissoirs und Veranstaltungstoiletten zählen nicht.
3. **Ergebnis je Planungsraum:** Einwohner:innen weiter als 500 m, ihr Anteil und die mittlere Entfernung.
4. **Standortvorschläge:** Schritt für Schritt die 100-m-Zelle, in der eine neue Toilette die meisten bisher unversorgten Menschen in 500 m erreicht (gierige Maximalabdeckung).

Ergebnisse: [`data/derived/versorgung.json`](data/derived/versorgung.json) für die Datenseite, [`public/daten/`](public/daten/) für die Karte. Grenzen: Luftlinie statt Fußweg, nur Bewohner:innen (keine Pendler:innen oder Besucher:innen), 500 m als eigene Annahme.

## Entwicklung

Benötigt Node.js 22 oder neuer.

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # Tests (Vitest), u. a. alle Öffnungszeiten des Datensatzes gegen opening_hours geprüft
npm run snapshot   # Rohstand in data/raw/ aktualisieren
npm run versorgung # Versorgungsanalyse neu rechnen
npm run build
```

Aufbau: Next.js 16 (App Router, Cache Components), shadcn/ui, MapLibre GL über react-map-gl. Gehostet auf Vercel.

## Lizenz

- Code: MIT, siehe [LICENSE](LICENSE)
- Texte und aufbereitete Daten: CC BY 4.0
- Quelldaten: Toiletten dl-de-zero-2.0, Land Berlin; Einwohner, LOR und Einwohnerdichte CC BY, Amt für Statistik Berlin-Brandenburg
- Verwendete Bibliotheken unter ihren eigenen Lizenzen, u. a. opening_hours (LGPL-3.0), MapLibre GL (BSD-3-Clause)
