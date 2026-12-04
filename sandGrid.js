// Sandfysikk som cellulær automat — ren logikk uten DOM.
//
// Rutenettet er GRID_W × GRID_H celler. Hver celle er tom (0) eller har ett
// sandkorn (1–6 = fargevariant). Tyngdekraften peker alltid mot økende y.
// Når timeglasset snus, roteres hele rutenettet 180° (cells.reverse()).
//
// Krateret i øvre kammer og kjeglen i nedre kammer er IKKE kodet inn —
// de oppstår av bevegelsesreglene, slik som i et ekte timeglass (CLAUDE.md §4–§6).

export const GRID_W = 97;               // odde → én midtkolonne
export const GRID_H = 170;              // jevn → midtlinje mellom to rader
export const CX = (GRID_W - 1) / 2;     // 48: midtkolonnen
export const MID = GRID_H / 2;          // 85: rader < MID tilhører øvre kammer
export const CHAMBER_LEN = 80;          // rader fra midtlinjen til lokket

// Glassgeometri (enheter = celler)
const NECK_HW = 1;          // halsens halvbredde → 3 celler bred
const NECK_HALF_LEN = 3;    // halsen er 6 rader lang
const CONE_SLOPE = 0.8;     // < 1: brattere enn rasvinkelen → alt renner ut
const BULB_HW = 43;         // største halvbredde
const BULB_C = 50;          // avstand fra midtlinjen til bulbens «ekvator»
const BULB_R = 45;          // vertikal radius for avrundingen mot lokket

// Bevegelse (per simuleringssteg, 60 steg/s)
const G = 0.25;             // tyngdeakselerasjon (celler/steg²)
const VMAX = 8;             // maks fallfart (celler/steg)
const ROLL_V = 1;           // fart som trengs for å rulle 2 til siden
const ROLL_DAMP = 0.7;      // energitap per rullebevegelse (uelastisk)
const FF_THRESHOLD = 60;    // så mye etterslep før vi hopper rett frem

/**
 * Glassets halvbredde (i celler) som funksjon av avstanden d fra midtlinjen.
 * Kjegleformet trakt nær halsen, avrundet bulb mot lokket. Returnerer -1
 * utenfor glasset.
 */
export function halfWidth(d) {
  if (d >= CHAMBER_LEN) return -1;
  if (d <= NECK_HALF_LEN) return NECK_HW;
  const cone = NECK_HW + CONE_SLOPE * (d - NECK_HALF_LEN);
  let bulb = BULB_HW;
  if (d > BULB_C) {
    const u = (d - BULB_C) / BULB_R;
    bulb = BULB_HW * Math.sqrt(Math.max(0, 1 - u * u));
  }
  return Math.min(cone, bulb);
}

/** Avstand fra midtlinjen til midten av rad y. */
export function rowDistance(y) {
  return Math.abs(y + 0.5 - MID);
}

/** Liten deterministisk PRNG (mulberry32) for reproduserbare tester. */
export function makeRng(seed = (Math.random() * 2 ** 32) >>> 0) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMask() {
  const mask = new Uint8Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    const hw = halfWidth(rowDistance(y));
    if (hw < 0) continue;
    for (let x = 0; x < GRID_W; x++) {
      if (Math.abs(x - CX) <= hw) mask[y * GRID_W + x] = 1;
    }
  }
  return mask;
}

export const MASK = buildMask();

export class SandGrid {
  /**
   * @param {object} [opts]
   * @param {number} [opts.fill=0.55]  andel av øvre kammer som fylles med sand
   * @param {number} [opts.seed]       frø for tilfeldighet (tester)
   */
  constructor({ fill = 0.55, seed } = {}) {
    this.W = GRID_W;
    this.H = GRID_H;
    this.mask = MASK;
    this.cells = new Uint8Array(GRID_W * GRID_H);
    this.vel = new Float32Array(GRID_W * GRID_H);
    this.rng = makeRng(seed);
    this.credit = 0;         // hvor mange korn som får passere halsen nå
    this.stepCount = 0;
    this.lastFlowStep = -Infinity;
    this._fillTop(fill);
    this.total = this.recount().top;
    this.topCount = this.total;
  }

