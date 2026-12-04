// Sand particle physics — pure canvas, no external dependencies.
// Canvas sits OUTSIDE the rotating CSS wrapper so gravity always points down.
// On flip: mirror particle Y positions around canvas centre (y = H/2).

const W = 200, H = 320;
const CX = W / 2;

// Hourglass geometry
const TOP_Y   = 30;   // ceiling
const BOT_Y   = 290;  // floor
const NECK_T  = 152;  // top of neck
const NECK_B  = 168;  // bottom of neck
const TOP_HW  = 52;   // chamber half-width at wide end
const NECK_HW = 5;    // neck half-width (10 px → one grain at a time)

const R       = 3;    // grain radius
const N       = 60;   // total grains
const GY      = 0.25; // gravity (px/frame²)
const GATE_Y  = NECK_T; // gate blocks non-transit grains here

function wallsAt(y) {
  if (y <= TOP_Y)                   return { l: CX - TOP_HW,  r: CX + TOP_HW  };
  if (y >= BOT_Y)                   return { l: CX - TOP_HW,  r: CX + TOP_HW  };
  if (y >= NECK_T && y <= NECK_B)   return { l: CX - NECK_HW, r: CX + NECK_HW };
  if (y < NECK_T) {
    const t  = (y - TOP_Y) / (NECK_T - TOP_Y);
    const hw = TOP_HW + t * (NECK_HW - TOP_HW);
    return { l: CX - hw, r: CX + hw };
  }
  const t  = (y - NECK_B) / (BOT_Y - NECK_B);
  const hw = NECK_HW + t * (TOP_HW - NECK_HW);
  return { l: CX - hw, r: CX + hw };
}

class Grain {
  constructor(x, y) {
    this.x        = x;
    this.y        = y;
    this.vx       = (Math.random() - 0.5) * 0.2;
    this.vy       = 0;
    this.inBottom = y > H / 2;
  }
}

export class SandSimulation {
  constructor(canvas) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.grains  = [];
    this.running = false;
    this.rafId   = null;
    this.lastTs  = null;

    this.gateOpen        = false;
    this.lastRelease     = -Infinity;
    this.releaseInterval = 1000;
    this.transit         = null; // the one grain currently flowing through neck

    const dpr = window.devicePixelRatio || 1;
    canvas.width        = W * dpr;
    canvas.height       = H * dpr;
    canvas.style.width  = W + 'px';
    canvas.style.height = H + 'px';
    this.ctx.scale(dpr, dpr);

