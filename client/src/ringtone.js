// Tiny ringtone made with the Web Audio API, so there are no audio files to ship.
let ctx = null;

export function startRingtone(mode) {
  let stopped = false;
  let timer = null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.();
  } catch {
    return () => {};
  }

  const beep = (freq, start, duration, volume) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.02);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  };

  const cycle = () => {
    if (stopped) return;
    const t = ctx.currentTime + 0.05;
    if (mode === "incoming") {
      beep(880, t, 0.25, 0.08);
      beep(660, t + 0.3, 0.25, 0.08);
      beep(880, t + 0.9, 0.25, 0.08);
      beep(660, t + 1.2, 0.25, 0.08);
    } else {
      beep(440, t, 1.0, 0.05); // soft "ringing" tone for the caller
    }
  };

  cycle();
  timer = setInterval(cycle, mode === "incoming" ? 2500 : 3000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}