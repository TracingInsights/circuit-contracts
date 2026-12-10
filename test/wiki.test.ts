import { describe, expect, it } from 'bun:test';
import { contractsSection, parseContractRows } from '../src/wiki.ts';
import { ARTICLE_WIKITEXT } from './fixtures.ts';

describe('contractsSection', () => {
  it('returns the section up to the next heading', () => {
    const section = contractsSection(ARTICLE_WIKITEXT)!;
    expect(section).toContain('Abu Dhabi Grand Prix');
    expect(section).not.toContain('Monaco Grand Prix');
  });

  it('returns null when the heading is gone', () => {
    expect(contractsSection('==Grands Prix==\nNo table.')).toBeNull();
  });
});

describe('parseContractRows', () => {
  const rows = parseContractRows(contractsSection(ARTICLE_WIKITEXT)!);

  it('reads every row of both tables, in page order', () => {
    expect(rows.map((r) => [r.grandPrix, r.circuit, r.ends])).toEqual([
      ['Abu Dhabi Grand Prix', 'Yas Marina Circuit', 2030],
      ['Bahrain Grand Prix', 'Sepang International Circuit', 2026],
      ['Belgian Grand Prix', 'Circuit de Spa-Francorchamps', 2031],
      ['Las Vegas Grand Prix', 'Las Vegas Strip Circuit', 2037],
      ['Bahrain Grand Prix', 'Bahrain International Circuit', 2036],
      ['Saudi Arabian Grand Prix', 'Jeddah Corniche Circuit', 2030],
      ['Turkish Grand Prix', 'Istanbul Park', 2031]
    ]);
  });

  it('keeps footnotes as plain text, from any of the first three cells', () => {
    expect(rows[1].footnotes).toEqual(['Moved to Sepang in 2026.']);
    expect(rows[2].footnotes).toEqual([
      'The event will not be held in 2028 and 2030 under the rotational contract.'
    ]);
    expect(rows[5].footnotes).toEqual([
      'The event will move to a purpose built city track in 2028.'
    ]);
    expect(rows[0].footnotes).toEqual([]);
  });

  it('reads the first citation, also across line breaks', () => {
    expect(rows[0].source).toEqual({
      url: 'https://www.formula1.com/abu-dhabi',
      title: 'Abu Dhabi until 2030',
      date: '9 December 2021'
    });
    expect(rows[3].source).toEqual({
      url: 'https://www.formula1.com/las-vegas',
      title: 'Las Vegas through 2037',
      date: '4 June 2026'
    });
    expect(rows[4].source).toBeNull();
  });
});
