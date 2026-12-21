/* Procedural Web Audio Soundscape — Zero External Audio Files */

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.windGain = null;
    this.rainGain = null;
    this.muted = false;
    this.musicMuted = false;
    this.musicAudio = null;
    this.musicTargetVol = 0.36;
    this.musicFadeRaf = null;
    this.autoplayBlocked = false;
    this.onMusicStateChange = null;
    this._unlockBound = false;
    this._onUnlockGesture = (e) => {
      if (this.musicMuted) {
        this.unbindAutoplayUnlock();
        return;
      }
      // Avoid racing with clicking the music toggle button itself
      if (e.target && typeof e.target.closest === "function" && e.target.closest('[data-action="toggle-music"]')) {
        return;
      }
      this.startMusicIfAllowed();
    };
    this.initialized = false;
    this.noiseBuffer = null;
    this.birdTimer = null;
    this.currentCondition = "clear";
    this.currentIsNight = false;
  }

  ensureMusic() {
    if (this.musicAudio) return this.musicAudio;
    const domEl = document.getElementById("bg-music");
    const el = domEl || new Audio("./assets/ebunny-dnd-acoustic-loop-622875.mp3");
    el.loop = true;
    el.preload = "auto";
    if (el.paused) el.volume = 0;
    this.musicAudio = el;
    return el;
  }

  isMusicPlaying() {
    return Boolean(this.musicAudio && !this.musicAudio.paused && !this.musicMuted);
  }

  bindAutoplayUnlock() {
    if (this._unlockBound) return;
    this._unlockBound = true;
    window.addEventListener("pointerdown", this._onUnlockGesture, { capture: true, passive: true });
    window.addEventListener("click", this._onUnlockGesture, { capture: true, passive: true });
    window.addEventListener("touchend", this._onUnlockGesture, { capture: true, passive: true });
    window.addEventListener("keydown", this._onUnlockGesture, { capture: true, passive: true });
  }

  unbindAutoplayUnlock() {
    if (!this._unlockBound) return;
    this._unlockBound = false;
    window.removeEventListener("pointerdown", this._onUnlockGesture, { capture: true });
    window.removeEventListener("click", this._onUnlockGesture, { capture: true });
    window.removeEventListener("touchend", this._onUnlockGesture, { capture: true });
    window.removeEventListener("keydown", this._onUnlockGesture, { capture: true });
  }

  fadeMusicTo(targetVol, durationMs = 550, pauseAtZero = false) {
    if (!this.musicAudio) return;
    if (this.musicFadeRaf) cancelAnimationFrame(this.musicFadeRaf);
    const startVol = this.musicAudio.volume;
    const startT = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - startT) / Math.max(1, durationMs));
      const v = startVol + (targetVol - startVol) * p;
      this.musicAudio.volume = Math.max(0, Math.min(1, v));
      if (p < 1) {
        this.musicFadeRaf = requestAnimationFrame(step);
      } else {
        this.musicFadeRaf = null;
        if (pauseAtZero && targetVol <= 0.001) {
          this.musicAudio.pause();
        }
      }
    };
    this.musicFadeRaf = requestAnimationFrame(step);
  }

  startMusicIfAllowed() {
    const el = this.ensureMusic();
    if (this.musicMuted) return;
    if (el.paused) {
      el.volume = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            this.autoplayBlocked = false;
            this.unbindAutoplayUnlock();
            if (!this.musicMuted) this.fadeMusicTo(this.musicTargetVol, 850, false);
            this.onMusicStateChange?.();
          })
          .catch(() => {
            this.autoplayBlocked = true;
            this.bindAutoplayUnlock();
            this.onMusicStateChange?.();
          });
      }
    } else {
      this.autoplayBlocked = false;
      this.unbindAutoplayUnlock();
      if (el.volume < this.musicTargetVol - 0.01) {
        this.fadeMusicTo(this.musicTargetVol, 550, false);
      }
      this.onMusicStateChange?.();
    }
  }

  setMusicMuted(muted) {
    this.musicMuted = Boolean(muted);
    if (this.musicMuted) {
      this.autoplayBlocked = false;
      this.unbindAutoplayUnlock();
      if (this.musicAudio && !this.musicAudio.paused) {
        this.fadeMusicTo(0, 350, true);
      }
      this.onMusicStateChange?.();
    } else {
      this.startMusicIfAllowed();
    }
  }

  ensureContext() {
    this.startMusicIfAllowed();
    if (this.initialized) {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Build reusable 2s pink-ish noise buffer
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.018) * 1.4;
      }

      // Soft breeze bed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.value = 340;
      windFilter.Q.value = 1.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.08;
      windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      // Rain bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = "highpass";
      rainFilter.frequency.value = 1400;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
      rainSrc.start();

      this.initialized = true;
      this.updateAmbience(this.currentCondition, this.currentIsNight);
      this.startBirdLoop();
    } catch {
      // Ignore Web Audio blocks gracefully
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  updateAmbience(condition, isNight) {
    this.currentCondition = condition || "clear";
    this.currentIsNight = Boolean(isNight);
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    const rainAmt = condition === "rain" || condition === "storm" ? 0.14 : 0.0;
    const windAmt = condition === "storm" ? 0.16 : condition === "snow" ? 0.05 : 0.075;
    this.rainGain.gain.setTargetAtTime(rainAmt, t, 0.8);
    this.windGain.gain.setTargetAtTime(windAmt, t, 0.8);
  }

  startBirdLoop() {
    if (this.birdTimer) clearInterval(this.birdTimer);
    this.birdTimer = setInterval(() => {
      if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== "running") return;
      if (this.currentIsNight || this.currentCondition === "rain" || this.currentCondition === "storm") return;
      if (Math.random() > 0.45) return;
      this.playBirdChirp();
    }, 5200);
  }

  playBirdChirp() {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const baseF = 1850 + Math.random() * 900;
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseF, t);
    osc.frequency.exponentialRampToValueAtTime(baseF * 1.28, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(baseF * 0.94, t + 0.15);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.025, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  playParchment() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(1600, t);
    flt.frequency.exponentialRampToValueAtTime(900, t + 0.14);
    flt.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(flt).connect(g).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.18);
  }

  playStamp() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Warm woody wax-seal thud + subtle golden sparkle
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);

    const chime = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    chime.type = "sine";
    chime.frequency.setValueAtTime(587.33, t + 0.04); // D5
    cg.gain.setValueAtTime(0.001, t + 0.04);
    cg.gain.linearRampToValueAtTime(0.12, t + 0.07);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    chime.connect(cg).connect(this.masterGain);
    chime.start(t + 0.04);
    chime.stop(t + 0.6);
  }

  playAchievement() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99]; // G major arpeggio
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      const st = t + i * 0.09;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.13, st + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.65);
      osc.connect(g).connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.7);
    });
  }

  playClick() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.045);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playFogReveal() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Gentle parting-mist breeze swell (~1.3s)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(280, t);
    flt.frequency.exponentialRampToValueAtTime(980, t + 0.72);
    flt.frequency.exponentialRampToValueAtTime(340, t + 1.35);
    flt.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.14, t + 0.25);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
    src.connect(flt).connect(ng).connect(this.masterGain);
    src.start(t);
    src.stop(t + 1.4);

    // Warm ascending harp triad (D4 -> A4 -> D5 -> F#5)
    const notes = [293.66, 440.0, 587.33, 739.99];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      const st = t + 0.08 + i * 0.14;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.085, st + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, st + 1.1);
      osc.connect(g).connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 1.15);
    });
  }

  playLevelUp() {
    this.ensureContext();
    if (!this.initialized || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 -> E5 -> G5 -> C6
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 3 ? "triangle" : "sine";
      const st = t + i * 0.085;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.11, st + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.72);
      osc.connect(g).connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.78);
    });
  }
}

export const audio = new AudioEngine();
