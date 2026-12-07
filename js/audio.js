class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._gestureBound = false;
    this._unlocked = false;
    this._bindFirstGestureUnlock();
  }

  _bindFirstGestureUnlock() {
    if (this._gestureBound || typeof window === 'undefined') return;
    this._gestureBound = true;
    const onFirstGesture = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        this._unlocked = true;
        window.removeEventListener('touchstart', onFirstGesture, true);
        window.removeEventListener('touchend', onFirstGesture, true);
        window.removeEventListener('pointerdown', onFirstGesture, true);
        window.removeEventListener('mousedown', onFirstGesture, true);
        window.removeEventListener('click', onFirstGesture, true);
        window.removeEventListener('keydown', onFirstGesture, true);
      }
    };
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('mousedown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this._unlocked && this.ctx) {
      try {
        const buf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        if (this.ctx.state === 'running') this._unlocked = true;
      } catch {}
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  tone({ type = 'triangle', freq = 440, endFreq = null, duration = 0.12, gain = 0.14, delay = 0 }) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  jump() {
    this.tone({ type: 'triangle', freq: 240, endFreq: 540, duration: 0.13, gain: 0.15 });
  }

  slide() {
    this.tone({ type: 'sawtooth', freq: 190, endFreq: 95, duration: 0.14, gain: 0.08 });
  }

  climb() {
    this.tone({ type: 'square', freq: 320, endFreq: 420, duration: 0.07, gain: 0.08 });
  }

  mantle() {
    this.tone({ type: 'triangle', freq: 380, endFreq: 660, duration: 0.11, gain: 0.12 });
  }

  collect() {
    this.tone({ type: 'sine', freq: 620, endFreq: 880, duration: 0.09, gain: 0.11 });
    this.tone({ type: 'sine', freq: 880, endFreq: 1180, duration: 0.1, gain: 0.09, delay: 0.06 });
  }

  boost() {
    this.tone({ type: 'sawtooth', freq: 300, endFreq: 900, duration: 0.22, gain: 0.1 });
  }

  stumble() {
    this.tone({ type: 'sawtooth', freq: 180, endFreq: 65, duration: 0.22, gain: 0.18 });
  }

  deliver() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone({ type: 'triangle', freq: n, duration: 0.16, gain: 0.14, delay: idx * 0.075 });
    });
  }

  gameover() {
    this.tone({ type: 'sawtooth', freq: 260, endFreq: 90, duration: 0.35, gain: 0.16 });
    this.tone({ type: 'square', freq: 140, endFreq: 55, duration: 0.4, gain: 0.12, delay: 0.18 });
  }

  wrench() {
    this.tone({ type: 'square', freq: 520, endFreq: 760, duration: 0.07, gain: 0.08 });
  }

  alarm() {
    this.tone({ type: 'sawtooth', freq: 440, endFreq: 310, duration: 0.18, gain: 0.1 });
  }
}

export const sound = new SoundEngine();
