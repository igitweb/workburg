// New versions: Workburg looks for a newer release on GitHub, tells the window,
// and installs it when the user says so. Nothing downloads by itself.
// Windows and the Linux AppImage install in place; an unsigned Mac app cannot
// (Apple requires a signature), so there Workburg only opens the download page.
import { app } from 'electron';
import { PRODUCT } from './product.js';

const FIRST_CHECK_MS = 8000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
// Time for the agents' processes to exit, so the installer finds no file in use.
const AGENTS_EXIT_MS = 2000;

const testFeed = process.env.OFFICE_UPDATE_URL;
const canInstall = () => process.platform === 'win32' || (process.platform === 'linux' && Boolean(process.env.APPIMAGE));

let updater = null;
let notify = () => {};
let status = { phase: 'idle' };

export const updateStatus = () => status;

function setStatus(next) {
  status = { ...status, ...next };
  notify(status);
}

async function loadUpdater() {
  if (updater) return updater;
  const { default: electronUpdater } = await import('electron-updater');
  updater = electronUpdater.autoUpdater;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  // Only what GitHub marks as "Latest": a prerelease reaches nobody by itself.
  updater.allowPrerelease = false;
  updater.logger = null;
  if (testFeed) {
    updater.forceDevUpdateConfig = true;
    updater.setFeedURL({ provider: 'generic', url: testFeed });
  }
  updater.on('download-progress', ({ percent }) => setStatus({ percent: Math.round(percent) }));
  // Failures are handled where each call is made; without a listener they would crash the app.
  updater.on('error', () => {});
  return updater;
}

export async function checkForUpdates() {
  if (!app.isPackaged && !testFeed) return status;
  // Never disturb an update the user already started.
  if (['downloading', 'ready', 'installing'].includes(status.phase)) return status;
  try {
    const result = await (await loadUpdater()).checkForUpdates();
    if (result?.isUpdateAvailable) {
      const { version, releaseNotes } = result.updateInfo;
      setStatus({
        phase: 'available',
        version,
        current: app.getVersion(),
        notes: typeof releaseNotes === 'string' ? releaseNotes : '',
        canInstall: canInstall(),
        url: `https://github.com/${PRODUCT.releasesRepo}/releases/tag/v${version}`,
        error: null,
      });
    } else setStatus({ phase: 'idle' });
  } catch (error) {
    // Offline, or GitHub did not answer: try again on the next round.
    console.warn('Update check failed:', String(error?.message ?? error).split('\n')[0]);
  }
  return status;
}

export async function downloadUpdate() {
  if (status.phase !== 'available' || !status.canInstall) return status;
  setStatus({ phase: 'downloading', percent: 0, error: null });
  try {
    await updater.downloadUpdate();
    setStatus({ phase: 'ready', percent: 100 });
  } catch (error) {
    setStatus({ phase: 'available', error: String(error?.message ?? error).split('\n')[0] });
  }
  return status;
}

export async function installUpdate({ closeAgents }) {
  if (status.phase !== 'ready') return;
  setStatus({ phase: 'installing' });
  closeAgents();
  await new Promise((resolve) => setTimeout(resolve, AGENTS_EXIT_MS));
  // Silent install, then open the new version.
  updater.quitAndInstall(true, true);
}

export function startUpdateChecks(onStatus) {
  notify = onStatus;
  if (process.env.OFFICE_SELFTEST && !testFeed) return;
  setTimeout(checkForUpdates, testFeed ? 0 : FIRST_CHECK_MS);
  setInterval(checkForUpdates, CHECK_EVERY_MS).unref();
}
