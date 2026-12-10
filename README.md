# Circuit contracts

How long each Formula 1 Grand Prix is contracted to stay on the calendar, as
one JSON file. A GitHub Action reads the
["Contracted Grands Prix"](https://en.wikipedia.org/wiki/Formula_One#Contracted_Grands_Prix)
tables of English Wikipedia's *Formula One* article every Monday and commits
the changes. [TracingInsights](https://tracinginsights.com/f1/circuit-contracts/)
builds its circuit-contracts page from it.

## Files

| File | What it holds |
| --- | --- |
| [`data/contracts.json`](data/contracts.json) | Every deal: `id`, `name`, `expiry` (last season), `status` (`Final Year` / `Standard` / `New` / `Rotation`), `type` (`Permanent` / `Street`), `lat` / `lng`, `notes`, the Wikipedia row it comes from and the row's citation. `version` is the data version; `updated` is the date the deals last changed. |
| [`data/last-sync.json`](data/last-sync.json) | The last run: time, Wikipedia revision, rows read, changes. Rewritten every week on `main` (never released), so a `checkedAt` older than about two weeks means the sync has stopped. |

## Versions and releases

Every data change bumps `version` (semver: minor when a deal is added or
removed, patch for anything else; major by hand for a change to the file's
shape) and publishes the GitHub release `v<version>`, so jsDelivr's `@latest`
always points at the newest data. Consumers can compare `version` to ignore a
CDN copy that is older than the one they have.

```
https://raw.githubusercontent.com/TracingInsights/circuit-contracts/main/data/contracts.json   # origin
https://cdn.jsdelivr.net/gh/TracingInsights/circuit-contracts@latest/data/contracts.json       # newest release
https://cdn.jsdelivr.net/gh/TracingInsights/circuit-contracts@v1.0.0/data/contracts.json       # one release, immutable
https://cdn.statically.io/gh/TracingInsights/circuit-contracts/main/data/contracts.json
https://raw.githack.com/TracingInsights/circuit-contracts/main/data/contracts.json
```

## How the sync decides

- A deal is keyed by its Grand Prix article: a Grand Prix that changes circuit
  moves in place (new coordinates and type from the circuit's article).
- A new end year replaces the deal's notes with one built from the citation,
  and an extension turns `Final Year` into `Standard`. A rotation footnote sets
  `Rotation`. Names, coordinates and the notes of unchanged deals stay as they
  are.
- A new deal gets `New`, with coordinates from the circuit's Wikipedia
  article; with no coordinates the run fails instead.
- A deal is removed only after it has ended (its last season is before this
  year), never just because Wikipedia stopped listing it.
- The run fails and commits nothing when the section is missing, fewer than 15
  rows are read, a year is more than 25 years ahead, a Grand Prix is listed
  twice, or more than 5 deals change at once. After checking the changes on
  Wikipedia, rerun it from the Actions tab with **force**.
- Rows that are not a deal of their own (the 2026 Bahrain Grand Prix at
  Sepang) are ignored by name, with the reason, in `src/sync.ts`.

```sh
bun run sync            # dry run: print what would change
bun run sync --write    # write data/
bun test
```

No dependencies: Bun runs the TypeScript directly.

## Licence

- **Data** (`data/`): derived from Wikipedia, so it is under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit
  "Wikipedia contributors, *Formula One*" with a link to the article, and share
  changes under the same licence. The hand-written notes are released under
  the same licence.
- **Code**: [MIT](LICENSE).