    this._spawn();
    this._tick = this._tick.bind(this);
    this.rafId = requestAnimationFrame(this._tick);
  }

  // Place grains in top chamber without overlap.
  _spawn() {
    let tries = 0;
    while (this.grains.length < N && tries < N * 120) {
      tries++;
      const y = TOP_Y + R + 3 + Math.random() * (NECK_T - TOP_Y - R * 5);
      const { l, r } = wallsAt(y);
      if (r - l < R * 4) continue;
      const x = l + R + 2 + Math.random() * (r - l - R * 4);
      const ok = !this.grains.some(g => {
        const dx = g.x - x, dy = g.y - y;
        return dx * dx + dy * dy < (R * 2.3) ** 2;
      });
      if (ok) this.grains.push(new Grain(x, y));
    }
    // Fallback — fill remaining without gap check
    while (this.grains.length < N) {
      const y = TOP_Y + R + 3 + Math.random() * (NECK_T - TOP_Y - R * 5);
      const { l, r } = wallsAt(y);
      const x = l + R + 2 + Math.random() * Math.max(1, r - l - R * 4);
      this.grains.push(new Grain(Math.max(l + R, Math.min(r - R, x)), y));
    }
  }

  start(totalSeconds) {
    this.releaseInterval = Math.max(150, (totalSeconds / N) * 1000);
    this.lastRelease     = performance.now();
    this.gateOpen        = false;
    this.transit         = null;
    this.running         = true;
  }

  stop() { this.running = false; }

  /**
   * Flip: mirror Y coords, then redistribute grains so the number in each
   * chamber matches the actual timer fractions.
   * @param {number} topFraction  share of total sand now in top (0–1)
   */
  flip(topFraction = 0.5) {
    for (const g of this.grains) {
      g.y  = H - g.y;
      g.vy = -g.vy * 0.3;
      g.vx *= 0.5;
      g.inBottom = g.y > H / 2;
    }

    // Correct grain counts to match timer fractions
    const nTop = Math.max(0, Math.round(topFraction * N));
    const tops = this.grains.filter(g => !g.inBottom);
    const bots = this.grains.filter(g =>  g.inBottom);

    while (tops.length < nTop && bots.length > 0) {
      const g = bots.pop();
      const y = TOP_Y + R + 5 + Math.random() * (NECK_T - TOP_Y - R * 5);
      const { l, r } = wallsAt(y);
      g.y = y;  g.x = l + R + Math.random() * (r - l - R * 2);
      g.vx = 0; g.vy = 0;  g.inBottom = false;
      tops.push(g);
    }
    while (tops.length > nTop && tops.length > 0) {
      const g = tops.pop();
      const y = NECK_B + R + 5 + Math.random() * (BOT_Y - NECK_B - R * 5);
      const { l, r } = wallsAt(y);
      g.y = y;  g.x = l + R + Math.random() * (r - l - R * 2);
      g.vx = 0; g.vy = 0;  g.inBottom = true;
      bots.push(g);
    }

    this.transit     = null;
    this.gateOpen    = false;
    this.lastRelease = performance.now() + 600;
  }

  _tick(ts) {
    this.rafId = requestAnimationFrame(this._tick);
    const dt   = this.lastTs ? Math.min(ts - this.lastTs, 50) : 16;
    this.lastTs = ts;
    if (this.running) this._update(dt, ts);
    this._draw();
  }

  _update(dt, now) {
    const s = dt / 16;

    // Open gate after release interval
    if (!this.gateOpen && now - this.lastRelease >= this.releaseInterval) {
      this.gateOpen = true;
    }

    // Release: pick the lowest top-chamber grain as transit
    if (this.gateOpen && !this.transit) {
      let pick = null, maxY = -Infinity;
      for (const g of this.grains) {
        if (!g.inBottom && g.y > maxY) { pick = g; maxY = g.y; }
      }
      if (pick) {
        this.transit     = pick;
        this.transit.vy  = Math.max(this.transit.vy, 2); // nudge into neck
        this.transit.vx  = (Math.random() - 0.5) * 0.4;
        this.gateOpen    = false;
        this.lastRelease = now;
      }
    }

    // Apply physics
    for (const g of this.grains) {
      g.vy += GY * s;
      g.x  += g.vx * s;
      g.y  += g.vy * s;
      g.vx *= 0.99;
      g.vy *= 0.995;
    }

    // Enforce gate BEFORE separation so pile stays put
    this._enforceConstraints();

    // Separate grains (transit grain skipped — it phases through the pile)
    this._separate();

    // Re-enforce after separation (catches anything separation pushed out)
    this._enforceConstraints();

    // Detect transit completing neck passage
    if (this.transit && this.transit.y - R > NECK_B) {
      this.transit.inBottom = true;
      this.transit          = null;
    }
  }

  _enforceConstraints() {
    for (const g of this.grains) {
      // Gate: hard clamp — >= so grains at exactly GATE_Y-R are also caught.
      // Zero ALL downward velocity so separation impulses can't accumulate.
      if (g !== this.transit && !g.inBottom && g.y + R >= GATE_Y) {
        g.y  = GATE_Y - R;
        g.vy = Math.min(0, g.vy); // allow upward bounce, kill downward
      }
      // Hourglass walls
      const { l, r } = wallsAt(g.y);
      if (g.x - R < l) { g.x = l + R; g.vx =  Math.abs(g.vx) * 0.2; }
      if (g.x + R > r) { g.x = r - R; g.vx = -Math.abs(g.vx) * 0.2; }
      if (g.y - R < TOP_Y) { g.y = TOP_Y + R; g.vy =  Math.abs(g.vy) * 0.2; }
      if (g.y + R > BOT_Y) { g.y = BOT_Y - R; g.vy = -Math.abs(g.vy) * 0.2; }
    }
  }

  // Grain-grain separation — transit grain skipped to let it slip through the pile.
  _separate() {
    const n = this.grains.length;
    for (let i = 0; i < n; i++) {
      const a = this.grains[i];
      if (a === this.transit) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.grains[j];
        if (b === this.transit) continue;

        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const md = R * 2;
        if (d2 >= md * md || d2 < 0.001) continue;

        const d    = Math.sqrt(d2);
        const push = (md - d) * 0.45;
        const nx   = dx / d, ny = dy / d;

        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;

        // Inline gate clamp — separation must not push gated grains through the neck.
        if (a !== this.transit && !a.inBottom && a.y + R >= GATE_Y) {
          a.y = GATE_Y - R; a.vy = Math.min(0, a.vy);
        }
        if (b !== this.transit && !b.inBottom && b.y + R >= GATE_Y) {
          b.y = GATE_Y - R; b.vy = Math.min(0, b.vy);
        }

        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const imp = rv * 0.25; // reduced impulse — less downward velocity injection
          a.vx += nx * imp; a.vy += ny * imp;
          b.vx -= nx * imp; b.vy -= ny * imp;
        }
      }
    }
  }

  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);

    for (const g of this.grains) {
      const depth = g.inBottom
        ? Math.max(0, Math.min(1, (g.y - NECK_B) / (BOT_Y - NECK_B)))
        : Math.max(0, Math.min(1, (g.y - TOP_Y)  / (NECK_T - TOP_Y)));
      const cr = Math.round(232 - depth * 45);
      const cg = Math.round(193 - depth * 50);
      const cb = Math.round(130 - depth * 25);

      const grad = ctx.createRadialGradient(g.x - 0.7, g.y - 0.8, 0.2, g.x, g.y, R);
      grad.addColorStop(0, `rgb(${Math.min(255, cr+30)},${Math.min(255, cg+25)},${Math.min(255, cb+15)})`);
      grad.addColorStop(1, `rgb(${cr},${cg},${cb})`);

      ctx.beginPath();
      ctx.arc(g.x, g.y, R, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }
}