  // Fyll øvre kammer nedenfra (fra halsen og oppover), rad for rad.
  _fillTop(fill) {
    let topArea = 0;
    for (let i = 0; i < MID * GRID_W; i++) topArea += this.mask[i];
    let left = Math.floor(topArea * fill);
    for (let y = MID - 1; y >= 0 && left > 0; y--) {
      const row = [];
      for (let x = 0; x < GRID_W; x++) if (this.mask[y * GRID_W + x]) row.push(x);
      if (row.length <= left) {
        for (const x of row) this.cells[y * GRID_W + x] = this._grainColor();
        left -= row.length;
      } else {
        // Delvis rad: legg kornene midt på → en liten forhøyning
        const start = Math.floor((row.length - left) / 2);
        for (let k = start; k < start + left; k++) this.cells[y * GRID_W + row[k]] = this._grainColor();
        left = 0;
      }
    }
  }

  _grainColor() { return 1 + Math.floor(this.rng() * 6); }

  /** Tell kornene i hvert kammer (brukes av tester og for kontroll). */
  recount() {
    let top = 0, bottom = 0;
    const split = MID * GRID_W;
    for (let i = 0; i < this.cells.length; i++) {
      if (!this.cells[i]) continue;
      if (i < split) top++; else bottom++;
    }
    return { top, bottom, total: top + bottom };
  }

  /** Antall korn som skal ligge i toppen akkurat nå (fra klokken). */
  setTarget(targetTop) {
    this.credit = Math.max(0, this.topCount - targetTop);
    if (this.credit > FF_THRESHOLD) this.fastForward(this.credit - Math.floor(FF_THRESHOLD / 2));
  }

  /** Mål for antall korn i toppen gitt andelen tid som gjenstår. */
  targetFor(topFraction) {
    return Math.ceil(this.total * topFraction - 1e-9);
  }

  /** Er sanden i bevegelse gjennom halsen nå? (for strålen i tegningen) */
  get flowing() { return this.stepCount - this.lastFlowStep < 8; }

  _free(x, y) {
    if (x < 0 || x >= GRID_W || y < 0 || y >= GRID_H) return false;
    const i = y * GRID_W + x;
    return this.mask[i] === 1 && this.cells[i] === 0;
  }

  _move(i, j, v, crossed) {
    this.cells[j] = this.cells[i];
    this.cells[i] = 0;
    this.vel[j] = v;
    this.vel[i] = 0;
    if (crossed) {
      this.credit--;
      this.topCount--;
      this.lastFlowStep = this.stepCount;
    }
  }

  // Koordinater i et steg: a = langs tyngdekraften (øker «nedover»), b = på tvers.
  //   'down': tyngdekraft mot +y (glasset står)   → a = y, b = x
  //   'side': tyngdekraft mot +x (glasset ligger) → a = x, b = y
  _index(a, b) { return this._side ? b * GRID_W + a : a * GRID_W + b; }

  _freeAB(a, b) {
    if (a < 0 || b < 0 || a >= this._A || b >= this._B) return false;
    const i = this._index(a, b);
    return this.mask[i] === 1 && this.cells[i] === 0;
  }

  // Får et korn gå fra rad y0 til rad y1? Porten i halsen:
  // stående glass → bare topp→bunn, og bare med kreditt; liggende → stengt.
  _gateAllows(y0, y1) {
    if ((y0 < MID) === (y1 < MID)) return true;
    return !this._side && this.credit > 0;
  }

  _tryStepAB(i, y0, ta, tb, v) {
    if (!this._freeAB(ta, tb)) return false;
    const y1 = this._side ? tb : ta;
    if (!this._gateAllows(y0, y1)) return false;
    this._move(i, this._index(ta, tb), v, (y0 < MID) !== (y1 < MID));
    return true;
  }

