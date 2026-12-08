import { createDividerItem } from '../../../src/dock/dividers';
import {
  buildSnapshotData,
  createSnapshot,
  hashSnapshotData,
  LocalState,
  mergeSnapshotIntoLocal,
  parseSnapshot,
  SNAPSHOT_FORMAT,
} from '../../../src/settings-sync/snapshot';

const divider = createDividerItem('d1', 'Work');

const machineA = (): LocalState => ({
  applications: {
    gmail1: { applicationId: 'gmail1', manifestURL: 'station-manifest://14', identityId: 'id-work', activeTab: 'gmail1-t2', notificationsEnabled: true, runtimeOnly: 'x' },
    gmail2: { applicationId: 'gmail2', manifestURL: 'station-manifest://14', identityId: 'id-home', activeTab: 'gmail2-home' },
    slack: { applicationId: 'slack', manifestURL: 'station-manifest://21', activeTab: 'slack-home' },
  },
  tabs: {
    'gmail1-home': { tabId: 'gmail1-home', applicationId: 'gmail1', isApplicationHome: true, url: 'https://mail.google.com/a', title: 'Inbox', lastActivityAt: 1 },
    'gmail1-t2': { tabId: 'gmail1-t2', applicationId: 'gmail1', isApplicationHome: false, url: 'https://mail.google.com/b' },
    'gmail2-home': { tabId: 'gmail2-home', applicationId: 'gmail2', isApplicationHome: true, url: 'https://mail.google.com/c' },
    'slack-home': { tabId: 'slack-home', applicationId: 'slack', isApplicationHome: true, url: 'https://app.slack.com' },
  },
  dock: ['gmail1', divider, 'gmail2', 'slack', 'ghost-app'],
  favorites: { favorites: { f1: { favoriteId: 'f1', applicationId: 'slack', title: 'General', url: 'https://app.slack.com/general', favicons: ['x'] } } },
  orderedFavorites: { slack: { applicationId: 'slack', order: ['f1'] }, removed: { applicationId: 'removed', order: [] } },
  applicationSettings: { 'station-manifest://14': { manifestURL: 'station-manifest://14', alwaysLoaded: true } },
  userIdentities: {
    'id-work': { identityId: 'id-work', provider: 'google', userId: 'u1', accessToken: 'SECRET-A', refreshToken: 'SECRET-R', profileData: { email: 'me@work.com', displayName: 'Me', imageURL: 'pic' } },
    'id-home': { identityId: 'id-home', provider: 'google', userId: 'u2', accessToken: 'SECRET-B', profileData: { email: 'me@home.com' } },
  },
  app: { version: '4.0', autoLaunchEnabled: true, downloadFolder: '/Users/a/Downloads', hideMainMenu: true, minimizeToTray: false, promptDownload: true },
  onboarding: { done: true },
});

describe('settings snapshot export', () => {
  const data = buildSnapshotData(machineA());

  it('never contains tokens', () => {
    expect(JSON.stringify(data)).not.toMatch(/SECRET/);
    expect(data.userIdentities['id-work']).toEqual({
      identityId: 'id-work', provider: 'google', userId: 'u1',
      profileData: { email: 'me@work.com', displayName: 'Me', imageURL: 'pic' },
    });
  });

  it('keeps only home tabs and known fields', () => {
    expect(Object.keys(data.homeTabs).sort()).toEqual(['gmail1-home', 'gmail2-home', 'slack-home']);
    expect(data.applications.gmail1.runtimeOnly).toBeUndefined();
  });

  it('keeps dividers, drops unknown apps from the dock', () => {
    expect(data.dock).toEqual(['gmail1', divider, 'gmail2', 'slack']);
  });

  it('leaves machine-specific app settings out', () => {
    expect(data.app).toEqual({ hideMainMenu: true, minimizeToTray: false, promptDownload: true });
  });

  it('drops favorites ordering of removed apps', () => {
    expect(Object.keys(data.orderedFavorites)).toEqual(['slack']);
  });

  it('omits profileData when an identity has none', () => {
    const d = buildSnapshotData({ userIdentities: { x: { identityId: 'x', provider: 'google', profileData: null } } });
    expect('profileData' in d.userIdentities.x).toBe(false);
  });
});

