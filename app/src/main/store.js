// User data lives outside the app (default ~/.office) so updates never touch it:
// city.json holds the city, custom/ holds the user's personalization layer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ensureMap } from './cityMap.js';
import { t } from './i18n.js';

import { dataDir } from './paths.js';

export { dataDir };
const cityFile = path.join(dataDir, 'city.json');
export const customDir = path.join(dataDir, 'custom');

const BUILDING_COLORS = ['#e07a5f', '#3d85c6', '#81b29a', '#9b5de5', '#f2a541', '#2ec4b6'];
const OFFICE_COLORS = ['#f6bd60', '#84a59d', '#f28482', '#90be6d', '#a2d2ff', '#cdb4db', '#ffafcc', '#bde0fe'];

function emptyCity() {
  const city = { version: 1, assistant: null, buildings: [], sessions: {}, tasks: {} };
  ensureMap(city);
  return city;
}

// Body for directors of buildings made before directors existed (phase 1 data).
const DEFAULT_DIRECTOR_BODY = { skin: '#e0ac69', hair: '#3b2a20', shirt: '#2b2d42', pants: '#1d1e2c', hairStyle: 'short' };
export const OFFICES_PER_FLOOR = 5;

function newDirector(name, body, provider) {
  return { id: `d-${randomUUID().slice(0, 8)}`, name: name || t('Director'), body: body ?? { ...DEFAULT_DIRECTOR_BODY }, provider };
}

// The AI provider of a new agent: the one chosen in the form, or the city's default.
const providerFor = (city, provider) => provider ?? city.settings?.defaultProvider ?? 'claude';

export function loadCity() {
  let city;
  try {
    city = { ...emptyCity(), ...JSON.parse(fs.readFileSync(cityFile, 'utf8')) };
  } catch {
    return emptyCity();
  }
  for (const building of city.buildings) building.director ??= newDirector();
  ensureMap(city);
  return city;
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

export function createAssistant(city, { name, body, provider }) {
  city.assistant = { id: 'mayor', name, body, provider: providerFor(city, provider), createdAt: new Date().toISOString() };
  return city.assistant;
}

const MODELS = ['tower', 'lowrise', 'house', 'factory', 'cafe', 'studio'];
const isColor = (value) => /^#[0-9a-f]{6}$/i.test(String(value ?? ''));

export function createBuilding(city, { name, folder, tile, directorName, directorBody, model, color, provider }) {
  const index = city.buildings.length;
  const building = {
    id: `b-${randomUUID().slice(0, 8)}`,
    name,
    folder,
    color: isColor(color) ? color : BUILDING_COLORS[index % BUILDING_COLORS.length],
    model: MODELS.includes(model) ? model : 'tower',
    tile,
    director: newDirector(directorName, directorBody, providerFor(city, provider)),
    offices: [],
  };
  city.tasks[building.id] ??= [];
  city.buildings.push(building);
  return building;
}

export function updateBuilding(city, buildingId, { name, model, color }) {
  const building = city.buildings.find((b) => b.id === buildingId);
  if (!building) throw new Error('Building not found');
  if (name) building.name = String(name).slice(0, 32);
  if (MODELS.includes(model)) building.model = model;
  if (isColor(color)) building.color = color;
  return building;
}

export function createOffice(city, buildingId, { name, folder, agentName, body, provider }) {
  const building = city.buildings.find((b) => b.id === buildingId);
  if (!building) throw new Error('Building not found');
  const office = {
    id: `o-${randomUUID().slice(0, 8)}`,
    name,
    folder,
    color: OFFICE_COLORS[(city.buildings.flatMap((b) => b.offices).length) % OFFICE_COLORS.length],
    agent: { id: `a-${randomUUID().slice(0, 8)}`, name: agentName, body, provider: providerFor(city, provider) },
  };
  building.offices.push(office);
  city.tasks[office.id] ??= [];
  return office;
}

// role: 'mayor' (town hall, home folder), 'director' (building folder) or 'office'.
// taskKey: where the agent's post-its live in city.tasks.
export function findAgent(city, agentId) {
  if (agentId === 'mayor' && city.assistant) {
    return { role: 'mayor', agent: city.assistant, cwd: os.homedir(), office: null, building: null, taskKey: null };
  }
  for (const building of city.buildings) {
    if (building.director?.id === agentId) {
      return { role: 'director', agent: building.director, cwd: building.folder, office: null, building, taskKey: building.id };
    }
    for (const office of building.offices) {
      if (office.agent.id === agentId) return { role: 'office', agent: office.agent, cwd: office.folder, office, building, taskKey: office.id };
    }
  }
  return null;
}

// Every agent in the city with the id its session uses (the mayor's is fixed).
export function allAgents(city) {
  const agents = city.assistant ? [{ id: 'mayor', agent: city.assistant }] : [];
  for (const building of city.buildings) {
    if (building.director) agents.push({ id: building.director.id, agent: building.director });
    for (const office of building.offices) agents.push({ id: office.agent.id, agent: office.agent });
  }
  return agents;
}

// Resolves an assignment target: an office id, or a building id (its director).
export function findTarget(city, id) {
  for (const building of city.buildings) {
    if (building.id === id) return { agentId: building.director.id, name: building.director.name, place: t('dirección de {building}', { building: building.name }), building, office: null, taskKey: building.id };
    const office = building.offices.find((o) => o.id === id);
    if (office) return { agentId: office.agent.id, name: office.agent.name, place: `${office.name} (${building.name})`, building, office, taskKey: office.id };
  }
  return null;
}
