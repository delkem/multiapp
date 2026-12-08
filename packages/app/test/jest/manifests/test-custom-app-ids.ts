import {
  customAppIdFromManifestURL,
  generateCustomAppId,
  isCustomAppId,
} from '../../../manifests/custom-app-ids';

describe('custom app ids', () => {
  it('tells custom app ids from bundled app ids', () => {
    expect(isCustomAppId(1000001)).toBe(true);
    expect(isCustomAppId(1234567890)).toBe(true);
    expect(isCustomAppId(1000000)).toBe(false);
    expect(isCustomAppId(14)).toBe(false);
    expect(isCustomAppId('1000001')).toBe(false);
    expect(isCustomAppId(1000001.5)).toBe(false);
  });

  it('reads the id of a custom app manifest URL', () => {
    expect(customAppIdFromManifestURL('station-manifest://1000001')).toBe(1000001);
    expect(customAppIdFromManifestURL('station-manifest://14')).toBe(null);
    expect(customAppIdFromManifestURL('https://example.com/manifest.json')).toBe(null);
    expect(customAppIdFromManifestURL(undefined)).toBe(null);
  });

  it('generates random ids that are custom app ids and not taken', () => {
    const taken = new Set<number>();
    for (let i = 0; i < 100; i += 1) {
      const id = generateCustomAppId(candidate => taken.has(candidate));
      expect(isCustomAppId(id)).toBe(true);
      expect(id).toBeLessThan(2 ** 31);
      expect(taken.has(id)).toBe(false);
      taken.add(id);
    }
  });

  it('retries when an id is taken', () => {
    const values = [0.5, 0.5, 0.25];
    const random = () => values.shift()!;
    const first = generateCustomAppId(() => false, () => 0.5);
    expect(generateCustomAppId(id => id === first, random)).not.toBe(first);
  });
});
