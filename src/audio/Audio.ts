export class GameAudio {
  private ctx: AudioContext | null = null;
  private fireGain: GainNode | null = null;
  private fireSrc: AudioBufferSourceNode | null = null;
  enabled = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state !== "running") {
      await this.ctx.resume();
    }
    this.enabled = true;
    this.startFireLoop();
  }

  private noiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private envGain(duration: number, peak: number): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    g.connect(ctx.destination);
    return g;
  }

  footstep(surface: "dirt" | "wood" | "stone" | "ice" | "grass", weight: number): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    const freq = surface === "ice" ? 1800 : surface === "stone" ? 900 : surface === "wood" ? 500 : 280;
    filter.frequency.value = freq;
    const g = this.envGain(0.09, 0.08 + weight * 0.04);
    src.connect(filter);
    filter.connect(g);
    src.start();
  }

  slash(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.12);
    const g = this.envGain(0.13, 0.07);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  }

  impact(kind: "stone" | "ice" | "wood", speed: number): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const energy = Math.max(0.15, Math.min(1.4, speed / 9));
    if (kind === "ice") {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(0.08);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1800 + energy * 900;
      const g = this.envGain(0.08, 0.05 + energy * 0.08);
      src.connect(filter);
      filter.connect(g);
      src.start();
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = kind === "wood" ? "triangle" : "sine";
    const base = kind === "wood" ? 140 : 78;
    osc.frequency.setValueAtTime(base + energy * 30, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(36, ctx.currentTime + 0.16);
    const g = this.envGain(0.16, 0.06 + energy * 0.12);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    if (kind === "stone" && energy > 0.55) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(0.07);
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 900;
      const ng = this.envGain(0.07, 0.03 + energy * 0.04);
      src.connect(filter);
      filter.connect(ng);
      src.start();
    }
  }

  crunch(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.09);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420;
    const g = this.envGain(0.1, 0.16);
    src.connect(filter);
    filter.connect(g);
    src.start();
  }

  thud(heavy: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(heavy ? 70 : 110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.18);
    const g = this.envGain(0.2, heavy ? 0.18 : 0.1);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  }

  ogreSlam(slam: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(slam ? 42 : 58, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(24, ctx.currentTime + 0.38);
    const g = this.envGain(0.42, slam ? 0.28 : 0.2);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.44);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;
    const ng = this.envGain(0.24, 0.16);
    src.connect(filter);
    filter.connect(ng);
    src.start();
  }

  shatter(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.16);
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1200;
    const g = this.envGain(0.16, 0.12);
    src.connect(filter);
    filter.connect(g);
    src.start();
  }

  iceShatter(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 2400;
    const noiseGain = this.envGain(0.2, 0.14);
    src.connect(filter);
    filter.connect(noiseGain);
    src.start();
    const chimes = [1860, 2480, 3120, 3940, 4720];
    chimes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      const t0 = ctx.currentTime + i * 0.018;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, t0 + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    });
  }

  frostbolt(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.22);
    const g = this.envGain(0.24, 0.06);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  }

  chime(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(990, ctx.currentTime + 0.08);
    const g = this.envGain(0.28, 0.08);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  }

  koBell(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 0.5);
    const g = this.envGain(0.55, 0.12);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  }

  private startFireLoop(): void {
    if (!this.ctx || this.fireSrc) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1.5);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.value = 0.025;
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start();
    this.fireSrc = src;
    this.fireGain = g;
  }

  setFireLevel(level: number): void {
    if (this.fireGain) this.fireGain.gain.value = 0.01 + level * 0.03;
  }

  chestCreak(rarity: "common" | "uncommon" | "rare" | "epic" | "legendary"): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const dur = rarity === "legendary" ? 1.15 : rarity === "epic" ? 0.9 : rarity === "rare" ? 0.7 : rarity === "uncommon" ? 0.48 : 0.28;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(dur);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(rarity === "common" ? 420 : rarity === "uncommon" ? 280 : 180, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(rarity === "legendary" ? 70 : 110, ctx.currentTime + dur);
    filter.Q.value = rarity === "common" ? 1.2 : 2.4;
    const g = this.envGain(dur, rarity === "common" ? 0.07 : 0.11);
    src.connect(filter);
    filter.connect(g);
    src.start();
    if (rarity === "rare" || rarity === "epic" || rarity === "legendary") {
      const ring = ctx.createOscillator();
      ring.type = "sine";
      ring.frequency.setValueAtTime(rarity === "rare" ? 740 : 220, ctx.currentTime + 0.08);
      ring.frequency.exponentialRampToValueAtTime(rarity === "legendary" ? 90 : 160, ctx.currentTime + dur);
      const rg = this.envGain(dur, rarity === "legendary" ? 0.08 : 0.045);
      ring.connect(rg);
      ring.start();
      ring.stop(ctx.currentTime + dur);
    }
    if (rarity === "epic" || rarity === "legendary") {
      const chord = rarity === "legendary" ? [110, 164.8, 196, 246.9] : [98, 146.8];
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? "sine" : "triangle";
        const t0 = ctx.currentTime + 0.12;
        osc.frequency.setValueAtTime(freq, t0);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.exponentialRampToValueAtTime(rarity === "legendary" ? 0.05 : 0.03, t0 + 0.08);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(cg);
        cg.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      });
    }
  }

  concussionRing(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2860, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(2140, ctx.currentTime + 3.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 3.5);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 3.6);
  }

  clinkCrack(spark = false): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.09);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = spark ? 2400 : 1400;
    const g = this.envGain(0.09, spark ? 0.1 : 0.08);
    src.connect(filter);
    filter.connect(g);
    src.start();
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(spark ? 920 : 420, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(spark ? 280 : 90, ctx.currentTime + 0.08);
    const og = this.envGain(0.08, 0.05);
    osc.connect(og);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  }

  harvest(kind: "plant" | "crystal" | "hive"): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(kind === "crystal" ? 0.16 : 0.12);
    const filter = ctx.createBiquadFilter();
    filter.type = kind === "crystal" ? "highpass" : "bandpass";
    filter.frequency.value = kind === "crystal" ? 1800 : kind === "hive" ? 420 : 700;
    const g = this.envGain(kind === "crystal" ? 0.16 : 0.12, 0.12);
    src.connect(filter);
    filter.connect(g);
    src.start();
    if (kind === "hive") this.buzz();
  }

  buzz(): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(240, ctx.currentTime + 0.18);
    osc.frequency.linearRampToValueAtTime(160, ctx.currentTime + 0.42);
    const g = this.envGain(0.44, 0.05);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  }

  chestSmash(metal: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = metal ? 900 : 520;
    const g = this.envGain(0.22, 0.2);
    src.connect(filter);
    filter.connect(g);
    src.start();
    const osc = ctx.createOscillator();
    osc.type = metal ? "square" : "triangle";
    osc.frequency.setValueAtTime(metal ? 160 : 110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.2);
    const og = this.envGain(0.2, 0.1);
    osc.connect(og);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  }
}
