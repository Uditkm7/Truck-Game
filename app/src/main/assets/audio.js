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
      this.noiseBuf = null;
      this.rumbleOsc = null;
      this.rumbleGain = null;
      this.skidSource = null;
      this.skidFilter = null;
      this.skidGain = null;
      this.vehicleType = 'bike';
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
        this.noiseBuf = noiseBuf;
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

        // --- Road-Edge Rumble Strip Buzz (continuous 54Hz buzz modulated silently until needed) ---
        this.rumbleOsc = this.ctx.createOscillator();
        this.rumbleOsc.type = 'sawtooth';
        this.rumbleOsc.frequency.value = 54;
        const rumbleFilt = this.ctx.createBiquadFilter();
        rumbleFilt.type = 'lowpass';
        rumbleFilt.frequency.value = 160;
        this.rumbleGain = this.ctx.createGain();
        this.rumbleGain.gain.value = 0.0001;
        this.rumbleOsc.connect(rumbleFilt);
        rumbleFilt.connect(this.rumbleGain);
        this.rumbleGain.connect(this.master);
        this.rumbleOsc.start();

        // --- Tire Skid / Gravel Drift Noise ---
        this.skidSource = this.ctx.createBufferSource();
        this.skidSource.buffer = noiseBuf;
        this.skidSource.loop = true;
        this.skidFilter = this.ctx.createBiquadFilter();
        this.skidFilter.type = 'bandpass';
        this.skidFilter.frequency.value = 1350;
        this.skidFilter.Q.value = 3.2;
        this.skidGain = this.ctx.createGain();
        this.skidGain.gain.value = 0.0001;
        this.skidSource.connect(this.skidFilter);
        this.skidFilter.connect(this.skidGain);
        this.skidGain.connect(this.master);
        this.skidSource.start();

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

    setVehicle(type) {
      this.vehicleType = (type === 'truck') ? 'truck' : 'bike';
    }

    update(speedKmh, throttle, inCabin, rainLevel, isPlaying, rpmOverride, vehicleMode) {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      if (vehicleMode === 'truck' || vehicleMode === 'bike') this.vehicleType = vehicleMode;
      const isBike = this.vehicleType === 'bike';
      const now = this.ctx.currentTime;
      const rpmNorm = (typeof rpmOverride === 'number' && isFinite(rpmOverride))
        ? Math.max(0.05, Math.min(1.0, rpmOverride))
        : Math.min(1.0, (speedKmh % 26) / 26 * 0.55 + (speedKmh / 115) * 0.45);
      const baseFreq = isBike
        ? (64 + rpmNorm * 138 + throttle * 26)
        : (36 + rpmNorm * 72 + throttle * 14);
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(isBike ? baseFreq * 1.5 : baseFreq * 0.5, now, 0.05);
      const cut = isBike
        ? (inCabin ? 420 + rpmNorm * 580 : 540 + rpmNorm * 820)
        : (inCabin ? 140 + rpmNorm * 210 : 200 + rpmNorm * 380);
      this.engineFilter.frequency.setTargetAtTime(cut, now, 0.06);
      const engVol = isPlaying
        ? (isBike ? (0.065 + throttle * 0.08 + rpmNorm * 0.055) : (0.085 + throttle * 0.095 + rpmNorm * 0.065))
        : 0.03;
      this.engineGain.gain.setTargetAtTime(engVol, now, 0.09);

      // Rain muffled inside cabin, crisper on open bike or chase view
      const muffled = inCabin && !isBike;
      this.rainFilter.frequency.setTargetAtTime(muffled ? 680 : 1850, now, 0.15);
      this.rainGain.gain.setTargetAtTime(rainLevel * (muffled ? 0.12 : 0.22), now, 0.18);
    }

    setHorn(active) {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      if (active && !this.hornActive) {
        this.hornActive = true;
        const now = this.ctx.currentTime;
        this.hornGain = this.ctx.createGain();
        this.hornGain.gain.setValueAtTime(0.001, now);
        this.hornGain.gain.exponentialRampToValueAtTime(0.24, now + 0.04);

        const isBike = this.vehicleType === 'bike';
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = isBike ? 1750 : 1150;

        // Crisp dual-tone bike horn vs classic deep Indian truck pressure horn
        const freqs = isBike ? [415.3, 523.25] : [349.2, 440.0, 293.6];
        this.hornOscs = freqs.map((f) => {
          const osc = this.ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 0.98, now);
          osc.frequency.linearRampToValueAtTime(f, now + 0.04);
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

    playWhoosh() {
      if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(980, now);
      filt.frequency.exponentialRampToValueAtTime(220, now + 0.34);
      filt.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(now, Math.random() * 1.1, 0.4);
    }

    playThunder(intensity) {
      if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const amp = Math.min(0.45, 0.2 + (intensity || 0.7) * 0.25);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = 0.45;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(165, now);
      filt.frequency.exponentialRampToValueAtTime(48, now + 2.4);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.14);
      g.gain.exponentialRampToValueAtTime(amp * 0.55, now + 0.75);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(now, 0, 2.7);
    }

    playAirBrake() {
      if (!this.unlocked || !this.ctx || !this.enabled || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 2400;
      filt.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(now, Math.random() * 0.9, 0.35);
    }

    playGearShift() {
      if (!this.unlocked || !this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 0.09);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    setRumble(active) {
      if (!this.unlocked || !this.ctx || !this.rumbleGain) return;
      const target = (active && this.enabled) ? 0.14 : 0.0001;
      this.rumbleGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }

    setSkid(intensity, onRoad) {
      if (!this.unlocked || !this.ctx || !this.skidGain || !this.skidFilter) return;
      const now = this.ctx.currentTime;
      const clamped = this.enabled ? Math.max(0, Math.min(1, intensity || 0)) : 0;
      // High-Q screech on wet/dry tarmac; lower gritty gravel hiss off-road
      this.skidFilter.frequency.setTargetAtTime(onRoad ? 1480 + clamped * 420 : 620 + clamped * 260, now, 0.05);
      this.skidFilter.Q.setTargetAtTime(onRoad ? 3.8 : 0.9, now, 0.05);
      this.skidGain.gain.setTargetAtTime(clamped > 0.04 ? (onRoad ? clamped * 0.18 : clamped * 0.22) : 0.0001, now, 0.05);
    }

    pause() {
      this.setHorn(false);
      this.setRumble(false);
      this.setSkid(0, true);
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
