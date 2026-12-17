// Park life: agents with nothing to do walk the streets to the nearest park,
// plaza or fountain, hang around for a while and go back. When they get work
// (or a permission to answer) they hurry home.
import { Container } from 'pixi.js';
import { character, label, tileToScreen } from './draw.js';

const PARK_TYPES = new Set(['park', 'plaza', 'fountain', 'bench', 'pond', 'statue', 'flowers']);
const MAX_OUT = 5;
const SPEED = 2.2; // tiles per second
const random = (min, max) => min + Math.random() * (max - min);
const LINES = ['☕', '🌳', '♪', '😌', '🐦', '💭'];

export class ParkLife {
  constructor(scenes, streetPath) {
    this.scenes = scenes;
    this.streetPath = streetPath;
    this.agents = new Map(); // agentId -> { state, timer, walker, ... }
    this.enabled = false;
    this.tick = (ticker) => this.update(ticker.deltaMS / 1000);
  }

  // Called on every city render with the agents and their status.
  sync(city, status, { enabled = true } = {}) {
    this.city = city;
    this.status = status;
    this.parks = city.map.decor.filter((d) => PARK_TYPES.has(d.type));
    const wasEnabled = this.enabled;
    this.enabled = enabled && this.parks.length > 0;
    if (!this.enabled) return this.stop();
    const people = [{ agent: city.assistant, home: city.map.hall }];
    for (const building of city.buildings) {
      people.push({ agent: building.director, home: building.tile });
      for (const office of building.offices) people.push({ agent: office.agent, home: building.tile });
    }
    const seen = new Set();
    for (const { agent, home } of people) {
      if (!agent) continue;
      seen.add(agent.id);
      const entry = this.agents.get(agent.id) ?? { state: 'home', timer: random(2, 14) };
      Object.assign(entry, { agent, home });
      this.agents.set(agent.id, entry);
    }
    for (const id of [...this.agents.keys()]) if (!seen.has(id)) this.remove(id);
    if (!wasEnabled) this.scenes.app.ticker.add(this.tick);
  }

  stop() {
    this.scenes.app?.ticker.remove(this.tick);
    for (const id of [...this.agents.keys()]) this.remove(id);
    this.enabled = false;
  }

  remove(id) {
    const entry = this.agents.get(id);
    this.dropWalker(entry);
    this.agents.delete(id);
  }

  dropWalker(entry) {
    if (entry?.walker && !entry.walker.destroyed) entry.walker.destroy({ children: true });
    if (entry?.note && !entry.note.destroyed) entry.note.destroy({ children: true });
    if (entry) entry.walker = entry.note = null;
  }

  out() {
    let count = 0;
    for (const entry of this.agents.values()) if (entry.state !== 'home') count++;
    return count;
  }

  // One of the closest parks, preferring the emptier ones, so they do not all pile up.
  nearestPark(home) {
    const crowd = (park) => [...this.agents.values()].filter((e) => e.state !== 'home' && e.park === park).length;
    const ranked = this.parks
      .map((park) => ({ park, score: Math.abs(park.x - home.x) + Math.abs(park.y - home.y) + crowd(park) * 4 + Math.random() * 2 }))
      .sort((a, b) => a.score - b.score);
    return ranked[0]?.park;
  }

  startWalk(entry, path, next) {
    if (!entry.walker || entry.walker.destroyed) {
      entry.walker = new Container();
      entry.walker.addChild(character(entry.agent.body, 2));
      entry.walker.label = `parkwalker:${entry.agent.id}`;
      this.scenes.fx.addChild(entry.walker);
    }
    Object.assign(entry, { path, leg: 0, t: 0, next });
  }

