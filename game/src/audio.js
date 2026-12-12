// Tiny WebAudio bleeps, synthesised so the game ships no sound files.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, start, length, type = 'sine', gain = 0.08) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    const t = ctx.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  } catch { /* sound is decoration; never break the game for it */ }
}

export const sounds = {
  step() { tone(220, 0, 0.05, 'triangle', 0.02); },
  bump() { tone(110, 0, 0.09, 'square', 0.04); },
  orange() { tone(660, 0, 0.12); tone(880, 0.09, 0.16); },
  hint() { tone(520, 0, 0.1, 'sine', 0.05); tone(780, 0.08, 0.14, 'sine', 0.05); },
  locked() { tone(180, 0, 0.12, 'square', 0.05); tone(150, 0.1, 0.14, 'square', 0.05); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.13, 0.28)); },
};
