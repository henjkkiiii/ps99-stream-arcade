class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public volume = 0.45;

  private getCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    delay = 0,
    gainScale = 1,
    slideTo?: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    const peak = Math.max(0.001, this.volume * 0.25 * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this.tone(523.25, 0.09, 'triangle', 0, 0.8);
    this.tone(659.25, 0.12, 'triangle', 0.06, 0.9);
  }

  playStart() {
    this.tone(440, 0.12, 'square', 0, 0.5);
    this.tone(440, 0.12, 'square', 0.18, 0.5);
    this.tone(880, 0.28, 'triangle', 0.36, 0.9);
  }

  playTick(pitchBoost = 0) {
    this.tone(680 + pitchBoost, 0.045, 'triangle', 0, 0.45);
  }

  playBounce() {
    this.tone(360, 0.09, 'sine', 0, 0.5, 580);
  }

  playEliminate() {
    this.tone(320, 0.16, 'sawtooth', 0, 0.4, 130);
  }

  playHatch() {
    this.tone(523.25, 0.1, 'triangle', 0, 0.8);
    this.tone(659.25, 0.1, 'triangle', 0.08, 0.8);
    this.tone(783.99, 0.1, 'triangle', 0.16, 0.9);
    this.tone(1046.5, 0.25, 'sine', 0.24, 1);
  }

  playWin() {
    this.tone(523.25, 0.13, 'triangle', 0, 0.9);
    this.tone(659.25, 0.13, 'triangle', 0.11, 0.9);
    this.tone(783.99, 0.13, 'triangle', 0.22, 0.9);
    this.tone(1046.5, 0.45, 'triangle', 0.33, 1.1);
  }
}

export const sound = new SoundEngine();
