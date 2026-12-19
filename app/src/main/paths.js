// Where the user's data lives (default ~/.office). Kept in its own module so
// i18n.js and store.js can both use it without importing each other.
import os from 'node:os';
import path from 'node:path';

export const dataDir = process.env.OFFICE_HOME || path.join(os.homedir(), '.office');
