// File cabinet: lists an office folder as it is on disk and previews files.
// Every path is resolved inside the office root.
import fs from 'node:fs/promises';
import path from 'node:path';
import { t } from './i18n.js';

const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const MAX_TEXT_BYTES = 200 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function resolveInside(root, relativePath = '') {
  const rootPath = path.resolve(root);
  const target = path.resolve(rootPath, relativePath);
  if (target !== rootPath && !target.startsWith(rootPath + path.sep)) throw new Error('Path outside the office folder');
  return target;
}

export async function listFolder(root, relativePath = '') {
  const target = resolveInside(root, relativePath);
  const dirents = await fs.readdir(target, { withFileTypes: true });
  const entries = await Promise.all(
    dirents
      .filter((d) => d.name !== '.DS_Store')
      .map(async (d) => {
        const full = path.join(target, d.name);
        let size = 0;
        try {
          if (!d.isDirectory()) size = (await fs.stat(full)).size;
        } catch {}
        return { name: d.name, isDir: d.isDirectory(), size, path: path.relative(path.resolve(root), full) };
      }),
  );
  entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
  return { path: path.relative(path.resolve(root), target), entries };
}

export async function previewFile(root, relativePath) {
  const target = resolveInside(root, relativePath);
  const stat = await fs.stat(target);
  const ext = path.extname(target).toLowerCase();
  if (IMAGE_TYPES[ext]) {
    if (stat.size > MAX_IMAGE_BYTES) return { kind: 'info', size: stat.size, message: t('Imagen demasiado grande para previsualizar.') };
    const data = await fs.readFile(target);
    return { kind: 'image', size: stat.size, dataUrl: `data:${IMAGE_TYPES[ext]};base64,${data.toString('base64')}` };
  }
  const handle = await fs.open(target, 'r');
  try {
    const buffer = Buffer.alloc(Math.min(stat.size, MAX_TEXT_BYTES));
    await handle.read(buffer, 0, buffer.length, 0);
    if (buffer.includes(0)) return { kind: 'info', size: stat.size, message: t('Archivo binario: ábrelo con su aplicación.') };
    return { kind: 'text', size: stat.size, text: buffer.toString('utf8'), truncated: stat.size > MAX_TEXT_BYTES };
  } finally {
    await handle.close();
  }
}

export function absolutePath(root, relativePath) {
  return resolveInside(root, relativePath);
}
