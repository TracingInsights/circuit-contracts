import { describe, expect, it } from 'bun:test';
import { mergeContracts, type MergeOptions } from '../src/merge.ts';
import type { CircuitInfo, Contract, ContractsFile, WikiRow } from '../src/types.ts';

const row = (grandPrix: string, circuit: string, ends: number, extra: Partial<WikiRow> = {}): WikiRow => ({
  grandPrix,
  circuit,
  ends,
  footnotes: [],
  source: { url: `https://f1.example/${ends}`, title: `${grandPrix} to ${ends}`, date: '1 May 2026' },
  ...extra
});

const deal = (id: string, grandPrix: string, circuit: string, expiry: number, extra: Partial<Contract> = {}): Contract => ({
  id,
  name: grandPrix,
  expiry,
  status: 'Standard',
  type: 'Permanent',
  lat: 1,
  lng: 2,
  notes: `Hand-written note for ${id}.`,
  wikipedia: { grandPrix, circuit },
  source: { url: `https://f1.example/${expiry}`, title: `${grandPrix} to ${expiry}`, date: '1 May 2026' },
  ...extra
});

const file = (contracts: Contract[]): ContractsFile => ({
  updated: '2026-02-01',
  source: 'test',
  licence: 'CC BY-SA 4.0',
  contracts
});

const lookups: Record<string, CircuitInfo> = {
  'Istanbul Park': { lat: 40.95, lng: 29.4, type: 'Permanent' },
  'Qiddiya Speed Park Track': { lat: 24.6, lng: 46.2, type: 'Street' }
};

const options = (extra: Partial<MergeOptions> = {}): MergeOptions => ({
  today: '2026-12-10',
  minRows: 1,
  maxChanges: 5,
  ignored: { 'Bahrain Grand Prix|Sepang International Circuit': 'one-off host' },
  lookupCircuit: async (title) => lookups[title] ?? null,
  ...extra
});

const base = [
  deal('nld', 'Dutch Grand Prix', 'Circuit Zandvoort', 2026, { status: 'Final Year' }),
  deal('bel', 'Belgian Grand Prix', 'Circuit de Spa-Francorchamps', 2031, { status: 'Rotation' }),
  deal('bhr', 'Bahrain Grand Prix', 'Bahrain International Circuit', 2036),
  deal('aut', 'Austrian Grand Prix', 'Red Bull Ring', 2041),
  deal('usa_mi', 'Miami Grand Prix', 'Miami International Autodrome', 2041)
];
const baseRows = [
  row('Dutch Grand Prix', 'Circuit Zandvoort', 2026),
  row('Bahrain Grand Prix', 'Sepang International Circuit', 2026),
  row('Belgian Grand Prix', 'Circuit de Spa-Francorchamps', 2031, {
    footnotes: ['The event will not be held in 2028 and 2030 under the rotational contract.']
  }),
  row('Bahrain Grand Prix', 'Bahrain International Circuit', 2036),
  row('Austrian Grand Prix', 'Red Bull Ring', 2041),
  row('Miami Grand Prix', 'Miami International Autodrome', 2041)
];

