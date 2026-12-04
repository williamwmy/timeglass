import './style.css';
import { SandClock } from './sandClock.js';
import { SandGrid } from './sandGrid.js';
import { HourglassView, VIEW_ASPECT } from './hourglassView.js';

const STEP_MS = 1000 / 60;      // fast simuleringssteg
const MAX_STEPS_PER_FRAME = 4;
const FLIP_MS = 900;
const LAY_MS = 600;

/**
 * Faser:
 *  idle      – startskjermen
 *  running   – sanden renner
 *  flipping  – glasset snus (sand og klokke står stille)
 *  lying     – glasset ligger på siden (pause, CLAUDE.md §8)
 *  finished  – øvre kammer er tomt (kan snus for å starte igjen)
 */
class TimeglassApp {
  constructor() {
    this.selectedTime = 60;
    this.phase = 'idle';
    this.clock = null;
    this.grid = null;
    this.view = null;
    this.rafId = null;
    this.lastFrame = 0;
    this.lastClock = 0;
    this.acc = 0;
    this.lieAnim = null;
    this.wakeLock = null;
    this.showCompletion = false;
    this.lieScale = 1;
    this.lyingSettled = false;

    this.$ = (id) => document.getElementById(id);
    this.startScreen = this.$('startScreen');
    this.timerScreen = this.$('timerScreen');
    this.timeButtons = document.querySelectorAll('.time-btn');
    this.minutesInput = this.$('minutes');
    this.secondsInput = this.$('seconds');
    this.timeDisplay = this.$('timeRemaining');
    this.stage = this.$('hourglassStage');
    this.hourglass = this.$('hourglass');
    this.canvas = this.$('sandCanvas');
    this.flipBtn = this.$('flipBtn');
    this.layBtn = this.$('layBtn');
    this.completion = this.$('completionMessage');

    this.frame = this.frame.bind(this);
    this.bindEvents();
    this.selectTime(60);

    new ResizeObserver(() => this.fit()).observe(this.stage);
    setInterval(() => this.backgroundTick(), 500);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.phase === 'running') this.requestWakeLock();
    });
  }

  bindEvents() {
    this.timeButtons.forEach((btn) => {
      btn.addEventListener('click', () => this.selectTime(parseInt(btn.dataset.time, 10)));
    });
    this.$('set-custom').addEventListener('click', () => {
      const total = (parseInt(this.minutesInput.value, 10) || 0) * 60
                  + (parseInt(this.secondsInput.value, 10) || 0);
      if (total > 0) this.selectTime(total);
    });
    this.$('startTimerBtn').addEventListener('click', () => this.startTimer());
    this.$('backBtn').addEventListener('click', () => this.showStartScreen());
    this.flipBtn.addEventListener('click', () => this.flip());
    this.layBtn.addEventListener('click', () => this.toggleLay());
    this.hourglass.addEventListener('click', () => this.flip());
    this.$('flipAgainBtn').addEventListener('click', (e) => { e.stopPropagation(); this.flip(); });
    this.$('newTimeBtn').addEventListener('click', (e) => { e.stopPropagation(); this.showStartScreen(); });
  }

  // ── Skjermer ───────────────────────────────────────────────────────────

  selectTime(seconds) {
    this.selectedTime = seconds;
    this.timeButtons.forEach((btn) => {
      btn.classList.toggle('active', parseInt(btn.dataset.time, 10) === seconds);
    });
    this.minutesInput.value = Math.floor(seconds / 60);
    this.secondsInput.value = seconds % 60;
    this.renderTime(seconds);
  }

  startTimer() {
    this.startScreen.classList.add('hidden');
    this.timerScreen.classList.remove('hidden');

    this.clock = new SandClock(this.selectedTime);
    this.grid = new SandGrid();
    if (!this.view) this.view = new HourglassView(this.canvas, this.grid);
    else this.view.setGrid(this.grid);
    this.fit();

    this.cancelAnimations();
    this.setPhase('running');
    this.lastClock = this.lastFrame = performance.now();
    this.acc = 0;
    if (!this.rafId) this.rafId = requestAnimationFrame(this.frame);
    this.requestWakeLock();
  }

  showStartScreen() {
    this.setPhase('idle');
    this.cancelAnimations();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.releaseWakeLock();
    this.timerScreen.classList.add('hidden');
    this.startScreen.classList.remove('hidden');
    this.renderTime(this.selectedTime);
  }

  setPhase(phase) {
    this.phase = phase;
    this.flipBtn.disabled = !(phase === 'running' || phase === 'finished');
    this.layBtn.disabled = !(phase === 'running' || phase === 'lying');
    this.layBtn.textContent = phase === 'lying' ? 'Reis opp' : 'Legg ned';
    this.hourglass.classList.toggle('can-flip', !this.flipBtn.disabled);
    const showCard = phase === 'finished' && this.showCompletion;
    this.completion.classList.toggle('hidden', !showCard);
    this.timerScreen.classList.toggle('is-finished', showCard);
  }

  // ── Løkke ──────────────────────────────────────────────────────────────

  frame(now) {
    this.rafId = requestAnimationFrame(this.frame);
    this.advanceClock(now);

    // Stående: sanden renner. Liggende: sanden raser mot siden, halsen er stengt.
    // Mens glasset er i bevegelse (snus, legges ned, reises opp) står sanden stille.
    const standing = this.phase === 'running' || this.phase === 'finished';
    const lying = this.phase === 'lying' && this.lyingSettled;
    if (standing || lying) {
      this.acc += Math.min(now - this.lastFrame, 250);
      let n = 0;
      while (this.acc >= STEP_MS && n < MAX_STEPS_PER_FRAME) {
        if (standing) {
          this.grid.setTarget(this.grid.targetFor(this.clock.topFraction));
          this.grid.step('down');
        } else {
          this.grid.step('side');
        }
        this.acc -= STEP_MS;
        n++;
      }
      if (n === MAX_STEPS_PER_FRAME) this.acc = 0;
    }
    this.lastFrame = now;

    this.view.draw();
    this.renderTime(this.clock.remaining);
  }

  // Klokken går på veggtid, også når fanen ligger i bakgrunnen.
  advanceClock(now) {
    const dt = (now - this.lastClock) / 1000;
    this.lastClock = now;
    if (this.phase !== 'running') return;
    this.clock.tick(dt);
    if (this.clock.isEmpty) this.finish();
  }

  backgroundTick() {
    if (this.phase === 'idle' || !this.clock) return;
    this.advanceClock(performance.now());
    this.renderTime(this.clock.remaining);
  }

  finish() {
    this.showCompletion = true;
    this.setPhase('finished');
    this.playChime();
    navigator.vibrate?.([200, 100, 200]);
    this.releaseWakeLock();
  }

  // ── Snu og legg ned ────────────────────────────────────────────────────

  async flip() {
    if (this.phase !== 'running' && this.phase !== 'finished') return;
    const wasFinished = this.phase === 'finished';
    this.showCompletion = false;
    this.setPhase('flipping');

    // Tidsregnskapet snus med en gang (vises i displayet), sanden når glasset er rundt
    this.clock.flip();
    this.grid.lastFlowStep = -Infinity;   // ingen stråle mens glasset er på skrå

    const anim = this.hourglass.animate([
      { transform: 'rotate(0deg) scale(1)' },
      { transform: 'rotate(90deg) scale(1.05)', offset: 0.5 },
      { transform: 'rotate(180deg) scale(1)' },
    ], { duration: FLIP_MS, easing: 'cubic-bezier(.45,0,.3,1)' });
    try { await anim.finished; } catch { return; } // avbrutt (f.eks. Tilbake)
    if (this.phase !== 'flipping') return;

    // Roter rutenettet og fjern CSS-rotasjonen i samme bilde → sømløst bytte
    this.grid.rotate180();
    this.view.draw();
    anim.cancel();

    this.lastClock = this.lastFrame = performance.now();
    this.acc = 0;
    if (this.clock.isEmpty) {
      this.setPhase('finished');
    } else {
      this.setPhase('running');
      if (wasFinished) this.requestWakeLock();
    }
  }

  async toggleLay() {
    if (this.phase === 'running') {
      this.setPhase('lying');
      this.lyingSettled = false;
      this.lieAnim = this.hourglass.animate(
        [{ transform: 'rotate(0deg) scale(1)' }, { transform: `rotate(90deg) scale(${this.lieScale})` }],
        { duration: LAY_MS, easing: 'ease-in-out', fill: 'forwards' },
      );
      const anim = this.lieAnim;
      anim.finished.then(() => {
        if (this.phase === 'lying' && this.lieAnim === anim) {
          this.lyingSettled = true;
          this.lastFrame = performance.now();
          this.acc = 0;
        }
      }, () => {});
    } else if (this.phase === 'lying') {
      this.layBtn.disabled = true;
      this.lyingSettled = false;
      const up = this.hourglass.animate(
        [{ transform: `rotate(90deg) scale(${this.lieScale})` }, { transform: 'rotate(0deg) scale(1)' }],
        { duration: LAY_MS, easing: 'ease-in-out' },
      );
      this.lieAnim?.cancel();
      this.lieAnim = null;
      try { await up.finished; } catch { return; }
      if (this.phase !== 'lying') return;
      this.lastClock = this.lastFrame = performance.now();
      this.acc = 0;
      this.setPhase('running');
    }
  }

  cancelAnimations() {
    this.hourglass.getAnimations().forEach((a) => a.cancel());
    this.lieAnim = null;
  }

  // ── Visning ────────────────────────────────────────────────────────────

  fit() {
    if (!this.view) return;
    const { width, height } = this.stage.getBoundingClientRect();
    if (!width || !height) return;
    const h = Math.min(height, width / VIEW_ASPECT) * 0.96;
    const w = h * VIEW_ASPECT;
    // Liggende glass skaleres ned så det får plass i bredden
    this.lieScale = Math.min(1, (width * 0.96) / h, height / w);
    this.hourglass.style.width = `${w}px`;
    this.hourglass.style.height = `${h}px`;
    this.view.resize(w, h);
    this.view.draw();
  }

  renderTime(seconds) {
    const s = Math.max(0, Math.ceil(seconds - 1e-6));
    const text = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    if (this.timeDisplay.textContent !== text) this.timeDisplay.textContent = text;
  }

  playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880, 1320].forEach((f, k) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + k * 0.18;
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.25);
      });
    } catch { /* lyd er valgfritt */ }
  }

  async requestWakeLock() {
    try { this.wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ikke støttet */ }
  }

  releaseWakeLock() {
    this.wakeLock?.release?.();
    this.wakeLock = null;
  }
}

window.app = new TimeglassApp();
