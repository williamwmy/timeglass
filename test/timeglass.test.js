// Tester for timeglasset: sandregnskap (SandClock) og sandfysikk (SandGrid).
// Kjør med: npm test
// Hver test henviser til punktet i CLAUDE.md («Slik oppfører et ekte timeglass seg»).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SandClock } from '../sandClock.js';
import {
  SandGrid, MASK, GRID_W, GRID_H, MID, CX, halfWidth, rowDistance,
} from '../sandGrid.js';

const FPS = 60;

/** Kjør klokke + rutenett sammen, slik main.js gjør det. */
function run(clock, grid, seconds) {
  const steps = Math.round(seconds * FPS);
  let maxLag = 0;
  for (let s = 0; s < steps; s++) {
    clock.tick(1 / FPS);
    const target = grid.targetFor(clock.topFraction);
    grid.setTarget(target);
    grid.step();
    maxLag = Math.max(maxLag, grid.topCount - target);
  }
  return { maxLag };
}

/** Høyden (antall rader med sand) i kolonne x i nedre kammer. */
function pileHeight(grid, x) {
  let h = 0;
  for (let y = MID; y < GRID_H; y++) if (grid.cells[y * GRID_W + x]) h++;
  return h;
}

/** Øverste sandkorn i kolonne x i øvre kammer (lavere y = høyere opp). */
function topSurfaceY(grid, x) {
  for (let y = 0; y < MID; y++) if (grid.cells[y * GRID_W + x]) return y;
  return MID;
}

// ── SandClock: §2 bevaring, §3 konstant strøm, §7 snuing ─────────────────

test('§2 Sandmengden er konstant gjennom tid og snuing', () => {
  const c = new SandClock(60);
  assert.equal(c.top + c.bottom, 60);
  c.tick(10);
  assert.equal(c.remaining, 50);
  assert.equal(c.bottom, 10);
  c.flip();
  assert.equal(c.top + c.bottom, 60);
  for (let i = 0; i < 1000; i++) { c.tick(0.037); if (i % 97 === 0) c.flip(); }
  assert.ok(Math.abs(c.top + c.bottom - 60) < 1e-9, 'total bevart etter mange operasjoner');
});

test('§3 Strømmen er konstant: like lange intervaller gir like mye sand', () => {
  const c = new SandClock(100);
  const a = c.tick(10);
  c.tick(50);
  const b = c.tick(10);
  assert.equal(a, b);
});

test('§7 Snu: gjenstående tid = det som lå i bunnen', () => {
  const c = new SandClock(60);
  c.tick(10);
  c.flip();
  assert.equal(c.remaining, 10);
  c.tick(9);
  assert.equal(c.remaining, 1);
  c.flip();
  assert.equal(c.remaining, 59);
});

test('§7 Snu et ferdig timeglass → full tid igjen', () => {
  const c = new SandClock(30);
  c.tick(40);
  assert.ok(c.isEmpty);
  c.flip();
  assert.equal(c.remaining, 30);
});

test('§7 Snu rett etter start → nesten ingen tid igjen', () => {
  const c = new SandClock(60);
  c.tick(1);
  c.flip();
  assert.equal(c.remaining, 1);
});

test('§9 Klokken går ikke under null', () => {
  const c = new SandClock(5);
  c.tick(100);
  assert.equal(c.remaining, 0);
  assert.equal(c.bottom, 5);
});

// ── Geometri: §1 ─────────────────────────────────────────────────────────

test('§1 Glasset er punktsymmetrisk (180°)', () => {
  const n = MASK.length;
  for (let i = 0; i < n; i++) assert.equal(MASK[i], MASK[n - 1 - i]);
});

test('§1 Veggene nær halsen er brattere enn rasvinkelen (kan tømmes)', () => {
  // Fra rad til rad skal veggen flytte seg høyst 1 celle → korn kan alltid gli diagonalt.
  for (let y = 1; y < MID; y++) {
    const a = halfWidth(rowDistance(y - 1));
    const b = halfWidth(rowDistance(y));
    if (a < 0 || b < 0 || b > a) continue; // bare den smalnende delen (traktdelen)
    assert.ok(Math.floor(a) - Math.floor(b) <= 1, `rad ${y}: for slak vegg`);
  }
});

test('§1 Halsen er bare noen få korn bred', () => {
  let w = 0;
  for (let x = 0; x < GRID_W; x++) w += MASK[(MID - 1) * GRID_W + x];
  assert.ok(w >= 1 && w <= 5, `halsbredde ${w}`);
});

// ── SandGrid: §2, §4, §5, §6, §7, §9 ─────────────────────────────────────

