/**
 * Settings sync: pure snapshot logic (no Electron / IO).
 *
 * A snapshot holds the user's *configuration* (apps, dock + dividers, favorites,
 * per-app settings, account emails, a few general preferences, and the
 * definitions of the custom apps in use) so it can be moved
 * between computers. It deliberately excludes:
 *  - OAuth access/refresh tokens and website logins (cookies): secrets, and cookies
 *    are encrypted per machine anyway
 *  - open non-home tabs, detached windows, usage stats, password managers
 *  - machine-specific settings (download folder, launch at startup)
 *
 * All functions take/return plain JS objects (i.e. `immutableState.toJS()` shapes
 * of the persisted redux slices).
 */
import { createHash } from 'crypto';
import { customAppIdFromManifestURL, generateCustomAppId, isCustomAppId } from '../../manifests/custom-app-ids';
import { validatePrivateApplicationRequest } from '../../manifests/validate-private';
import { BxAppManifest } from '../applications/manifest-provider/bxAppManifest';
import { isDividerItem } from '../dock/dividers';

export const SNAPSHOT_FORMAT = 1;
export const SNAPSHOT_FILE_NAME = 'multiapp-settings.json';

type Dict<T = any> = Record<string, T>;

/** A custom app definition, as stored in `private-manifests.json` */
export type CustomAppManifest = BxAppManifest & { id: number };

export interface SnapshotData {
  applications: Dict,
  homeTabs: Dict,
  dock: string[],
  favorites: Dict,
  orderedFavorites: Dict,
  applicationSettings: Dict,
  userIdentities: Dict,
  app: Dict,
  onboardingDone: boolean,
  /** definitions of the custom apps that `applications` use */
  customApps: CustomAppManifest[],
}

export interface SettingsSnapshot {
  format: number,
  exportedAt: string,
  exportedFrom: string,
  appVersion: string,
  hash: string,
  data: SnapshotData,
}

/** Plain-JS view of the persisted slices this module reads/writes */
export interface LocalState {
  applications?: Dict,
  tabs?: Dict,
  dock?: string[],
  favorites?: { favorites?: Dict },
  orderedFavorites?: Dict,
  orderedTabs?: Dict,
  applicationSettings?: Dict,
  userIdentities?: Dict,
  app?: Dict,
  onboarding?: Dict,
  nav?: Dict,
  subwindows?: string[],
  /** not a redux slice: the custom app definitions of this computer */
  customApps?: CustomAppManifest[],
}

const pick = (obj: Dict | undefined | null, keys: string[]): Dict => {
  const out: Dict = {};
  if (!obj) return out;
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
};

const mapValues = (obj: Dict | undefined | null, fn: (v: any, k: string) => any): Dict => {
  const out: Dict = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const mapped = fn(v, k);
    if (mapped !== undefined) out[k] = mapped;
  }
  return out;
};

const filterValues = (obj: Dict | undefined | null, fn: (v: any, k: string) => boolean): Dict =>
  mapValues(obj, (v, k) => (fn(v, k) ? v : undefined));

const APPLICATION_FIELDS = [
  'applicationId', 'manifestURL', 'installContext', 'activeTab', 'iconURL', 'serviceId',
  'notificationsEnabled', 'identityId', 'subdomain', 'customURL',
];
const TAB_FIELDS = ['applicationId', 'isApplicationHome', 'tabId', 'title', 'url', 'favicons', 'lastActivityAt'];
const FAVORITE_FIELDS = ['applicationId', 'favoriteId', 'title', 'url', 'favicons'];
const APPLICATION_SETTINGS_FIELDS = ['manifestURL', 'doNotInstall', 'alwaysLoaded', 'instanceLogoInDock'];
const PROFILE_FIELDS = ['displayName', 'email', 'imageURL'];
/** General preferences that make sense on every computer */
export const SYNCED_APP_FIELDS = ['hideMainMenu', 'minimizeToTray', 'promptDownload'];

