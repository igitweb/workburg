// Prints one version's section of CHANGELOG.md, used as the GitHub Release
// notes and, from there, as what Workburg shows before updating.
//   node scripts/release-notes.mjs 0.8.0
import fs from 'node:fs';

const version = process.argv[2];
const changelog = fs.readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');
const section = changelog.split(/^## /m).find((part) => part.startsWith(`[${version}]`));
if (!section) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
console.log(section.split('\n').slice(1).join('\n').replace(/^\[[^\]]+\]: .*$/gm, '').trim());
