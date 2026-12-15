// User data lives outside the app (default ~/.office) so updates never touch it:
// city.json holds the city, custom/ holds the user's personalization layer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const dataDir = process.env.OFFICE_HOME || path.join(os.homedir(), '.office');
const cityFile = path.join(dataDir, 'city.json');
export const customDir = path.join(dataDir, 'custom');

const BUILDING_COLORS = ['#e07a5f', '#3d85c6', '#81b29a', '#9b5de5', '#f2a541', '#2ec4b6'];
const OFFICE_COLORS = ['#f6bd60', '#84a59d', '#f28482', '#90be6d', '#a2d2ff', '#cdb4db', '#ffafcc', '#bde0fe'];

function emptyCity() {
  return { version: 1, assistant: null, buildings: [], sessions: {}, tasks: {} };
}

export function loadCity() {
  try {
    return { ...emptyCity(), ...JSON.parse(fs.readFileSync(cityFile, 'utf8')) };
  } catch {
    return emptyCity();
  }
}

export function saveCity(city) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(customDir, { recursive: true });
  const tempFile = `${cityFile}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(city, null, 2));
  fs.renameSync(tempFile, cityFile);
}

export function readCustomTheme() {
  try {
    return fs.readFileSync(path.join(customDir, 'theme.css'), 'utf8');
  } catch {
    return '';
  }
}

// Plots for buildings, in order, around the town hall at (5,5).
const PLOTS = [
  [2, 8], [8, 2], [8, 8], [1, 5], [9, 5], [5, 9], [2, 2], [5, 1], [1, 9], [9, 1], [9, 9], [1, 1],
];

export function freePlots(city) {
  const used = new Set(city.buildings.map((b) => `${b.tile.x},${b.tile.y}`));
  return PLOTS.filter(([x, y]) => !used.has(`${x},${y}`)).map(([x, y]) => ({ x, y }));
}

export function createAssistant(city, { name, body }) {
  city.assistant = { id: 'mayor', name, body, createdAt: new Date().toISOString() };
  return city.assistant;
}

export function createBuilding(city, { name, folder, tile }) {
  const index = city.buildings.length;
  const building = {
    id: `b-${randomUUID().slice(0, 8)}`,
    name,
    folder,
    color: BUILDING_COLORS[index % BUILDING_COLORS.length],
    tile,
    offices: [],
  };
  city.buildings.push(building);
  return building;
}

export function createOffice(city, buildingId, { name, folder, agentName, body }) {
  const building = city.buildings.find((b) => b.id === buildingId);
  if (!building) throw new Error('Building not found');
  const office = {
    id: `o-${randomUUID().slice(0, 8)}`,
    name,
    folder,
    color: OFFICE_COLORS[(city.buildings.flatMap((b) => b.offices).length) % OFFICE_COLORS.length],
    agent: { id: `a-${randomUUID().slice(0, 8)}`, name: agentName, body },
  };
  building.offices.push(office);
  city.tasks[office.id] ??= [];
  return office;
}

export function findAgent(city, agentId) {
  if (agentId === 'mayor' && city.assistant) {
    return { agent: city.assistant, cwd: os.homedir(), office: null, building: null };
  }
  for (const building of city.buildings) {
    for (const office of building.offices) {
      if (office.agent.id === agentId) return { agent: office.agent, cwd: office.folder, office, building };
    }
  }
  return null;
}