const CUSTOM_APP_FIELDS = ['id', 'name', 'scope', 'start_url', 'category', 'theme_color'];
const CUSTOM_APP_ICON_FIELDS = ['src', 'platform'];

const sanitizeCustomApp = (app: Dict): CustomAppManifest => ({
  ...pick(app, CUSTOM_APP_FIELDS),
  icons: (Array.isArray(app.icons) ? app.icons : []).map((icon: Dict) => pick(icon, CUSTOM_APP_ICON_FIELDS)),
} as CustomAppManifest);

/** A custom app read from a snapshot file (another computer) must be as safe as one made here */
const isValidCustomApp = (app: any): boolean => {
  if (!app || typeof app !== 'object' || !isCustomAppId(app.id) || typeof app.name !== 'string') return false;
  if (!Array.isArray(app.icons) || !app.icons[0]) return false;
  try {
    validatePrivateApplicationRequest({
      name: app.name,
      themeColor: app.theme_color,
      bxIconURL: app.icons[0].src,
      startURL: app.start_url,
      scope: app.scope,
    });
    return true;
  } catch (e) {
    return false;
  }
};

/** First definition of each id, sorted by id (stable for hashing) */
const uniqueCustomApps = (apps: CustomAppManifest[]): CustomAppManifest[] => {
  const byId = new Map<number, CustomAppManifest>();
  for (const app of apps) {
    if (!byId.has(app.id)) byId.set(app.id, app);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
};

const sanitizeIdentity = (identity: Dict) => {
  const out: Dict = pick(identity, ['identityId', 'provider', 'userId']);
  // leave `profileData` out entirely when absent: the identity persistence expects a value if the key exists
  if (identity.profileData) out.profileData = pick(identity.profileData, PROFILE_FIELDS);
  return out;
};

export const buildSnapshotData = (state: LocalState): SnapshotData => {
  const applications = mapValues(state.applications, app => pick(app, APPLICATION_FIELDS));
  const appIds = new Set(Object.keys(applications));
  const usedCustomAppIds = new Set(
    Object.values(applications).map(app => customAppIdFromManifestURL(app.manifestURL)).filter(id => id !== null)
  );

  return {
    applications,
    homeTabs: mapValues(
      filterValues(state.tabs, tab => Boolean(tab && tab.isApplicationHome) && appIds.has(tab.applicationId)),
      tab => pick(tab, TAB_FIELDS)
    ),
    dock: (state.dock || []).filter(item => isDividerItem(item) || appIds.has(item)),
    favorites: mapValues(
      filterValues(state.favorites && state.favorites.favorites, fav => appIds.has(fav && fav.applicationId)),
      fav => pick(fav, FAVORITE_FIELDS)
    ),
    orderedFavorites: filterValues(state.orderedFavorites, (_v, appId) => appIds.has(appId)),
    applicationSettings: mapValues(state.applicationSettings, s => pick(s, APPLICATION_SETTINGS_FIELDS)),
    userIdentities: mapValues(state.userIdentities, sanitizeIdentity),
    app: pick(state.app, SYNCED_APP_FIELDS),
    onboardingDone: Boolean(state.onboarding && state.onboarding.done),
    // only the custom apps in use: the other computer has no use for the rest
    customApps: uniqueCustomApps(
      (state.customApps || []).filter(app => app && usedCustomAppIds.has(app.id)).map(sanitizeCustomApp)
    ),
  };
};

const stableStringify = (value: any): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort()
      // null and missing are equivalent: the database turns `undefined` into NULL
      .filter(k => value[k] !== undefined && value[k] !== null)
      .map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
};

/**
 * Hash of the *meaningful* configuration only. Things that change during normal
 * browsing (active tab, home tab URL/title, favicons, profile pictures) are left
 * out so that just using the apps does not trigger a sync.
 */