describe('settings snapshot hash', () => {
  const hashOf = (s: LocalState) => hashSnapshotData(buildSnapshotData(s));

  it('ignores browsing noise (active tab, home tab url/title, favicons, profile picture)', () => {
    const a = machineA();
    const b = machineA();
    b.applications!.gmail1.activeTab = 'gmail1-home';
    b.tabs!['gmail1-home'].url = 'https://mail.google.com/somewhere-else';
    b.tabs!['gmail1-home'].lastActivityAt = 999;
    b.favorites!.favorites!.f1.favicons = ['y'];
    b.userIdentities!['id-work'].profileData.imageURL = 'new-pic';
    expect(hashOf(b)).toBe(hashOf(a));
  });

  it('treats null and missing values the same (database round trip)', () => {
    const a = machineA();
    const b = machineA();
    b.applications!.slack.notificationsEnabled = null;
    b.applications!.slack.customURL = undefined;
    expect(hashOf(b)).toBe(hashOf(a));
  });

  it('changes on meaningful edits', () => {
    const a = machineA();
    const reordered = machineA();
    reordered.dock = ['gmail2', divider, 'gmail1', 'slack'];
    const renamedDivider = machineA();
    renamedDivider.dock = ['gmail1', createDividerItem('d1', 'Personal'), 'gmail2', 'slack'];
    const otherAccount = machineA();
    otherAccount.applications!.gmail1.identityId = 'id-home';
    const pref = machineA();
    pref.app!.hideMainMenu = false;

    for (const changed of [reordered, renamedDivider, otherAccount, pref]) {
      expect(hashOf(changed)).not.toBe(hashOf(a));
    }
  });

  it('does not depend on key order', () => {
    const a = machineA();
    const b = machineA();
    b.applications = { slack: b.applications!.slack, gmail2: b.applications!.gmail2, gmail1: b.applications!.gmail1 };
    expect(hashOf(b)).toBe(hashOf(a));
  });
});

describe('settings snapshot file', () => {
  it('round-trips and recomputes the hash', () => {
    const snapshot = createSnapshot(machineA(), { exportedFrom: 'laptop', appVersion: '4.0', now: new Date('2026-01-01T00:00:00Z') });
    const parsed = parseSnapshot(JSON.stringify({ ...snapshot, hash: 'tampered' }));
    expect(parsed.hash).toBe(snapshot.hash);
    expect(parsed.data).toEqual(snapshot.data);
    expect(parsed.exportedFrom).toBe('laptop');
  });

  it('rejects invalid files with readable errors', () => {
    expect(() => parseSnapshot('not json')).toThrow('not valid JSON');
    expect(() => parseSnapshot('{"foo":1}')).toThrow('not a settings file');
    expect(() => parseSnapshot(JSON.stringify({ format: SNAPSHOT_FORMAT + 1, data: {} }))).toThrow('Unsupported');
  });
});

