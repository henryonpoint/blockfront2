// Small synthesised sounds (no files to load): bow twang, arrow thud, blade swish, hits.
let ac = null;
export function initSound() { if (ac || typeof AudioContext === 'undefined') return; try { ac = new AudioContext(); } catch (e) { } }
function tone(type, f0, f1, dur, vol, delay = 0) {
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, hp = 800) {
  const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; s.buffer = b; g.gain.value = vol; s.connect(f).connect(g).connect(ac.destination); s.start();
}
export function makeSfx(listener) {
  return (name, at) => {
    if (!ac || ac.state !== 'running') return;
    let v = 1; if (at && listener) { const p = listener(), d = Math.hypot(at.x - p.x, at.z - p.z); if (d > (name === 'boom' ? 400 : name === 'bow' || name === 'thud' || name === 'swish' || name === 'slash' ? 70 : 160)) return; v = 1 / (1 + d * d / (name === 'boom' ? 6000 : name === 'rifle' || name === 'smg' || name === 'plane' ? 1200 : 250)); }
    if (name === 'bow') { tone('triangle', 240, 110, 0.16, 0.22 * v); noise(0.07, 0.1 * v, 1500); }
    else if (name === 'rifle') { noise(0.16, 0.5 * v, 500); tone('square', 190, 45, 0.12, 0.22 * v); }
    else if (name === 'smg') { noise(0.07, 0.3 * v, 900); tone('square', 230, 70, 0.05, 0.12 * v); }
    else if (name === 'plane') { noise(0.06, 0.22 * v, 700); tone('sawtooth', 150, 60, 0.05, 0.1 * v); }
    else if (name === 'ping') { if (v > 0.25) tone('triangle', 2100, 900, 0.05, 0.05 * v); }
    else if (name === 'boom') { noise(0.9, 0.7 * Math.max(v, 0.15), 60); tone('sine', 90, 28, 0.7, 0.5 * Math.max(v, 0.15)); }
    else if (name === 'reload') { tone('square', 500, 380, 0.03, 0.06); tone('square', 320, 520, 0.04, 0.06, 0.35); }
    else if (name === 'thud') tone('sine', 150, 60, 0.09, 0.2 * v);
    else if (name === 'swish') noise(0.14, 0.14 * v, 1200);
    else if (name === 'slash') { noise(0.12, 0.2 * v, 900); tone('square', 320, 90, 0.08, 0.08 * v); }
    else if (name === 'hit') tone('square', 900, 600, 0.05, 0.08);
    else if (name === 'kill') { tone('square', 700, 1100, 0.07, 0.09); tone('square', 1100, 1500, 0.09, 0.09, 0.07); }
    else if (name === 'hurt') tone('sawtooth', 160, 70, 0.16, 0.18);
    else if (name === 'point') { tone('triangle', 520, 520, 0.12, 0.14); tone('triangle', 780, 780, 0.2, 0.14, 0.12); }
  };
}
