class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private snowGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private iceOsc: OscillatorNode | null = null;
  private iceGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private master: GainNode | null = null;
  private loopActive = false;
  private backgrounded = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, .02);
    }
    if (muted && this.ctx) {
      this.waterGain?.gain.setTargetAtTime(0, this.ctx.currentTime, .05);
      if (this.snowGain) this.snowGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      if (this.iceGain) this.iceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  public setBackgrounded(backgrounded: boolean) {
    this.backgrounded = backgrounded;
    if (backgrounded) this.suspend();
  }

  public resume() {
    if (this.backgrounded) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public unlock() {
    if (this.backgrounded) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 1;
          this.master.connect(this.ctx.destination);
        } catch {
          // A WebView can deny audio without denying play.
          this.ctx = null;
          return;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.loopActive) {
      this.initContinuousCarve();
    }
  }

  private initContinuousCarve() {
    if (!this.ctx || this.loopActive) return;
    try {
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(this.master!);

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 520;
      windFilter.Q.value = 0.55;
      const windGain = this.ctx.createGain();
      windGain.gain.value = 0;
      whiteNoise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.master!);
      const waterFilter = this.ctx.createBiquadFilter();
      waterFilter.type = 'lowpass';
      waterFilter.frequency.value = 650;
      waterFilter.Q.value = 1.1;
      const waterGain = this.ctx.createGain();
      waterGain.gain.value = 0;
      whiteNoise.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(this.master!);
      this.waterFilter = waterFilter;
      this.waterGain = waterGain;
      whiteNoise.start();

      const iceOsc = this.ctx.createOscillator();
      iceOsc.type = 'triangle';
      iceOsc.frequency.value = 180;
      const iceGain = this.ctx.createGain();
      iceGain.gain.value = 0;
      iceOsc.connect(iceGain);
      iceGain.connect(this.master!);
      iceOsc.start();

      this.snowFilter = filter;
      this.snowGain = gain;
      this.windFilter = windFilter;
      this.windGain = windGain;
      this.iceOsc = iceOsc;
      this.iceGain = iceGain;
      this.loopActive = true;
    } catch {
      // AudioContext unavailable
    }
  }

  public updateCarve(speedNorm: number, steerAbs: number, onIce: boolean, airborne: boolean, racing: boolean) {
    if (!this.ctx || !this.snowGain || !this.snowFilter || !this.windGain || !this.windFilter || !this.iceGain || !this.iceOsc) return;
    const now = this.ctx.currentTime;
    const windTarget =
      this.muted || !racing ? 0 : Math.min(0.105, 0.012 + Math.pow(speedNorm, 1.35) * 0.068 + (airborne ? 0.018 : 0));
    this.windGain.gain.setTargetAtTime(windTarget, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(360 + speedNorm * 980, now, 0.08);

    if (this.muted || !racing || airborne) {
      this.snowGain.gain.setTargetAtTime(0, now, 0.06);
      this.iceGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const targetVol = Math.min(0.12, 0.02 + speedNorm * 0.055 + steerAbs * 0.05);
    const targetFreq = onIce ? 2200 + speedNorm * 1450 : 750 + steerAbs * 920 + speedNorm * 450;
    this.snowGain.gain.setTargetAtTime(targetVol, now, 0.05);
    this.snowFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);

    if (onIce) {
      this.iceOsc.frequency.setTargetAtTime(165 + speedNorm * 190, now, 0.06);
      this.iceGain.gain.setTargetAtTime(0.036, now, 0.06);
    } else {
      this.iceGain.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14
  ) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.master!);
    osc.start(now);
    osc.stop(now + duration);
  }

  // Reuse the runner noise source rather than allocating a buffer per wave.
  public updateWater(strength:number, foam:number) {
    if (!this.ctx || !this.waterGain || !this.waterFilter) return;
    const now=this.ctx.currentTime;
    this.waterGain.gain.setTargetAtTime(this.muted ? 0 : .29*strength,now,.095);
    this.waterFilter.frequency.setTargetAtTime(470+foam*1220,now,.053);
  }

  public playShipHorn(near:boolean) {
    if(this.muted)return;
    this.unlock();
    const ctx=this.ctx;
    if(!ctx || !this.master)return;
    // Two slightly beating reeds and a higher partial audible on phone
    // speakers. Schedule on the audio clock so a suspended page stays quiet.
    const now=ctx.currentTime;
    for(const [hz,level] of [[146,.125],[148,.07],[219,.083],[292,.04]]){
      const voice=ctx.createOscillator(),gain=ctx.createGain();
      const peak=level*(near?1:.48);
      voice.type='triangle';
      voice.frequency.setValueAtTime(hz*.971,now);
      voice.frequency.linearRampToValueAtTime(hz,now+.14);
      voice.frequency.linearRampToValueAtTime(hz*.985,now+1.36);
      gain.gain.setValueAtTime(.0001,now);
      gain.gain.linearRampToValueAtTime(peak,now+.18);
      gain.gain.linearRampToValueAtTime(peak*.75,now+.84);
      gain.gain.exponentialRampToValueAtTime(.0001,now+1.75);
      voice.connect(gain).connect(this.master);
      voice.start(now);
      voice.stop(now+1.76);
    }
  }

  public playHarbourBell() {
    // Inharmonic overtones and a short strike on the lip of the bell.
    this.playNoiseBurst(.064,2100,450,.13);
    this.playTone(392,391.7,1.56,'sine',.11);
    this.playTone(793,793,1.13,'sine',.063);
    this.playTone(1290,1289,.72,'sine',.031);
    this.playTone(1982,1982,.2,'sine',.024);
  }

  public playIceCrack() {
    this.playNoiseBurst(.24,4700,920,.4);
    this.playTone(2110,770,.113,'triangle',.13);
    this.playTone(522,310,.27,'sine',.085);
  }

  public playSnowSlide() {
    this.playNoiseBurst(.88,1430,167,.52);
    this.playTone(96,45,.51,'sine',.12);
  }

  public playSplash() {
    this.playNoiseBurst(.34,740,5200,.44);
    this.playNoiseBurst(.64,1260,240,.42);
  }

  public playClick() {
    this.playTone(540, 720, 0.05, 'triangle', 0.07);
  }

  private playNoiseBurst(duration: number, freqStart: number, freqEnd: number, volume: number) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const fade = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * fade;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master!);
    source.start(now);
  }

  public playNearMiss() {
    this.playNoiseBurst(0.22, 1650, 360, 0.13);
  }

  public playCountdown(go: boolean) {
    if (go) {
      this.playTone(587, 880, 0.24, 'triangle', 0.18);
    } else {
      this.playTone(440, 440, 0.11, 'sine', 0.12);
    }
  }

  public playCoin(combo = 1) {
    const pitchMult = 1 + Math.min(8, combo - 1) * 0.06;
    this.playTone(880 * pitchMult, 1320 * pitchMult, 0.12, 'sine', 0.12);
  }

  public playCrystal() {
    this.playTone(1046, 1568, 0.18, 'triangle', 0.14);
  }

  public playGate(combo = 1) {
    const base = 523 * (1 + Math.min(6, combo - 1) * 0.08);
    this.playTone(base, base * 1.5, 0.18, 'triangle', 0.15);
  }

  public playJump() {
    this.playTone(220, 480, 0.2, 'sine', 0.13);
  }

  public playTrick(doubleFlip = false) {
    this.playTone(660, 1180, 0.16, 'triangle', 0.15);
    setTimeout(() => this.playTone(990, 1480, 0.16, 'sine', 0.12), 70);
    if (doubleFlip) {
      setTimeout(() => this.playTone(1320, 1980, 0.18, 'triangle', 0.14), 140);
    }
  }

  public playLandingBoost() {
    this.playTone(280, 620, 0.22, 'triangle', 0.14);
  }

  public playSlipstream() {
    this.playTone(340, 680, 0.25, 'sine', 0.1);
  }

  public playOvertake() {
    this.playTone(523, 784, 0.14, 'triangle', 0.14);
    setTimeout(() => this.playTone(784, 1046, 0.2, 'triangle', 0.14), 90);
  }

  public playBoost() {
    this.playTone(130, 58, 0.28, 'sine', 0.22); // bass punch
    this.playTone(180, 560, 0.36, 'sawtooth', 0.09);
  }

  public playCrash() {
    this.playTone(150, 45, 0.26, 'sawtooth', 0.2);
  }

  public playBoostPad() {
    this.playTone(440, 1120, 0.2, 'triangle', 0.16);
    setTimeout(() => this.playTone(660, 1480, 0.18, 'sine', 0.11), 45);
  }

  public playFrostWave() {
    this.playTone(980, 260, 0.32, 'sawtooth', 0.11);
    this.playTone(1480, 740, 0.28, 'triangle', 0.12);
  }

  public playFever() {
    this.playTone(587.33, 880, 0.16, 'triangle', 0.14);
    setTimeout(() => this.playTone(880, 1174.66, 0.22, 'sine', 0.13), 80);
  }

  public playLandingSnow() {
    this.playTone(135, 52, 0.16, 'sine', 0.16);
    this.playTone(260, 95, 0.11, 'triangle', 0.08);
  }

  public playZoneTransition(phase: 'plateau' | 'canyon' | 'village') {
    if (phase === 'canyon') {
      this.playTone(987.77, 1479.98, 0.34, 'sine', 0.09);
      setTimeout(() => this.playTone(1318.51, 1975.53, 0.38, 'triangle', 0.07), 85);
    } else if (phase === 'village') {
      this.playTone(523.25, 523.25, 0.28, 'triangle', 0.09);
      setTimeout(() => this.playTone(659.25, 659.25, 0.28, 'triangle', 0.08), 80);
      setTimeout(() => this.playTone(783.99, 783.99, 0.34, 'sine', 0.08), 160);
    }
  }

  public playFinish() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.22, 'triangle', 0.14), idx * 95);
    });
  }
}

export const soundEngine = new SoundEngine();