describe('settings snapshot import (merge)', () => {
  const imported = buildSnapshotData(machineA());

  it('sets up a brand new computer completely', () => {
    const merged = mergeSnapshotIntoLocal({}, imported);
    expect(Object.keys(merged.applications).sort()).toEqual(['gmail1', 'gmail2', 'slack']);
    expect(merged.dock).toEqual(['gmail1', divider, 'gmail2', 'slack']);
    // every app gets its home tab, and its active tab points to an existing tab
    for (const app of Object.values(merged.applications) as any[]) {
      expect(merged.tabs[app.activeTab]).toBeDefined();
      expect(merged.tabs[app.activeTab].applicationId).toBe(app.applicationId);
    }
    // gmail1's active tab on machine A was a non-home tab that is not synced: falls back to home
    expect(merged.applications.gmail1.activeTab).toBe('gmail1-home');
    expect(merged.userIdentities['id-work'].accessToken).toBeUndefined();
    expect(merged.onboarding.done).toBe(true);
    expect(merged.nav.tabApplicationId).toBe('gmail1');
    expect(merged.favorites.favorites.f1.url).toBe('https://app.slack.com/general');
  });

  it('keeps local tabs, active tabs and tokens of apps that already exist here', () => {
    const local: LocalState = {
      applications: { slack: { applicationId: 'slack', manifestURL: 'station-manifest://21', activeTab: 'slack-local-2' } },
      tabs: {
        'slack-local-home': { tabId: 'slack-local-home', applicationId: 'slack', isApplicationHome: true, url: 'https://app.slack.com/local' },
        'slack-local-2': { tabId: 'slack-local-2', applicationId: 'slack', url: 'https://app.slack.com/thread' },
      },
      userIdentities: { 'id-work': { identityId: 'id-work', accessToken: 'LOCAL-TOKEN', refreshToken: 'LOCAL-REFRESH' } },
    };
    const merged = mergeSnapshotIntoLocal(local, imported);
    expect(merged.applications.slack.activeTab).toBe('slack-local-2');
    expect(merged.tabs['slack-local-2']).toBeDefined();
    // the imported home tab is not added on top of the local one
    expect(merged.tabs['slack-home']).toBeUndefined();
    expect(merged.userIdentities['id-work'].accessToken).toBe('LOCAL-TOKEN');
    expect(merged.userIdentities['id-work'].refreshToken).toBe('LOCAL-REFRESH');
  });

  it('removes apps (and their tabs, ordering, detached windows) that were removed elsewhere', () => {
    const local: LocalState = {
      applications: { old: { applicationId: 'old', activeTab: 'old-home' } },
      tabs: { 'old-home': { tabId: 'old-home', applicationId: 'old', isApplicationHome: true } },
      dock: ['old'],
      orderedTabs: { old: { applicationId: 'old', order: ['old-home'] } },
      subwindows: ['old-home'],
      nav: { tabApplicationId: 'old', previousTabApplicationId: 'old' },
    };
    const merged = mergeSnapshotIntoLocal(local, imported);
    expect(merged.applications.old).toBeUndefined();
    expect(merged.tabs['old-home']).toBeUndefined();
    expect(merged.orderedTabs.old).toBeUndefined();
    expect(merged.subwindows).toEqual([]);
    expect(merged.nav.tabApplicationId).toBe('gmail1');
    expect(merged.nav.previousTabApplicationId).toBeNull();
  });

  it('keeps machine-specific settings local', () => {
    const local: LocalState = { app: { version: '5.0', autoLaunchEnabled: false, downloadFolder: 'C:\\Downloads', hideMainMenu: false } };
    const merged = mergeSnapshotIntoLocal(local, imported);
    expect(merged.app).toEqual({
      version: '5.0', autoLaunchEnabled: false, downloadFolder: 'C:\\Downloads',
      hideMainMenu: true, minimizeToTray: false, promptDownload: true,
    });
  });

  it('round trip: a computer that imported a snapshot hashes to the same value (no sync ping-pong)', () => {
    const merged = mergeSnapshotIntoLocal({}, imported);
    const afterImport: LocalState = { ...merged, favorites: merged.favorites };
    expect(hashSnapshotData(buildSnapshotData(afterImport))).toBe(hashSnapshotData(imported));
  });
});

