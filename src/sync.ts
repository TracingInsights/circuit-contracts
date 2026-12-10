/**
 * Weekly sync: read Wikipedia's "Contracted Grands Prix" tables and apply them
 * to `data/contracts.json` (src/merge.ts has the rules).
 *
 *   bun run sync              # dry run: print what would change
 *   bun run sync --write      # write data/contracts.json + data/last-sync.json
 *   bun run sync --write --force   # accept more than MAX_CHANGES changes
 *
 * `data/last-sync.json` is rewritten on every `--write` run, changed or not:
 * it tells consumers the sync is alive, and its weekly commit keeps GitHub
 * from disabling the schedule (60 days without activity in a public repo).
 *
 * Exit 0 = done (changed or not), 1 = fetch failed or a guard stopped the run
 * (nothing written). In GitHub Actions the change list goes to the job
 * summary, and `changes=<n>`, `summary` and `version` to the step outputs.
 * A data change bumps `version` (src/version.ts); the workflow then publishes
 * the GitHub release `v<version>` (jsDelivr `@latest`).
 */
import { appendFileSync } from 'node:fs';
import { mergeContracts } from './merge.ts';
import { nextVersion } from './version.ts';
import { fetchArticle, lookupCircuit } from './mediawiki.ts';
import type { ContractsFile, LastSync } from './types.ts';
import { ARTICLE, contractsSection, parseContractRows } from './wiki.ts';

const CONTRACTS = 'data/contracts.json';
const LAST_SYNC = 'data/last-sync.json';
/** The tables list about 27 deals; fewer than this means they changed shape. */
const MIN_ROWS = 15;
const MAX_CHANGES = 5;

/** Rows that are not a deal of their own, keyed "<Grand Prix>|<circuit>". */
const IGNORED: Record<string, string> = {
  'Bahrain Grand Prix|Sepang International Circuit':
    "One-off host of the 2026 Bahrain Grand Prix (Iran war); Bahrain's own deal is the Bahrain International Circuit row."
};

const args = new Set(process.argv.slice(2));
const write = args.has('--write');
const force = args.has('--force') || process.env.FORCE === 'true';

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

async function main(): Promise<void> {
  const { revid, wikitext } = await fetchArticle(ARTICLE);
  const section = contractsSection(wikitext);
  if (section === null) throw new Error(`No "Contracted Grands Prix" section in revision ${revid}.`);
  const rows = parseContractRows(section);

  const current = (await Bun.file(CONTRACTS).json()) as ContractsFile;
  const now = new Date();
  const result = await mergeContracts(current, rows, {
    today: now.toISOString().slice(0, 10),
    minRows: MIN_ROWS,
    maxChanges: MAX_CHANGES,
    force,
    ignored: IGNORED,
    lookupCircuit
  });

  const lines = [
    `Wikipedia revision [${revid}](https://en.wikipedia.org/w/index.php?oldid=${revid}#Contracted_Grands_Prix): ${rows.length} rows, ${result.file.contracts.length} deals.`,
    '',
    ...(result.changes.length ? result.changes.map((c) => `- ${c}`) : ['No contract changes.']),
    ...result.minor.map((c) => `- (minor) ${c}`),
    ...result.warnings.map((w) => `- ⚠️ ${w}`),
    ...result.ignored.map(({ row, reason }) => `- (ignored) ${row.grandPrix} at ${row.circuit}: ${reason}`)
  ];
  console.log(lines.join('\n'));

  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Circuit contracts sync\n\n${lines.join('\n')}\n`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `changes=${result.changes.length + result.minor.length}\nsummary=${[...result.changes, ...result.minor].join('; ')}\n`
    );

  const dataChanged = result.changes.length + result.minor.length > 0;
  if (dataChanged) {
    const before = new Set(current.contracts.map((c) => c.id));
    const after = new Set(result.file.contracts.map((c) => c.id));
    result.file.version = nextVersion(current.version, {
      added: [...after].filter((id) => !before.has(id)).length,
      removed: [...before].filter((id) => !after.has(id)).length
    });
  }
  console.log(`Data version ${result.file.version}${dataChanged ? ` (was ${current.version})` : ''}.`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${result.file.version}\n`);

  if (!write) return;
  if (dataChanged) await Bun.write(CONTRACTS, json(result.file));
  const heartbeat: LastSync = {
    checkedAt: now.toISOString().replace(/\.\d+Z$/, 'Z'),
    wikipediaRevision: revid,
    rowsRead: rows.length,
    changes: result.changes.length + result.minor.length
  };
  await Bun.write(LAST_SYNC, json(heartbeat));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