  update(dt) {
    if (this.scenes.lastKey !== 'city') return;
    for (const entry of this.agents.values()) {
      const busy = Boolean(this.status?.[entry.agent.id]);
      // The view was rebuilt and the walker is gone: start over at home.
      if (entry.state !== 'home' && (!entry.walker || entry.walker.destroyed)) {
        entry.state = 'home';
        entry.timer = random(3, 10);
        continue;
      }
      if (busy && (entry.state === 'going' || entry.state === 'resting')) {
        this.say(entry, '❗');
        const from = entry.state === 'resting' ? entry.spot : this.position(entry);
        this.startWalk(entry, [from, ...this.streetPath(this.city, entry.park, entry.home).slice(1)], 'home');
        entry.state = 'returning';
        entry.hurry = true;
      }
      if (entry.state === 'home') {
        entry.timer -= dt;
        if (entry.timer > 0 || busy) continue;
        if (this.out() >= MAX_OUT) {
          entry.timer = random(5, 15);
          continue;
        }
        entry.park = this.nearestPark(entry.home);
        if (!entry.park) continue;
        entry.state = 'going';
        entry.hurry = false;
        this.startWalk(entry, this.streetPath(this.city, entry.home, entry.park), 'rest');
      } else if (entry.state === 'resting') {
        entry.timer -= dt;
        entry.wander -= dt;
        if (entry.wander <= 0) {
          entry.wander = random(2, 5);
          entry.target = { x: entry.park.x + entry.seat.x + random(-0.15, 0.15), y: entry.park.y + entry.seat.y + random(-0.15, 0.15) };
          if (Math.random() < 0.3) this.say(entry, LINES[Math.floor(Math.random() * LINES.length)]);
        }
        const k = Math.min(1, dt * 0.8);
        entry.spot = { x: entry.spot.x + (entry.target.x - entry.spot.x) * k, y: entry.spot.y + (entry.target.y - entry.spot.y) * k };
        this.place(entry, entry.spot, false);
        if (entry.timer <= 0) {
          this.startWalk(entry, [entry.spot, ...this.streetPath(this.city, entry.park, entry.home).slice(1)], 'home');
          entry.state = 'returning';
        }
      } else {
        this.walk(entry, dt);
      }
      if (entry.note && !entry.note.destroyed) {
        entry.noteTimer -= dt;
        if (entry.noteTimer <= 0) entry.note.destroy({ children: true });
      }
    }
  }

  walk(entry, dt) {
    const a = entry.path[entry.leg];
    const b = entry.path[entry.leg + 1];
    if (!b) return this.arrive(entry);
    const length = Math.max(0.01, Math.hypot(b.x - a.x, b.y - a.y));
    entry.t += (dt * SPEED * (entry.hurry ? 2 : 1)) / length;
    if (entry.t >= 1) {
      entry.t = 0;
      entry.leg += 1;
      if (entry.leg >= entry.path.length - 1) this.arrive(entry);
      return;
    }
    this.place(entry, { x: a.x + (b.x - a.x) * entry.t, y: a.y + (b.y - a.y) * entry.t }, true);
  }

  arrive(entry) {
    if (entry.next === 'rest') {
      entry.state = 'resting';
      entry.timer = random(14, 28);
      entry.wander = 0;
      entry.spot = { x: entry.park.x, y: entry.park.y };
      // A place of its own around the park.
      const angle = random(0, Math.PI * 2);
      entry.seat = { x: Math.cos(angle) * 0.4, y: Math.sin(angle) * 0.4 };
    } else {
      this.dropWalker(entry);
      entry.state = 'home';
      entry.timer = random(25, 60);
    }
  }

  position(entry) {
    const a = entry.path?.[entry.leg];
    const b = entry.path?.[entry.leg + 1];
    if (!a) return entry.home;
    if (!b) return a;
    return { x: a.x + (b.x - a.x) * entry.t, y: a.y + (b.y - a.y) * entry.t };
  }

  place(entry, tile, bounce) {
    const p = tileToScreen(tile.x, tile.y);
    entry.walker.position.set(p.x, p.y - (bounce ? Math.abs(Math.sin(performance.now() / 110)) * 2 : 0));
    if (entry.note && !entry.note.destroyed) entry.note.position.set(p.x, p.y - 46);
  }

  say(entry, text) {
    if (entry.note && !entry.note.destroyed) entry.note.destroy({ children: true });
    entry.note = label(text, { size: 10 });
    entry.noteTimer = 2.5;
    this.scenes.fxLabels.addChild(entry.note);
  }

  walkers() {
    return [...this.agents.values()].filter((e) => e.state !== 'home').map((e) => ({ id: e.agent.id, state: e.state }));
  }

  // For tests: send everyone who is free out now.
  rush() {
    for (const entry of this.agents.values()) if (entry.state === 'home') entry.timer = 0;
  }
}
