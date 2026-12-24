// Folder trust, shared with Claude Code: until a folder is trusted, Claude Code
// ignores its project allow rules. Workburg asks the same question the CLI asks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function claudeConfigFile() {
  const configDir = process.env.CLAUDE_CONFIG_DIR;
  return configDir ? path.join(configDir, '.claude.json') : path.join(os.homedir(), '.claude.json');
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(claudeConfigFile(), 'utf8'));
  } catch {
    return {};
  }
}

export function isFolderTrusted(folder) {
  const projects = readConfig().projects ?? {};
  let current = path.resolve(folder);
  while (true) {
    if (projects[current]?.hasTrustDialogAccepted) return true;
    const parent = path.dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

export function trustFolder(folder) {
  const file = claudeConfigFile();
  const config = readConfig();
  const key = path.resolve(folder);
  config.projects ??= {};
  config.projects[key] = { ...(config.projects[key] ?? {}), hasTrustDialogAccepted: true };
  const tempFile = `${file}.office-tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(config, null, 2));
  fs.renameSync(tempFile, file);
}
