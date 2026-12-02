class SoundEngine {
  public enabled = true;
  public volume = 0.55;
  private cache = new Map<string, HTMLAudioElement>();
  private lastPlayed = new Map<string, number>();

  private playFile(file: string, volScale = 1, minGapMs = 45) {
    if (!this.enabled || typeof window === 'undefined') return;
    const now = performance.now();
    const prev = this.lastPlayed.get(file) || 0;
    if (now - prev < minGapMs) return;
    this.lastPlayed.set(file, now);

    try {
      let base = this.cache.get(file);
      if (!base) {
        base = new Audio(`/sfx/${file}`);
        base.preload = 'auto';
        this.cache.set(file, base);
      }
      const node = base.cloneNode(true) as HTMLAudioElement;
      node.volume = Math.max(0, Math.min(1, this.volume * volScale));
      node.play().catch(() => {});
    } catch {
      // Ignore autoplay blocks
    }
  }

  playJoin() {
    this.playFile('coin.wav', 0.75, 60);
  }

  playStart() {
    this.playFile('whoosh.wav', 0.85, 100);
  }

  playTick(_pitchBoost = 0) {
    this.playFile('click.wav', 0.55, 45);
  }

  playPeg() {
    this.playFile('peg.ogg', 0.55, 55);
  }

  playBounce() {
    this.playFile('sparkle.wav', 0.7, 70);
  }

  playEliminate() {
    this.playFile('error.wav', 0.85, 120);
  }

  playHeartbeat() {
    this.playFile('boom-low.ogg', 0.7, 450);
  }

  playScare() {
    this.playFile('explode.ogg', 0.95, 150);
  }

  playHatch() {
    this.playFile('claim.wav', 0.85, 120);
  }

  playWin() {
    this.playFile('fanfare.wav', 1.0, 250);
  }
}

export const sound = new SoundEngine();