describe('mergeContracts', () => {
  it('changes nothing when Wikipedia agrees, and keeps the updated date', async () => {
    const result = await mergeContracts(file(base), baseRows, options());
    expect(result.changes).toEqual([]);
    expect(result.file).toEqual(file(base));
    expect(result.ignored).toHaveLength(1);
  });

  it('extends a deal: new year, note from the citation, Final Year → Standard, re-sorted', async () => {
    const rows = baseRows.map((r) =>
      r.grandPrix === 'Dutch Grand Prix'
        ? row('Dutch Grand Prix', 'Circuit Zandvoort', 2032, {
            source: { url: 'https://f1.example/nld', title: 'Zandvoort to 2032', date: '3 March 2026' }
          })
        : r
    );
    const result = await mergeContracts(file(base), rows, options());
    const nld = result.file.contracts.find((c) => c.id === 'nld')!;
    expect(nld.expiry).toBe(2032);
    expect(nld.status).toBe('Standard');
    expect(nld.notes).toBe('Deal extended to 2032 (announced 3 March 2026).');
    expect(nld.source?.url).toBe('https://f1.example/nld');
    expect(result.file.contracts.map((c) => c.id)).toEqual(['bel', 'nld', 'bhr', 'aut', 'usa_mi']);
    expect(result.file.updated).toBe('2026-12-10');
    expect(result.changes).toEqual(['Dutch Grand Prix: 2026 → 2032']);
  });

  it('adds a new deal with coordinates and type from the circuit lookup', async () => {
    const rows = [...baseRows, row('Turkish Grand Prix', 'Istanbul Park', 2031, { source: null })];
    const result = await mergeContracts(file(base), rows, options());
    const tur = result.file.contracts.find((c) => c.wikipedia.grandPrix === 'Turkish Grand Prix')!;
    expect(tur).toMatchObject({
      id: 'turkish',
      name: 'Turkish Grand Prix',
      expiry: 2031,
      status: 'New',
      type: 'Permanent',
      lat: 40.95,
      lng: 29.4,
      notes: 'New deal to 2031.',
      source: null
    });
    expect(result.changes).toEqual(['Turkish Grand Prix: new deal to 2031']);
  });

  it('moves a Grand Prix to its new circuit in place', async () => {
    const saudi = deal('sau', 'Saudi Arabian Grand Prix', 'Jeddah Corniche Circuit', 2030, { type: 'Street' });
    const rows = [...baseRows, row('Saudi Arabian Grand Prix', 'Qiddiya Speed Park Track', 2030)];
    const result = await mergeContracts(file([...base, saudi]), rows, options());
    const moved = result.file.contracts.filter((c) => c.wikipedia.grandPrix === 'Saudi Arabian Grand Prix');
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({
      id: 'sau',
      lat: 24.6,
      lng: 46.2,
      type: 'Street',
      wikipedia: { grandPrix: 'Saudi Arabian Grand Prix', circuit: 'Qiddiya Speed Park Track' },
      notes: 'Moves to Qiddiya Speed Park Track; the deal runs to 2030.'
    });
  });

  it('keeps a running deal Wikipedia stops listing, and drops an ended one', async () => {
    const withoutMiami = baseRows.filter((r) => r.grandPrix !== 'Miami Grand Prix');
    const kept = await mergeContracts(file(base), withoutMiami, options());
    expect(kept.file.contracts.map((c) => c.id)).toContain('usa_mi');
    expect(kept.warnings).toEqual(['Miami Grand Prix (usa_mi) is not on Wikipedia; kept until 2041 ends.']);

    const nextYear = await mergeContracts(file(base), baseRows, options({ today: '2027-01-05' }));
    expect(nextYear.file.contracts.map((c) => c.id)).not.toContain('nld');
    expect(nextYear.changes).toEqual(['Dutch Grand Prix: deal ended in 2026, removed']);
  });

  it('marks a deal as a rotation from its footnote', async () => {
    const plain = base.map((c) => (c.id === 'bel' ? { ...c, status: 'Standard' as const } : c));
    const result = await mergeContracts(file(plain), baseRows, options());
    expect(result.file.contracts.find((c) => c.id === 'bel')!.status).toBe('Rotation');
  });

  it('refuses too many changes at once unless forced', async () => {
    const rows = baseRows.map((r) => ({ ...r, ends: r.ends + 1 }));
    await expect(mergeContracts(file(base), rows, options({ maxChanges: 2 }))).rejects.toThrow(/changes/);
    const forced = await mergeContracts(file(base), rows, options({ maxChanges: 2, force: true }));
    expect(forced.changes).toHaveLength(5);
  });

  it('refuses implausible years, too few rows, duplicates and unknown circuits', async () => {
    const far = baseRows.map((r) => (r.grandPrix === 'Miami Grand Prix' ? { ...r, ends: 2099 } : r));
    await expect(mergeContracts(file(base), far, options())).rejects.toThrow(/2099/);
    await expect(mergeContracts(file(base), baseRows, options({ minRows: 20 }))).rejects.toThrow(/rows/);
    const twice = [...baseRows, row('Austrian Grand Prix', 'Red Bull Ring', 2041)];
    await expect(mergeContracts(file(base), twice, options())).rejects.toThrow(/twice/);
    const unknown = [...baseRows, row('Rwandan Grand Prix', 'Kigali Circuit', 2040)];
    await expect(mergeContracts(file(base), unknown, options())).rejects.toThrow(/Kigali Circuit/);
  });
});
