/**
 * Applies Wikipedia's "Contracted Grands Prix" rows to `data/contracts.json`.
 *
 * - A deal is keyed by its Grand Prix article, so a Grand Prix that changes
 *   circuit moves in place. A row that is not a deal of its own (a one-off
 *   host) goes in `ignored`, keyed "<Grand Prix>|<circuit>", with the reason.
 * - A changed year rewrites the deal's notes from its citation (the old note
 *   would be wrong) and turns "Final Year" into "Standard" on an extension. A
 *   rotation footnote makes it "Rotation". Names, coordinates and the
 *   hand-written notes of unchanged deals are never touched.
 * - A new deal gets "New", and its coordinates and type from the circuit
 *   article (`lookupCircuit`); without coordinates the run fails.
 * - A deal leaves only when it has ended (expiry before this year), never just
 *   because Wikipedia stopped listing it: one bad edit cannot delete deals.
 * - Guards fail the run, so nothing is committed: too few rows, a year outside
 *   this year + 25, two rows for one Grand Prix, more than `maxChanges`
 *   changes (unless `force`).
 */
import type { CircuitInfo, Contract, ContractsFile, WikiRow } from './types.ts';

export interface MergeOptions {
  /** UTC date, YYYY-MM-DD. */
  today: string;
  minRows: number;
  maxChanges: number;
  force?: boolean;
  ignored: Readonly<Record<string, string>>;
  lookupCircuit: (title: string) => Promise<CircuitInfo | null>;
}

export interface MergeResult {
  file: ContractsFile;
  /** Year changes, new deals, moves and removals (the guarded kind). */
  changes: string[];
  /** Citation or status updates on an otherwise unchanged deal. */
  minor: string[];
  warnings: string[];
  ignored: { row: WikiRow; reason: string }[];
}

const MAX_YEARS_AHEAD = 25;

const announced = (row: WikiRow): string =>
  row.source?.date ? ` (announced ${row.source.date})` : '';

function newId(grandPrix: string, taken: Set<string>): string {
  const stem =
    grandPrix
      .replace(/\s+Grand Prix$/i, '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'gp';
  let id = stem;
  for (let n = 2; taken.has(id); n++) id = `${stem}_${n}`;
  return id;
}

const sameSource = (a: Contract['source'], b: WikiRow['source']): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export async function mergeContracts(
  current: ContractsFile,
  rows: readonly WikiRow[],
  options: MergeOptions
): Promise<MergeResult> {
  const year = Number(options.today.slice(0, 4));
  const changes: string[] = [];
  const minor: string[] = [];
  const warnings: string[] = [];
  const ignored: MergeResult['ignored'] = [];

  if (rows.length < options.minRows)
    throw new Error(`Only ${rows.length} rows read (at least ${options.minRows} expected): the table changed shape.`);

  const byGrandPrix = new Map<string, WikiRow>();
  for (const row of rows) {
    const reason = options.ignored[`${row.grandPrix}|${row.circuit}`];
    if (reason) {
      ignored.push({ row, reason });
      continue;
    }
    if (byGrandPrix.has(row.grandPrix))
      throw new Error(`${row.grandPrix} is listed twice: add the extra row to the ignore list or fix the merge.`);
    if (row.ends < 1950 || row.ends > year + MAX_YEARS_AHEAD)
      throw new Error(`${row.grandPrix}: contract end ${row.ends} is implausible.`);
    byGrandPrix.set(row.grandPrix, row);
  }

  const taken = new Set(current.contracts.map((c) => c.id));
  const out: Contract[] = [];
  for (const deal of current.contracts) {
    const row = byGrandPrix.get(deal.wikipedia.grandPrix);
    byGrandPrix.delete(deal.wikipedia.grandPrix);
    const expiry = row?.ends ?? deal.expiry;
    if (expiry < year) {
      changes.push(`${deal.name}: deal ended in ${expiry}, removed`);
      continue;
    }
    if (!row) {
      warnings.push(`${deal.name} (${deal.id}) is not on Wikipedia; kept until ${deal.expiry} ends.`);
      out.push(deal);
      continue;
    }
    const next: Contract = { ...deal, wikipedia: { ...deal.wikipedia } };
    if (row.circuit !== deal.wikipedia.circuit) {
      const info = await options.lookupCircuit(row.circuit);
      if (!info) throw new Error(`${deal.name} moved to ${row.circuit}, which has no coordinates on Wikipedia.`);
      Object.assign(next, info);
      next.wikipedia.circuit = row.circuit;
      next.notes = `Moves to ${row.circuit}; the deal runs to ${row.ends}.`;
      changes.push(`${deal.name}: moves to ${row.circuit}`);
    }
    if (row.ends !== deal.expiry) {
      next.expiry = row.ends;
      next.notes =
        row.ends > deal.expiry
          ? `Deal extended to ${row.ends}${announced(row)}.`
          : `Deal now ends in ${row.ends}${announced(row)}.`;
      if (next.status === 'Final Year' && row.ends > deal.expiry) next.status = 'Standard';
      changes.push(`${deal.name}: ${deal.expiry} → ${row.ends}`);
    }
    if (next.status !== 'Rotation' && row.footnotes.some((f) => /rotat/i.test(f))) {
      next.status = 'Rotation';
      minor.push(`${deal.name}: now on a rotation`);
    }
    if (!sameSource(deal.source, row.source)) {
      next.source = row.source;
      minor.push(`${deal.name}: citation updated`);
    }
    out.push(next);
  }

  for (const row of byGrandPrix.values()) {
    if (row.ends < year) continue;
    const info = await options.lookupCircuit(row.circuit);
    if (!info) throw new Error(`New deal ${row.grandPrix} at ${row.circuit}: no coordinates on Wikipedia.`);
    const id = newId(row.grandPrix, taken);
    taken.add(id);
    out.push({
      id,
      name: row.grandPrix,
      expiry: row.ends,
      status: row.footnotes.some((f) => /rotat/i.test(f)) ? 'Rotation' : 'New',
      ...info,
      notes: `New deal to ${row.ends}${announced(row)}.`,
      wikipedia: { grandPrix: row.grandPrix, circuit: row.circuit },
      source: row.source
    });
    changes.push(`${row.grandPrix}: new deal to ${row.ends}`);
  }

  if (changes.length > options.maxChanges && !options.force)
    throw new Error(
      `${changes.length} changes in one run (limit ${options.maxChanges}): check them, then rerun with force.\n- ${changes.join('\n- ')}`
    );

  // Stable: deals with the same year keep their order (Austria before Miami).
  out.sort((a, b) => a.expiry - b.expiry);
  const changed = changes.length > 0 || minor.length > 0;
  return {
    file: { ...current, updated: changed ? options.today : current.updated, contracts: out },
    changes,
    minor,
    warnings,
    ignored
  };
}
