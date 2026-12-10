import { describe, expect, it } from 'bun:test';
import { nextVersion } from '../src/version.ts';

describe('nextVersion', () => {
  it('bumps the minor version when a deal is added or removed', () => {
    expect(nextVersion('1.4.2', { added: 1, removed: 0 })).toBe('1.5.0');
    expect(nextVersion('1.4.2', { added: 0, removed: 2 })).toBe('1.5.0');
  });

  it('bumps the patch version for any other data change', () => {
    expect(nextVersion('1.4.2', { added: 0, removed: 0 })).toBe('1.4.3');
  });

  it('rejects a version that is not x.y.z', () => {
    expect(() => nextVersion('v1.4', { added: 0, removed: 0 })).toThrow(/1\.4/);
  });
});
