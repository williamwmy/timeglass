// Tidsmodellen for timeglasset — det autoritative sandregnskapet.
// Ren logikk uten DOM, slik at den kan testes i Node.
//
// Fysikk (se CLAUDE.md §2, §3, §7):
//  - top + bottom === total til enhver tid (bevaring)
//  - sanden renner med konstant hastighet: 1 sekund sand per sekund
//  - flip() bytter kamrene; gjenstående tid = det som lå i bunnen

export class SandClock {
  constructor(totalSeconds) {
    if (!(totalSeconds > 0)) throw new RangeError('totalSeconds må være > 0');
    this.total = totalSeconds;
    this.top = totalSeconds;
    this.bottom = 0;
  }

  /** Sekunder som gjenstår = sand i øvre kammer. */
  get remaining() { return this.top; }

  /** Andel av sanden som ligger i øvre kammer (0–1). */
  get topFraction() { return this.top / this.total; }

  get isEmpty() { return this.top <= 0; }

  /** La sanden renne i dt sekunder. Returnerer hvor mye som rant. */
  tick(dt) {
    if (!(dt > 0) || this.top <= 0) return 0;
    const flow = Math.min(dt, this.top);
    this.top = Math.max(0, this.top - flow);
    this.bottom = this.total - this.top;
    return flow;
  }

  /** Snu timeglasset 180°. */
  flip() {
    this.top = this.bottom;
    this.bottom = this.total - this.top;
  }
}
