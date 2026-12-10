export type Status = 'Final Year' | 'Standard' | 'New' | 'Rotation';
export type CircuitType = 'Permanent' | 'Street';

export interface Source {
  url: string;
  title: string | null;
  date: string | null;
}

/** One row of Wikipedia's "Contracted Grands Prix" tables. */
export interface WikiRow {
  /** Grand Prix article title (the row's key). */
  grandPrix: string;
  /** Circuit article title. */
  circuit: string;
  /** Last season of the hosting contract. */
  ends: number;
  /** The row's footnotes as plain text (rotation years, a planned move…). */
  footnotes: string[];
  source: Source | null;
}

/** One deal in `data/contracts.json`. */
export interface Contract {
  id: string;
  name: string;
  expiry: number;
  status: Status;
  type: CircuitType;
  lat: number;
  lng: number;
  notes: string;
  wikipedia: { grandPrix: string; circuit: string };
  source: Source | null;
}

export interface ContractsFile {
  /** Data version (semver); the GitHub release `v<version>` carries this file. */
  version: string;
  /** Date (YYYY-MM-DD) the deals last changed; a check that changes nothing keeps it. */
  updated: string;
  source: string;
  licence: string;
  contracts: Contract[];
}

/** `data/last-sync.json`: written by every run, the sync's heartbeat. */
export interface LastSync {
  checkedAt: string;
  wikipediaRevision: number;
  rowsRead: number;
  changes: number;
}

/** What the sync needs to know about a circuit it has not seen. */
export interface CircuitInfo {
  lat: number;
  lng: number;
  type: CircuitType;
}
