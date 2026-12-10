/**
 * Parser for the "Contracted Grands Prix" tables of English Wikipedia's
 * "Formula One" article: one row per Grand Prix with its circuit, the year the
 * hosting contract ends, the row's footnote text and its first citation.
 */
import type { WikiRow } from './types.ts';

export const ARTICLE = 'Formula One';
export const CONTRACTS_HEADING = 'Contracted Grands Prix';

/** The text under `=== Contracted Grands Prix ===`, up to the next heading. */
export function contractsSection(wikitext: string): string | null {
  const lines = wikitext.split('\n');
  const start = lines.findIndex(
    (line) => /^(=+)\s*(.*?)\s*\1\s*$/.exec(line)?.[2] === CONTRACTS_HEADING
  );
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && /^=+[^=]/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

/** Every `{{name …}}` template (nested templates included), in order. */
function templates(text: string, name: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const open = new RegExp(`\\{\\{\\s*${name}\\s*[|}]`, 'gi');
  for (let m = open.exec(text); m; m = open.exec(text)) {
    let depth = 0;
    let i = m.index;
    for (; i < text.length; i++) {
      if (text.startsWith('{{', i)) {
        depth++;
        i++;
      } else if (text.startsWith('}}', i)) {
        depth--;
        i++;
        if (depth === 0) break;
      }
    }
    out.push({ start: m.index, end: i + 1 });
    open.lastIndex = i + 1;
  }
  return out;
}

const dropRefs = (text: string): string =>
  text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '');

function dropTemplates(text: string, name: string): string {
  let out = text;
  for (const t of templates(text, name).reverse())
    out = out.slice(0, t.start) + out.slice(t.end);
  return out;
}

/** Plain text of a wikitext fragment: links to their label, templates gone. */
function plain(text: string): string {
  let out = text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  // {{F1|2026}} → 2026; other templates go.
  out = out.replace(/\{\{\s*F1\s*\|\s*(\d{4})[^{}]*\}\}/gi, '$1');
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/\{\{[^{}]*\}\}/g, '');
  }
  return out.replace(/'''?/g, '').replace(/\s+/g, ' ').trim();
}

/** The footnotes (`{{efn|…}}`) of a fragment as plain text. */
function footnotes(text: string): string[] {
  return templates(text, 'efn').map((t) =>
    plain(
      dropRefs(text.slice(t.start, t.end)).replace(/^\{\{\s*efn\s*\|?|\}\}$/gi, '')
    )
  );
}

/** The cells of one table row: `|` lines, `||` splits, attributes dropped. */
function rowCells(row: string): string[] {
  const cells: string[] = [];
  for (const line of row.split('\n')) {
    if (line.startsWith('|') && !/^\|[-}+]/.test(line)) {
      for (const part of line.slice(1).split('||'))
        // `nowrap="" |[[…]]`: a cell attribute ends at the first lone `|`.
        cells.push(part.replace(/^\s*(?:[\w-]+\s*=\s*(?:"[^"]*"|\S+)\s*)+\|(?!\|)/, ''));
    } else if (cells.length && !line.startsWith('!')) {
      cells[cells.length - 1] += `\n${line}`;
    }
  }
  return cells;
}

const firstLink = (cell: string): string | null =>
  /\[\[([^\]|#]+)/.exec(cell)?.[1].trim() ?? null;

function citeField(row: string, field: string): string | null {
  return new RegExp(`\\|\\s*${field}\\s*=\\s*([^|}]+)`).exec(row)?.[1].trim() || null;
}

/** Every Grand Prix row of the section's tables, in page order. */
export function parseContractRows(section: string): WikiRow[] {
  const rows: WikiRow[] = [];
  for (const table of section.match(/^\{\|[\s\S]*?^\|\}/gm) ?? []) {
    for (const raw of table.split(/\n\|-[^\n]*/).slice(1)) {
      const cells = rowCells(raw);
      if (cells.length < 3) continue;
      const [gpCell, circuitCell, endsCell] = cells.map((c) =>
        dropTemplates(dropRefs(c), 'efn')
      );
      const grandPrix = firstLink(gpCell);
      const circuit = firstLink(circuitCell);
      const ends = /\b(?:19|20)\d{2}\b/.exec(endsCell)?.[0];
      if (!grandPrix || !circuit || !ends) continue;
      const url = citeField(raw, 'url');
      rows.push({
        grandPrix,
        circuit,
        ends: Number(ends),
        footnotes: cells.slice(0, 3).flatMap(footnotes),
        source: url
          ? { url, title: citeField(raw, 'title'), date: citeField(raw, 'date') }
          : null
      });
    }
  }
  return rows;
}