export const hashSnapshotData = (data: SnapshotData): string => {
  const significant = {
    applications: mapValues(data.applications, app => {
      const { activeTab, iconURL, ...rest } = app;
      return rest;
    }),
    dock: data.dock,
    favorites: mapValues(data.favorites, fav => pick(fav, ['applicationId', 'favoriteId', 'url'])),
    orderedFavorites: data.orderedFavorites,
    applicationSettings: data.applicationSettings,
    userIdentities: mapValues(data.userIdentities, identity => ({
      ...pick(identity, ['identityId', 'provider', 'userId']),
      email: identity.profileData ? identity.profileData.email : null,
    })),
    app: data.app,
    // left out when empty, so the hash of a configuration without custom apps
    // is the same as before custom apps were synced
    customApps: data.customApps.length > 0 ? data.customApps : undefined,
  };
  return createHash('sha1').update(stableStringify(significant)).digest('hex');
};

export const createSnapshot = (
  state: LocalState,
  meta: { exportedFrom: string, appVersion: string, now?: Date }
): SettingsSnapshot => {
  const data = buildSnapshotData(state);
  return {
    format: SNAPSHOT_FORMAT,
    exportedAt: (meta.now || new Date()).toISOString(),
    exportedFrom: meta.exportedFrom,
    appVersion: meta.appVersion,
    hash: hashSnapshotData(data),
    data,
  };
};

/** Parse and validate a snapshot file. Throws a user-readable Error when invalid. */
export const parseSnapshot = (text: string): SettingsSnapshot => {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error('The settings file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('This is not a settings file.');
  }
  if (parsed.format !== SNAPSHOT_FORMAT) {
    throw new Error(`Unsupported settings file version (${parsed.format}). Update the app on this computer.`);
  }
  const d = parsed.data;
  const data: SnapshotData = {
    applications: d.applications || {},
    homeTabs: d.homeTabs || {},
    dock: Array.isArray(d.dock) ? d.dock.filter((i: any) => typeof i === 'string') : [],
    favorites: d.favorites || {},
    orderedFavorites: d.orderedFavorites || {},
    applicationSettings: d.applicationSettings || {},
    userIdentities: d.userIdentities || {},
    app: pick(d.app, SYNCED_APP_FIELDS),
    onboardingDone: Boolean(d.onboardingDone),
    customApps: uniqueCustomApps(
      (Array.isArray(d.customApps) ? d.customApps : []).filter(isValidCustomApp).map(sanitizeCustomApp)
    ),
  };
  return {
    format: parsed.format,
    exportedAt: String(parsed.exportedAt || ''),
    exportedFrom: String(parsed.exportedFrom || 'another computer'),
    appVersion: String(parsed.appVersion || ''),
    // recompute: never trust the stored hash
    hash: hashSnapshotData(data),
    data,
  };
};

/** Same definition, whatever the id */
const sameCustomApp = (a: CustomAppManifest, b: CustomAppManifest) =>
  stableStringify({ ...sanitizeCustomApp(a), id: null }) === stableStringify({ ...sanitizeCustomApp(b), id: null });

/**
 * Custom app definitions after an import: those of the snapshot, with their ids
 * (the imported apps refer to them), plus this computer's other definitions so
 * none is lost. A local definition whose id the snapshot gives to a different app
 * (ids used to be sequential on each computer) is kept under a new id.
 */
export const mergeCustomApps = (
  local: CustomAppManifest[],
  incoming: CustomAppManifest[],
  newId: (isTaken: (id: number) => boolean) => number = generateCustomAppId
): CustomAppManifest[] => {
  const result = [...incoming];
  const taken = new Set([...incoming, ...local].map(app => app.id));
  for (const app of local) {
    if (!app || result.some(other => sameCustomApp(other, app))) continue;
    if (incoming.some(other => other.id === app.id)) {
      const id = newId(candidate => taken.has(candidate) || !isCustomAppId(candidate));
      taken.add(id);
      result.push({ ...app, id });
    } else {
      result.push(app);
    }
  }
  return result;
};

