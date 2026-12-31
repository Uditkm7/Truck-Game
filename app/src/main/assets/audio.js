// Highway Dhaba 3D — 100% Procedural Web Audio API Sound Engine (Zero external MP3 files)
// Synthesizes: Diesel truck engine + turbo whine, filtered rain ambience (muffled in Cabin view),
// iconic dual-tone Indian truck pressure horn, pothole thud, collision scrape, Dhaba chime & pass whoosh.

(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.unlocked = false;
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineGain = null;
      this.engineFilter = null;
      this.rainSource = null;
      this.rainFilter = null;
      this.rainGain = null;
      this.hornOscs = [];
      this.hornGain = null;
      this.hornActive = false;
      this.master = null;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.65 : 0.0;
        this.master.connect(this.ctx.destination);

        // --- Diesel Engine Synth ---
        this.engineFilter = this.ctx.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.frequency.value = 180;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.001;

        this.engineOsc1 = this.ctx.createOscillator();
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc1.frequency.value = 46;

        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'triangle';
        this.engineOsc2.frequency.value = 23;

        this.engineOsc1.connect(this.engineFilter);
        this.engineOsc2.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);
        this.engineOsc1.start();
        this.engineOsc2.start();

        // --- Rain Ambience (looping filtered pink-ish noise) ---
        const bufLen = this.ctx.sampleRate * 2;
        const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufLen; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.14) * 0.7;
        }
        this.rainSource = this.ctx.createBufferSource();
        this.rainSource.buffer = noiseBuf;
        this.rainSource.loop = true;

        this.rainFilter = this.ctx.createBiquadFilter();
        this.rainFilter.type = 'bandpass';
        this.rainFilter.frequency.value = 1400;
        this.rainFilter.Q.value = 0.55;

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0.14;

        this.rainSource.connect(this.rainFilter);
        this.rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.master);
        this.rainSource.start();

        this.unlocked = true;
      } catch (e) {
        console.warn('WebAudio init skipped:', e);
      }
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.enabled ? 0.65 : 0.0, this.ctx.currentTime, 0.05);
      }
    }

    update(speedKmh, throttle, inCabin, rainLevel, isPlaying) {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const rpmNorm = Math.min(1.0, (speedKmh % 26) / 26 * 0.55 + (speedKmh / 115) * 0.45);
      const baseFreq = 38 + rpmNorm * 62 + throttle * 16;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(inCabin ? 150 + rpmNorm * 180 : 210 + rpmNorm * 320, now, 0.08);
      const engVol = isPlaying ? (0.09 + throttle * 0.09 + (speedKmh / 120) * 0.06) : 0.035;
      this.engineGain.gain.setTargetAtTime(engVol, now, 0.12);

      // Rain muffled inside cabin, crisper in chase/low view
      this.rainFilter.frequency.setTargetAtTime(inCabin ? 680 : 1850, now, 0.15);
      this.rainGain.gain.setTargetAtTime(rainLevel * (inCabin ? 0.12 : 0.22), now, 0.18);
    }

    setHorn(active) {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      if (active && !this.hornActive) {
        this.hornActive = true;
        const now = this.ctx.currentTime;
        this.hornGain = this.ctx.createGain();
        this.hornGain.gain.setValueAtTime(0.001, now);
        this.hornGain.gain.exponentialRampToValueAtTime(0.24, now + 0.04);

        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 1150;

        // Dual-tone classic Indian pressure horn interval (F4 + A4 + C5 harmonic)
        const freqs = [349.2, 440.0, 293.6];
        this.hornOscs = freqs.map((f) => {
          const osc = this.ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 0.96, now);
          osc.frequency.linearRampToValueAtTime(f, now + 0.06);
          osc.connect(filt);
          osc.start(now);
          return osc;
        });
        filt.connect(this.hornGain);
        this.hornGain.connect(this.master);
      } else if (!active && this.hornActive) {
        this.hornActive = false;
        const now = this.ctx.currentTime;
        if (this.hornGain) {
          this.hornGain.gain.setTargetAtTime(0.0001, now, 0.04);
        }
        const oscs = this.hornOscs;
        this.hornOscs = [];
        setTimeout(() => {
          oscs.forEach((o) => { try { o.stop(); } catch (_) {} });
        }, 180);
      }
    }

    playDhabaChime() {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.001, now + idx * 0.09);
        g.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.09 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.52);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.56);
      });
    }

    playImpact(strength) {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
      g.gain.setValueAtTime(Math.min(0.45, 0.16 + strength * 0.28), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    playOvertake() {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.16);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.22);
    }

    pause() {
      this.setHorn(false);
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  global.DhabaAudio = SoundEngine;
})(window);
