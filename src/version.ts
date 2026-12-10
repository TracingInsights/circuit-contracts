/**
 * Data version (semver), bumped by the sync whenever `data/contracts.json`
 * changes and published as the GitHub release `v<version>`, so jsDelivr's
 * `@latest` serves the newest data. Minor = a deal added or removed; patch =
 * any other change (a year, notes, a citation, a status). Major is for a
 * change to the file's shape, by hand.
 */
export function nextVersion(current: string, delta: { added: number; removed: number }): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
  if (!m) throw new Error(`Version "${current}" is not x.y.z.`);
  const [major, minor, patch] = m.slice(1).map(Number);
  return delta.added || delta.removed ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}