/**
 * Merge an imported snapshot into this computer's state.
 * Returns the full new value for every slice that must be written.
 *
 * Rules:
 *  - configuration (apps, dock, favorites, settings, identities) comes from the snapshot
 *  - apps that already exist here keep their tabs (open tabs, active tab) and
 *    identities keep their local tokens
 *  - machine-specific values (download folder, auto launch, version) stay local
 *  - custom app definitions are added (see `mergeCustomApps`)
 */
export const mergeSnapshotIntoLocal = (local: LocalState, data: SnapshotData) => {
  const localApps = local.applications || {};
  const localTabs = local.tabs || {};
  const appIds = new Set(Object.keys(data.applications));

  // tabs: keep local tabs of apps we still have, add imported home tabs for new apps
  const keptLocalTabs = filterValues(localTabs, tab => appIds.has(tab && tab.applicationId));
  const appsWithLocalHome = new Set(
    Object.values(keptLocalTabs).filter((t: any) => t.isApplicationHome).map((t: any) => t.applicationId)
  );
  const tabs: Dict = { ...keptLocalTabs };
  for (const [tabId, tab] of Object.entries(data.homeTabs)) {
    if (appIds.has(tab.applicationId) && !appsWithLocalHome.has(tab.applicationId) && !tabs[tabId]) {
      tabs[tabId] = { ...tab, isApplicationHome: true };
    }
  }
  const homeTabIdByApp: Dict<string> = {};
  for (const tab of Object.values(tabs)) {
    if (tab.isApplicationHome) homeTabIdByApp[tab.applicationId] = tab.tabId;
  }

  const applications = mapValues(data.applications, (app, appId) => {
    const localApp = localApps[appId];
    const candidates = [localApp && localApp.activeTab, app.activeTab, homeTabIdByApp[appId]];
    const activeTab = candidates.find(id => id && tabs[id] && tabs[id].applicationId === appId) || null;
    return { ...app, activeTab };
  });

  const userIdentities = mapValues(data.userIdentities, (identity, id) => {
    const localIdentity = (local.userIdentities || {})[id];
    return {
      ...identity,
      accessToken: localIdentity ? localIdentity.accessToken : undefined,
      refreshToken: localIdentity ? localIdentity.refreshToken : undefined,
    };
  });

  const dock = data.dock.filter(item => isDividerItem(item) || appIds.has(item));

  const localNav = local.nav || {};
  const firstApp = dock.find(item => !isDividerItem(item)) || null;
  const nav = {
    ...localNav,
    tabApplicationId: appIds.has(localNav.tabApplicationId) ? localNav.tabApplicationId : firstApp,
    previousTabApplicationId: appIds.has(localNav.previousTabApplicationId) ? localNav.previousTabApplicationId : null,
  };

  return {
    applications,
    tabs,
    dock,
    favorites: { favorites: filterValues(data.favorites, fav => appIds.has(fav && fav.applicationId)) },
    orderedFavorites: filterValues(data.orderedFavorites, (_v, appId) => appIds.has(appId)),
    orderedTabs: mapValues(
      filterValues(local.orderedTabs, (_v, appId) => appIds.has(appId)),
      entry => ({ ...entry, order: (entry.order || []).filter((tabId: string) => Boolean(tabs[tabId])) })
    ),
    applicationSettings: data.applicationSettings,
    userIdentities,
    app: { ...(local.app || {}), ...pick(data.app, SYNCED_APP_FIELDS) },
    onboarding: { ...(local.onboarding || {}), done: Boolean((local.onboarding || {}).done || data.onboardingDone) },
    nav,
    subwindows: (local.subwindows || []).filter(tabId => Boolean(tabs[tabId])),
    customApps: mergeCustomApps(local.customApps || [], data.customApps),
  };
};

export type MergedState = ReturnType<typeof mergeSnapshotIntoLocal>;