  /**
   * Ett simuleringssteg (1/60 s).
   * @param {'down'|'side'} gravity  'side' når glasset ligger (CLAUDE.md §8)
   */
  step(gravity = 'down') {
    const { cells, vel, rng } = this;
    const side = gravity === 'side';
    this._side = side;
    this._A = side ? GRID_W : GRID_H;
    this._B = side ? GRID_H : GRID_W;
    const A = this._A, B = this._B;
    this.stepCount++;

    // Fra «bunnen» og opp: et korn som flytter seg ned, behandles ikke to ganger.
    for (let a = A - 2; a >= 0; a--) {
      const fwd = rng() < 0.5;
      for (let k = 0; k < B; k++) {
        const b = fwd ? k : B - 1 - k;
        const i = this._index(a, b);
        if (!cells[i]) continue;
        const y0 = side ? b : a;

        const v = Math.min(VMAX, vel[i] + G);

        // 1) Fritt fall: flere celler per steg når farten er høy
        const maxSteps = Math.max(1, Math.floor(v));
        let na = a;
        for (let s = 1; s <= maxSteps; s++) {
          const ta = a + s;
          if (!this._freeAB(ta, b)) break;
          if (!this._gateAllows(y0, side ? b : ta)) break;   // porten
          na = ta;
        }
        if (na > a) {
          const y1 = side ? b : na;
          this._move(i, this._index(na, b), v, (y0 < MID) !== (y1 < MID));
          continue;
        }

        // 2) Skli skrått ned (statisk rasvinkel)
        const dir = rng() < 0.5 ? -1 : 1;
        const rolled = v * ROLL_DAMP;
        if (this._tryStepAB(i, y0, a + 1, b + dir, rolled)) continue;
        if (this._tryStepAB(i, y0, a + 1, b - dir, rolled)) continue;

        // 3) Korn med fart ruller lenger (dynamisk rasvinkel)
        if (v > ROLL_V) {
          if (this._freeAB(a, b + dir) && this._tryStepAB(i, y0, a + 1, b + 2 * dir, rolled)) continue;
          if (this._freeAB(a, b - dir) && this._tryStepAB(i, y0, a + 1, b - 2 * dir, rolled)) continue;
        }

        // 4) I ro — uelastisk, ingen sprett
        vel[i] = 0;
      }
    }
  }

  /** Snu timeglasset 180°: nøyaktig rotasjon av rutenettet. */
  rotate180() {
    this.cells.reverse();
    this.vel.fill(0);
    this.topCount = this.total - this.topCount;
    this.credit = 0;
    this.lastFlowStep = -Infinity;
  }

  /**
   * Flytt n korn direkte fra toppen til haugen i bunnen (f.eks. etter at
   * appen har ligget i bakgrunnen). Tar kornene nærmest halsen, slipper dem
   * ned på haugen og lar dem rulle til ro.
   */
  fastForward(n) {
    const tops = [];
    for (let i = 0; i < MID * GRID_W; i++) if (this.cells[i]) tops.push(i);
    tops.sort((a, b) => {
      const ya = (a / GRID_W) | 0, yb = (b / GRID_W) | 0;
      if (ya !== yb) return yb - ya;
      return Math.abs((a % GRID_W) - CX) - Math.abs((b % GRID_W) - CX);
    });
    n = Math.min(n, tops.length);
    for (let k = 0; k < n; k++) {
      const i = tops[k];
      const color = this.cells[i];
      this.cells[i] = 0;
      this.vel[i] = 0;
      this._dropSettled(color);
    }
    this.topCount -= n;
    this.credit = Math.max(0, this.credit - n);
  }

  _dropSettled(color) {
    let x = CX, y = MID;
    if (!this._free(x, y)) {
      // Bunnen er full helt opp til halsen — legg kornet der det er plass
      for (let i = this.cells.length - 1; i >= MID * GRID_W; i--) {
        if (this.mask[i] && !this.cells[i]) { this.cells[i] = color; return; }
      }
      return;
    }
    for (;;) {
      if (this._free(x, y + 1)) { y++; continue; }
      const dir = this.rng() < 0.5 ? -1 : 1;
      if (this._free(x + dir, y + 1)) { x += dir; y++; continue; }
      if (this._free(x - dir, y + 1)) { x -= dir; y++; continue; }
      break;
    }
    this.cells[y * GRID_W + x] = color;
  }

  /** Høyeste korn i en kolonne under halsen (der strålen treffer). */
  pileTopBelowNeck(x = CX) {
    for (let y = MID + NECK_HALF_LEN; y < GRID_H; y++) {
      const i = y * GRID_W + x;
      if (!this.mask[i] || this.cells[i]) return y;
    }
    return GRID_H;
  }
}
