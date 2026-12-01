class SoundEngine {
  public enabled = true;
  public volume = 0.55;
  private cache = new Map<string, HTMLAudioElement>();

  private playFile(file: string, volScale = 1, playbackRate = 1) {
    if (!this.enabled || typeof window === 'undefined') return;
    try {
      let base = this.cache.get(file);
      if (!base) {
        base = new Audio(`/sfx/${file}`);
        base.preload = 'auto';
        this.cache.set(file, base);
      }
      const node = base.cloneNode(true) as HTMLAudioElement;
      node.volume = Math.max(0, Math.min(1, this.volume * volScale));
      node.playbackRate = playbackRate;
      node.play().catch(() => {});
    } catch {
      // Ignore autoplay blocks
    }
  }

  playJoin() {
    this.playFile('coins.ogg', 0.8);
  }

  playStart() {
    this.playFile('open.ogg', 0.9);
  }

  playTick(pitchBoost = 0) {
    const rate = 1 + Math.min(0.45, pitchBoost / 500);
    this.playFile('tick.ogg', 0.65, rate);
  }

  playPeg() {
    this.playFile('peg.ogg', 0.6);
  }

  playBounce() {
    this.playFile('gem.ogg', 0.75);
  }

  playEliminate() {
    this.playFile('lose.ogg', 0.9);
  }

  playHeartbeat() {
    this.playFile('boom-low.ogg', 0.85, 0.85);
  }

  playScare() {
    this.playFile('explode.ogg', 1.0, 0.9);
    this.playFile('boom-low.ogg', 1.0, 0.7);
  }

  playHatch() {
    this.playFile('reveal.ogg', 0.95);
  }

  playWin() {
    this.playFile('bigwin.wav', 1.0);
  }
}

export const sound = new SoundEngine();
