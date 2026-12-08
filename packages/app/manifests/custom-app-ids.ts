/**
 * Custom app ids (pure, no Electron / IO).
 *
 * Custom apps share the `station-manifest://<id>` URL scheme with the bundled
 * apps; ids above `CUSTOM_APP_MIN_ID` are custom apps.
 *
 * Ids used to be sequential (1000001, 1000002...) per computer, so two computers
 * gave the same id to different apps. New ids are random in a range of their own,
 * so apps made on different computers can be synced without clashing.
 */

/** Ids strictly above this value are custom apps */
export const CUSTOM_APP_MIN_ID = 1000000;

// random ids stay below 2^31 so they fit anywhere an integer id is expected
const RANDOM_ID_MIN = 1000000000;
const RANDOM_ID_RANGE = 1000000000;

export const isCustomAppId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > CUSTOM_APP_MIN_ID;

/** The custom app id a manifest URL points to, or null when it is not a custom app */
export const customAppIdFromManifestURL = (manifestURL: unknown): number | null => {
  if (typeof manifestURL !== 'string') return null;
  const match = manifestURL.match(/^station-manifest:\/\/(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  return isCustomAppId(id) ? id : null;
};

/** A new random custom app id that `isTaken` does not reject */
export const generateCustomAppId = (
  isTaken: (id: number) => boolean,
  random: () => number = Math.random
): number => {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const id = RANDOM_ID_MIN + Math.floor(random() * RANDOM_ID_RANGE);
    if (!isTaken(id)) return id;
  }
  throw new Error('Could not find a free custom app id');
};
