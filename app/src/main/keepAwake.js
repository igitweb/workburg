// Keeps the computer and its screen from sleeping, like a video player does:
// never, only while an agent works, or as long as Workburg is open. Closing a
// laptop's lid still puts it to sleep: that is up to the system.
import { powerSaveBlocker } from 'electron';
import { readPreferences, savePreferences } from './preferences.js';

export const KEEP_AWAKE_MODES = ['off', 'working', 'always'];

let blocker = null;
let working = false;

export function keepAwakeMode() {
  const saved = readPreferences().keepAwake;
  return KEEP_AWAKE_MODES.includes(saved) ? saved : 'off';
}

export const isKeepingAwake = () => blocker !== null && powerSaveBlocker.isStarted(blocker);

export function applyKeepAwake() {
  const mode = keepAwakeMode();
  const wanted = mode === 'always' || (mode === 'working' && working);
  if (wanted && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
  if (!wanted && blocker !== null) {
    powerSaveBlocker.stop(blocker);
    blocker = null;
  }
}

export function setKeepAwakeMode(mode) {
  if (!KEEP_AWAKE_MODES.includes(mode)) throw new Error(`Unknown mode: ${mode}`);
  savePreferences({ keepAwake: mode });
  applyKeepAwake();
}

export function setAgentsWorking(next) {
  working = next;
  applyKeepAwake();
}
