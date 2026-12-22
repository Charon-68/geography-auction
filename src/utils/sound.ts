class AuctionAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private voiceEnabled = true;
  private onAnnouncementEnd: (() => void) | null = null;

  public setAnnouncementEndHandler(fn: (() => void) | null): void {
    this.onAnnouncementEnd = fn;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    if (!val) this.cancelSpeech();
  }

  public setVoiceEnabled(val: boolean): void {
    this.voiceEnabled = val;
    if (!val) this.cancelSpeech();
  }

  private vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(pattern);
      }
    } catch {
      // gracefully ignore on unsupported platforms
    }
  }

  private speechToken = 0;

  public cancelSpeech(): void {
    this.speechToken += 1;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  public speak(phrase: string, rate = 1.08, pitch = 0.98, onEnd?: () => void, minMs = 0): void {
    this.cancelSpeech();
    const token = this.speechToken;
    const fallbackMs = Math.max(1500, Math.min(4800, phrase.length * 75));

    let fired = false;
    const finish = () => {
      if (fired || token !== this.speechToken) return;
      fired = true;
      onEnd?.();
    };

    if (!this.enabled || !this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (onEnd) {
        window.setTimeout(finish, Math.max(1450, minMs, Math.min(2600, phrase.length * 52)));
      }
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(phrase);
      utter.rate = rate;
      utter.pitch = pitch;
      utter.volume = 0.88;
      if (onEnd) {
        const startedAt = performance.now();
        utter.onend = () => window.setTimeout(finish, Math.max(340, minMs - (performance.now() - startedAt)));
        window.setTimeout(finish, fallbackMs + 700); // also when the voice fails, so banners stay readable
      }
      window.speechSynthesis.speak(utter);
    } catch {
      if (onEnd) {
        window.setTimeout(finish, 1450);
      }
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Soft squishy bubble-pop click for tactile jelly buttons & controls */
  public playClick(): void {
    const ctx = this.getContext();
    this.vibrate(8);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** Ultra-delicate glass tick on hover */
  public playHover(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.012, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Crisp detent snap for switches & mode toggles */
  public playToggle(on = true): void {
    const ctx = this.getContext();
    this.vibrate(14);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 420 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 680 : 220, now + 0.065);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.065, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Dramatic unveiling chord for each incoming lot */
  public playReveal(): void {
    const ctx = this.getContext();
    this.vibrate(16);
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [196, 293.66, 369.99, 440];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.065);
      gain.gain.setValueAtTime(0.0001, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.045, now + i * 0.065 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.7);
    });
  }

  /** Escalating chime when a player bids or raises */
  public playBid(intensity = 0): void {
    const ctx = this.getContext();
    this.vibrate(18);
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 350 + Math.min(intensity, 12) * 32;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.075);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Soft hollow drop on pass */
  public playPass(): void {
    const ctx = this.getContext();
    this.vibrate(10);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(245, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Real wooden tap cue for "Going once... (1)" / "Going twice... (2)" */
  public playGoingTap(step: 1 | 2 | 3): void {
    const ctx = this.getContext();
    this.vibrate(step === 3 ? [45, 35, 95] : step === 2 ? 32 : 20);
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = step === 1 ? 260 : step === 2 ? 330 : 185;
    const endFreq = step === 3 ? 52 : 110;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.085);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(step === 3 ? 0.28 : 0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Dramatic double wood-gavel crack + brass victory chord for SOLD! */
  public playSold(winnerName?: string, price?: number, itemName?: string): void {
    const ctx = this.getContext();
    this.vibrate([50, 45, 110]);
    if (ctx) {
      const now = ctx.currentTime;
      // Double wooden hammer knock
      [0, 0.11].forEach((offset, idx) => {
        const thud = ctx.createOscillator();
        const thudGain = ctx.createGain();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime(idx === 0 ? 185 : 155, now + offset);
        thud.frequency.exponentialRampToValueAtTime(46, now + offset + 0.09);
        thudGain.gain.setValueAtTime(0.001, now + offset);
        thudGain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.26 : 0.18, now + offset + 0.006);
        thudGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
        thud.connect(thudGain);
        thudGain.connect(ctx.destination);
        thud.start(now + offset);
        thud.stop(now + offset + 0.18);
      });

      // Crisp harmonic chord shimmer
      [293.66, 369.99, 440, 587.33].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + 0.12 + idx * 0.032);
        gain.gain.setValueAtTime(0.0001, now + 0.12 + idx * 0.032);
        gain.gain.exponentialRampToValueAtTime(0.048, now + 0.17 + idx * 0.032);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + 0.12 + idx * 0.032);
        osc.stop(now + 1.0);
      });
    }

    if (winnerName && itemName) {
      this.speak(
        // No price in Hot Potato: whoever receives the place pays nothing
        price === undefined ? `${itemName} goes to ${winnerName}.` : `Sold! ${itemName} to ${winnerName} for ${price} dollars.`,
        1.08,
        1.0,
        () => {
          this.onAnnouncementEnd?.();
        },
        2500 // time to read who pays, however short the announcement
      );
    }
  }

  /** Subtle wood-block roulette tick for suspenseful auto-pick reveal */
  public playRouletteTick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.032);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Plays a suspenseful drum-tick pulse during auto-pick countdown */
  public playAutoPickTick(slotNum: number): void {
    const ctx = this.getContext();
    this.vibrate(22);
    if (!ctx) return;
    const now = ctx.currentTime;
    const f = 220 + slotNum * 45;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playUnsold(): void {
    const ctx = this.getContext();
    this.vibrate([25, 30, 25]);
    if (ctx) {
      const now = ctx.currentTime;
      [260, 185].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);
        gain.gain.setValueAtTime(0.0001, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.12 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.3);
      });
    }
    this.speak('No bids. Passed!', 1.05, 0.92, () => {
      this.onAnnouncementEnd?.();
    });
  }

  public playScoreReveal(highScore: boolean): void {
    const ctx = this.getContext();
    this.vibrate(highScore ? [25, 20, 45] : 16);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = highScore ? [329.63, 440, 554.37, 659.25] : [293.66, 369.99, 440];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.048);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.048);
      gain.gain.exponentialRampToValueAtTime(highScore ? 0.06 : 0.04, now + idx * 0.048 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.048);
      osc.stop(now + 0.72);
    });
  }

  /** Crisp compass-ratchet tick that ascends subtly during score count-up */
  public playCountTick(progress = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = 420 + Math.min(1, Math.max(0, progress)) * 340;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.025);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.026, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Three-tier score reveal drama: low muted thud, warm chord, or blockbuster brass fanfare */
  public playTierReveal(score: number): void {
    const ctx = this.getContext();
    const tier: 'low' | 'mid' | 'high' = score >= 380 ? 'high' : score < 260 ? 'low' : 'mid';
    this.vibrate(tier === 'high' ? [28, 22, 55] : tier === 'low' ? 18 : 14);
    if (!ctx) return;
    const now = ctx.currentTime;

    if (tier === 'low') {
      [205, 162].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.075);
        osc.frequency.exponentialRampToValueAtTime(f * 0.85, now + idx * 0.075 + 0.22);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.075 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.26);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.28);
      });
      return;
    }

    const notes =
      tier === 'high'
        ? [293.66, 369.99, 440, 587.33, 739.99]
        : [293.66, 369.99, 440];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tier === 'high' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * (tier === 'high' ? 0.055 : 0.048));
      gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(tier === 'high' ? 0.068 : 0.042, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (tier === 'high' ? 0.95 : 0.65));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + (tier === 'high' ? 1.0 : 0.7));
    });
  }

  /** Subtle verdict ping when steal or overpay stamp lands */
  public playStampSlam(isSteal: boolean): void {
    const ctx = this.getContext();
    this.vibrate(isSteal ? [16, 18, 28] : 22);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSteal ? 'sine' : 'triangle';
    if (isSteal) {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.11);
    } else {
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.048, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Soft double heartbeat beat before a close sold stamp slams down */
  public playFinalHoldBeat(): void {
    const ctx = this.getContext();
    this.vibrate([22, 95, 32]);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 112 : 96, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.11);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.12 : 0.16, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  }

  /** Gentle quiet brass tap when the active player turn changes */
  public playTurnChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playVictory(): void {
    const ctx = this.getContext();
    this.vibrate([40, 40, 60, 40, 120]);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.065, now + idx * 0.085 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + 1.7);
    });
  }
}

export const audio = new AuctionAudio();
