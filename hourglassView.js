// Tegner timeglasset på canvas: glass, treverk, sand og sandstråle.
//
// VIKTIG: Alt tegnes punktsymmetrisk (topp og bunn er en 180°-rotert kopi).
// Når glasset er snudd, settes CSS-rotasjonen tilbake til 0 og rutenettet
// roteres. Bare fordi tegningen er symmetrisk, synes ikke byttet.

import { GRID_W, GRID_H, CX, MID, CHAMBER_LEN, halfWidth } from './sandGrid.js';

const PAD_X = 9;
const CAP_H = 8;
const GLASS_Y0 = MID - CHAMBER_LEN;          // 5
const GLASS_Y1 = MID + CHAMBER_LEN;          // 165
const VIEW_X0 = -PAD_X;
const VIEW_X1 = GRID_W + PAD_X;
const VIEW_Y0 = GLASS_Y0 - CAP_H;
const VIEW_Y1 = GLASS_Y1 + CAP_H;
const VIEW_W = VIEW_X1 - VIEW_X0;
const VIEW_H = VIEW_Y1 - VIEW_Y0;
const CENTER_X = GRID_W / 2;                 // symmetripunkt
const CENTER_Y = MID;

/** Bredde/høyde-forhold for hele tegningen. */
export const VIEW_ASPECT = VIEW_W / VIEW_H;

// Varme sandtoner (indeks 1–6 i rutenettet)
const PALETTE = [
  null,
  [233, 196, 138], [226, 185, 122], [217, 173, 107],
  [239, 207, 152], [212, 164, 99],  [229, 191, 132],
];

export class HourglassView {
  constructor(canvas, grid) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = grid;

    this.sandCanvas = document.createElement('canvas');
    this.sandCanvas.width = GRID_W;
    this.sandCanvas.height = GRID_H;
    this.sandCtx = this.sandCanvas.getContext('2d');
    this.image = this.sandCtx.createImageData(GRID_W, GRID_H);

    this.glassPath = buildGlassPath();
    this.scale = 1;
  }

  setGrid(grid) { this.grid = grid; }

  /** Tilpass canvas til gitt CSS-størrelse (px). */
  resize(cssW, cssH) {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.scale = (cssW / VIEW_W) * dpr;
  }

  draw() {
    const { ctx, scale } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, -VIEW_X0 * scale, -VIEW_Y0 * scale);

    // Glassets innside (svak tone)
    ctx.fillStyle = 'rgba(255, 248, 230, 0.07)';
    ctx.fill(this.glassPath);

    // Sand, klippet til glasset
    this._renderSand();
    ctx.save();
    ctx.clip(this.glassPath);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.sandCanvas, 0, 0);
    this._drawStream();
    ctx.restore();

    // Glass og treverk — topp/venstre tegnes, bunn/høyre er rotert kopi
    this._drawGlass();
    this._symmetric(() => this._drawHighlight());
    this._symmetric(() => this._drawPost());
    this._symmetric(() => this._drawCap());
  }

  // Tegn fn() én gang normalt og én gang rotert 180° rundt symmetripunktet.
  _symmetric(fn) {
    const { ctx } = this;
    fn();
    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.rotate(Math.PI);
    ctx.translate(-CENTER_X, -CENTER_Y);
    fn();
    ctx.restore();
  }

  _renderSand() {
    const { cells } = this.grid;
    const data = this.image.data;
    for (let i = 0, p = 0; i < cells.length; i++, p += 4) {
      const c = cells[i];
      if (!c) { data[p + 3] = 0; continue; }
      const rgb = PALETTE[c];
      // Overflatekorn (tomt over) får litt lys — gir sanden struktur
      const lit = i >= GRID_W && !cells[i - GRID_W] ? 14 : 0;
      data[p] = Math.min(255, rgb[0] + lit);
      data[p + 1] = Math.min(255, rgb[1] + lit);
      data[p + 2] = Math.min(255, rgb[2] + lit);
      data[p + 3] = 255;
    }
    this.sandCtx.putImageData(this.image, 0, 0);
  }

  // Den tynne, jevne strålen fra halsen ned til toppen av haugen (§5)
  _drawStream() {
    if (!this.grid.flowing) return;
    const { ctx } = this;
    const yEnd = this.grid.pileTopBelowNeck();
    const grad = ctx.createLinearGradient(0, MID, 0, yEnd);
    grad.addColorStop(0, 'rgba(226, 185, 122, 0.85)');
    grad.addColorStop(1, 'rgba(226, 185, 122, 0.45)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(CX + 0.5, MID);
    ctx.lineTo(CX + 0.5, yEnd);
    ctx.stroke();
  }

  _drawGlass() {
    const { ctx } = this;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.18)';
    ctx.lineWidth = 3;
    ctx.stroke(this.glassPath);
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.6)';
    ctx.lineWidth = 0.9;
    ctx.stroke(this.glassPath);
  }

  // Myk lysrefleks i øvre venstre bulb (rotert kopi havner nede til høyre)
  _drawHighlight() {
    const { ctx } = this;
    ctx.beginPath();
    for (let d = 72; d >= 44; d -= 1) {
      const x = CX - halfWidth(d) * 0.78;
      const y = MID - d;
      if (d === 72) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  _drawPost() {
    const { ctx } = this;
    const x0 = VIEW_X0 + 2, w = 3.2;
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, '#5a3520');
    g.addColorStop(0.45, '#a8703f');
    g.addColorStop(1, '#5a3520');
    ctx.fillStyle = g;
    ctx.fillRect(x0, GLASS_Y0, w, GLASS_Y1 - GLASS_Y0);
    // Små dreide ringer på stolpen
    ctx.fillStyle = '#6e4428';
    for (const y of [GLASS_Y0 + 6, MID - 1.5, MID + 0.5, GLASS_Y1 - 7]) {
      roundRect(ctx, x0 - 0.6, y, w + 1.2, 1, 0.5);
      ctx.fill();
    }
  }

  _drawCap() {
    const { ctx } = this;
    const y0 = VIEW_Y0, h = CAP_H;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, '#7a4a2a');
    g.addColorStop(0.35, '#b47a45');
    g.addColorStop(0.7, '#8a5532');
    g.addColorStop(1, '#5a3520');
    ctx.fillStyle = g;
    roundRect(ctx, VIEW_X0, y0, VIEW_W, h, 2.5);
    ctx.fill();
    // Tynn gullkant der glasset møter lokket
    const hw = halfWidth(CHAMBER_LEN - 0.01) + 2;
    ctx.fillStyle = 'rgba(232, 190, 90, 0.9)';
    roundRect(ctx, CENTER_X - hw, GLASS_Y0 - 1, hw * 2, 1.4, 0.7);
    ctx.fill();
  }
}

// Glassets kontur. Celler i rad med halvbredde hw dekker [CX-hw, CX+1+hw].
function buildGlassPath() {
  const p = new Path2D();
  const left = [], right = [];
  for (let y = GLASS_Y0; y <= GLASS_Y1; y += 0.5) {
    const d = Math.min(Math.abs(y - MID), CHAMBER_LEN - 0.01);
    const hw = halfWidth(d);
    left.push([CX - hw, y]);
    right.push([CX + 1 + hw, y]);
  }
  p.moveTo(left[0][0], left[0][1]);
  for (const [x, y] of left) p.lineTo(x, y);
  for (let k = right.length - 1; k >= 0; k--) p.lineTo(right[k][0], right[k][1]);
  p.closePath();
  return p;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