test('§2 Ingen korn forsvinner eller oppstår under en hel kjøring med snuing', () => {
  const g = new SandGrid({ seed: 7 });
  const c = new SandClock(20);
  const total = g.total;
  run(c, g, 6);
  assert.equal(g.recount().total, total);
  c.flip(); g.rotate180();
  run(c, g, 3);
  assert.equal(g.recount().total, total);
  assert.equal(g.recount().top, g.topCount, 'topCount stemmer med opptelling');
});

test('§3 Kornene i toppen følger klokken (korn = tid)', () => {
  const g = new SandGrid({ seed: 3 });
  const c = new SandClock(20);
  const { maxLag } = run(c, g, 15);
  assert.ok(maxLag <= 3, `kornene henger etter klokken med ${maxLag}`);
  const expected = g.targetFor(c.topFraction);
  assert.ok(g.topCount >= expected && g.topCount - expected <= 3);
});

test('§5 Porten slipper ikke gjennom korn uten tid', () => {
  const g = new SandGrid({ seed: 2 });
  const before = g.topCount;
  for (let i = 0; i < 300; i++) { g.setTarget(before); g.step(); }
  assert.equal(g.topCount, before);
  assert.equal(g.recount().bottom, 0);
});

test('§4 Øvre kammer: krater/trakt midt i overflaten', () => {
  const g = new SandGrid({ seed: 11 });
  const c = new SandClock(30);
  run(c, g, 9);
  const center = topSurfaceY(g, CX);
  const side = Math.min(topSurfaceY(g, CX - 20), topSurfaceY(g, CX + 20));
  assert.ok(center > side + 5, `midten (${center}) skal ligge lavere enn sidene (${side})`);
});

test('§6 Nedre kammer: kjegle med toppen i midten', () => {
  const g = new SandGrid({ seed: 5 });
  const c = new SandClock(30);
  run(c, g, 10);
  const mid = pileHeight(g, CX);
  const side = Math.max(pileHeight(g, CX - 25), pileHeight(g, CX + 25));
  assert.ok(mid > side + 5, `midten (${mid}) skal være høyere enn sidene (${side})`);
});

test('§9 Ferdig: øvre kammer er helt tomt', () => {
  const g = new SandGrid({ seed: 9 });
  const c = new SandClock(20);
  run(c, g, 23);
  assert.equal(g.recount().top, 0);
  assert.equal(g.recount().bottom, g.total);
});

test('§7 Snuing roterer sanden og bytter kammer', () => {
  const g = new SandGrid({ seed: 4 });
  const c = new SandClock(20);
  run(c, g, 5);
  const { top, bottom } = g.recount();
  c.flip(); g.rotate180();
  const after = g.recount();
  assert.equal(after.top, bottom);
  assert.equal(after.bottom, top);
  assert.equal(g.topCount, after.top);
  // Etter snuing renner sanden igjen og følger den nye tiden
  const { maxLag } = run(c, g, 6);
  assert.equal(g.recount().total, g.total);
  const target = g.targetFor(c.topFraction);
  assert.ok(g.topCount - target <= 3, `henger etter med ${g.topCount - target}`);
  assert.ok(maxLag < 60, 'sanden finner fram til halsen kort etter snuing');
});

test('§8 Liggende glass: sanden raser mot siden, men ingenting renner gjennom halsen', () => {
  const g = new SandGrid({ seed: 8 });
  const c = new SandClock(20);
  run(c, g, 5);
  const before = g.recount();
  const snapshot = g.cells.slice();
  for (let i = 0; i < 240; i++) g.step('side');
  const after = g.recount();
  assert.deepEqual(after, before, 'ingen korn krysser halsen mens glasset ligger');
  assert.equal(g.topCount, after.top);
  let moved = 0;
  for (let i = 0; i < snapshot.length; i++) if (snapshot[i] !== g.cells[i]) moved++;
  assert.ok(moved > 200, `sanden skal rase mot siden (endrede celler: ${moved})`);
  // Reis opp igjen → sanden renner videre og følger klokken
  run(c, g, 4);
  assert.equal(g.recount().total, g.total);
  assert.ok(g.topCount - g.targetFor(c.topFraction) <= 3);
});

test('Bakgrunnsfane: stort etterslep tas igjen med fastForward', () => {
  const g = new SandGrid({ seed: 6 });
  const c = new SandClock(60);
  c.tick(30);  // 30 s uten simulering
  g.setTarget(g.targetFor(c.topFraction));
  g.step();
  const target = g.targetFor(c.topFraction);
  assert.ok(g.topCount - target <= 60, `etterslep ${g.topCount - target}`);
  assert.equal(g.recount().total, g.total);
});
