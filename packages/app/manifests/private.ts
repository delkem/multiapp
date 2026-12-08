import * as electron from 'electron';
import * as remote from '@electron/remote';
import * as fs from 'fs-extra';
import * as memoize from 'memoizee';
import { join } from 'path';
import { BxAppManifest } from '../src/applications/manifest-provider/bxAppManifest';
import { PrivateApplicationRequest } from '../src/plugins/bxapi';
import { generateCustomAppId } from './custom-app-ids';
import { Manifest } from './index';
import { validatePrivateApplicationRequest } from './validate-private';

export type BxAppManifestWithId = BxAppManifest & { id: number };

const getApp = () => (process.type === 'renderer' ? remote.app : electron.app);
const getPrivateManifestsPath = () => join(getApp().getPath('userData'), 'private-manifests.json');

const getPrivateData = memoize((): BxAppManifestWithId[] => {
  const privateManifestsPath = getPrivateManifestsPath();
  if (!fs.existsSync(privateManifestsPath)) return [];
  try {
    return fs.readJsonSync(privateManifestsPath).data || [];
  } catch (e) {
    console.warn(e);
  }
  return [];
}, { maxAge: 1000 });

/** All custom app definitions of this computer, as stored */
export function readCustomApps(): BxAppManifestWithId[] {
  return [...getPrivateData()];
}

/** Replace all custom app definitions of this computer */
export function writeCustomApps(apps: BxAppManifestWithId[]) {
  fs.outputJSONSync(getPrivateManifestsPath(), { data: apps });
  // clear memoization cache
  getPrivateData.clear();
}

export function saveNewApplication(payload: PrivateApplicationRequest) {
  validatePrivateApplicationRequest(payload);
  const existing = getPrivateData();
  const id = generateCustomAppId(candidate => existing.some(app => app.id === candidate));
  const manifest: BxAppManifestWithId = {
    name: payload.name,
    scope: payload.scope,
    icons: [
      {
        src: payload.bxIconURL,
        platform: 'browserx',
      },
    ],
    start_url: payload.startURL,
    category: 'Miscellaneous',
    theme_color: payload.themeColor,
    id,
  };

  writeCustomApps([...existing, manifest]);
  return id;
}

export function deleteManifest(id: number) {
  writeCustomApps(getPrivateData().filter(app => app.id !== id));
}

function cleanIcon(app: BxAppManifestWithId) {
  return {
    ...app,
    icon: app.icons![0].src,
    id: String(app.id),
  };
}

export function getPrivateManifests(): Manifest[] {
  return getPrivateData().map(cleanIcon);
}

export function getPrivateApplicationById(id: number): Manifest | undefined {
  const app = getPrivateData().find(a => a.id === id);
  if (app) {
    return cleanIcon(app);
  }
  return;
}