describe('custom apps in the snapshot', () => {
  const customApp = (id: number, name: string, extra: any = {}) => ({
    id,
    name,
    scope: `https://${name}.example/`,
    icons: [{ src: `https://${name}.example/logo.png`, platform: 'browserx' }],
    start_url: `https://${name}.example/`,
    category: 'Miscellaneous',
    theme_color: '#123456',
    ...extra,
  });
  const intranet = customApp(1000001, 'intranet');
  const wiki = customApp(1234567890, 'wiki');
  const unused = customApp(1000002, 'unused');

  const withCustomApps = (): LocalState => ({
    ...machineA(),
    applications: {
      ...machineA().applications,
      intranet: { applicationId: 'intranet', manifestURL: 'station-manifest://1000001' },
      wiki: { applicationId: 'wiki', manifestURL: 'station-manifest://1234567890' },
    },
    customApps: [wiki, unused, { ...intranet, localOnly: 'x' } as any],
  });

  it('carries the definitions of the custom apps in use, and only those', () => {
    const data = buildSnapshotData(withCustomApps());
    expect(data.customApps).toEqual([intranet, wiki]);
  });

  it('is empty without custom apps, and keeps the previous hash then (no sync prompt after updating)', () => {
    const data = buildSnapshotData(machineA());
    expect(data.customApps).toEqual([]);
    // the hash of this configuration before custom apps were synced
    expect(hashSnapshotData(data)).toBe('51094417a0193123eb868d68c1d68133533cf78f');
  });

  it('changes the hash when a custom app definition changes', () => {
    const state = withCustomApps();
    const changed = { ...state, customApps: [customApp(1000001, 'intranet', { theme_color: '#000000' }), wiki] };
    expect(hashSnapshotData(buildSnapshotData(changed))).not.toBe(hashSnapshotData(buildSnapshotData(state)));
  });

  it('round-trips through the snapshot file', () => {
    const snapshot = createSnapshot(withCustomApps(), { exportedFrom: 'laptop', appVersion: '4.0' });
    const parsed = parseSnapshot(JSON.stringify(snapshot));
    expect(parsed.data.customApps).toEqual([intranet, wiki]);
    expect(parsed.hash).toBe(snapshot.hash);
  });

  it('drops unsafe or invalid custom apps read from a file', () => {
    const snapshot = createSnapshot(withCustomApps(), { exportedFrom: 'laptop', appVersion: '4.0' });
    const tampered = {
      ...snapshot,
      data: {
        ...snapshot.data,
        customApps: [
          ...snapshot.data.customApps,
          customApp(1000003, 'evil', { start_url: 'file:///etc/passwd' }),
          customApp(1000004, 'evil2', { icons: [{ src: 'javascript:alert(1)' }] }),
          customApp(14, 'bundled-id'),
          { id: 1000005 },
          'garbage',
        ],
      },
    };
    expect(parseSnapshot(JSON.stringify(tampered)).data.customApps).toEqual([intranet, wiki]);
    expect(parseSnapshot(JSON.stringify({ ...snapshot, data: { ...snapshot.data, customApps: 'x' } })).data.customApps)
      .toEqual([]);
  });

  it('adds the custom apps to a computer that does not have them', () => {
    const merged = mergeSnapshotIntoLocal({}, buildSnapshotData(withCustomApps()));
    expect(merged.customApps).toEqual([intranet, wiki]);
  });

  it('keeps this computer\'s other custom apps, and renumbers one whose id the snapshot uses for another app', () => {
    const localOnly = customApp(1000002, 'local-only');
    const clash = customApp(1000001, 'clash'); // made here with the old sequential ids
    const merged = mergeSnapshotIntoLocal(
      { customApps: [clash, localOnly, { ...wiki, id: 1000009 }] },
      buildSnapshotData(withCustomApps())
    );
    expect(merged.customApps.slice(0, 2)).toEqual([intranet, wiki]);
    // the same definition as `wiki` under another id is a duplicate: dropped
    expect(merged.customApps.map(app => app.name)).toEqual(['intranet', 'wiki', 'clash', 'local-only']);
    const renumbered = merged.customApps[2];
    expect(renumbered).toEqual({ ...clash, id: renumbered.id });
    expect(renumbered.id).toBeGreaterThan(1000000);
    expect([1000001, 1000002, 1000009, 1234567890]).not.toContain(renumbered.id);
    expect(merged.customApps[3]).toEqual(localOnly);
  });

  it('round trip: a computer that imported custom apps hashes to the same value (no sync ping-pong)', () => {
    const imported = buildSnapshotData(withCustomApps());
    const merged = mergeSnapshotIntoLocal({ customApps: [customApp(1000001, 'clash')] }, imported);
    expect(hashSnapshotData(buildSnapshotData(merged))).toBe(hashSnapshotData(imported));
  });
});
