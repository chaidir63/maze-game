// Lantern Maze — all sound, synthesized with WebAudio. No audio files, no
// network: every effect is a few oscillators / filtered noise bursts built
// at call time. Silent (and safe) until the first user gesture creates the
// AudioContext, which is exactly what headless screenshots need.
export function createSfx() {
  let ctx = null;
  let master = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  /** Unlock audio on a real gesture; call from any pointer/key handler. */
  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol || 0.5, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, lowFreq) {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowFreq || 800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.4, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  return {
    unlock,
    step() { noise(0.06, 0.12, 500); },
    bump() { tone(90, 0.09, 'square', 0.25, 60); },
    ember() { tone(880, 0.12, 'sine', 0.4, 1320); },
    torch() { tone(520, 0.18, 'triangle', 0.4, 780); tone(1040, 0.22, 'sine', 0.2, 1560); },
    key() { tone(660, 0.1, 'triangle', 0.4); setTimeout(() => tone(990, 0.16, 'triangle', 0.4), 90); },
    unlockDoor() { tone(300, 0.08, 'square', 0.35, 180); setTimeout(() => tone(720, 0.14, 'triangle', 0.4), 100); },
    trap() { noise(0.25, 0.6, 300); tone(70, 0.3, 'sine', 0.6, 40); },
    compass() { tone(1200, 0.3, 'sine', 0.25, 900); },
    level() {
      [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.45), i * 110));
    },
    win() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.45), i * 130));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine', 0.4), i * 160));
    },
  };
}
