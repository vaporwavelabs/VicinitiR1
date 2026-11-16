/* ===== VICINITI sounds =====
   The app's chimes and alarms (made in the browser, no files), and the two switches in Settings: VOICE and SOUNDS.

   There is NO phone voice here any more. Every spoken line is a Piper voice, played by js/piper.js: the voice the rider
   chose says everything (its recordings, and every other line made in the same voice by the speech service, api/tts.py).
   The phone's own text-to-speech (the old CYBORG, NATURAL, TITAN, NOVA and WEST COAST styles and the PHONE VOICE pack)
   is gone: it was a different voice every time it filled in, which is what made the voice seem to change person.

   Voice.sfx(name)      play a chime; returns how long it lasts in seconds (0 when SOUNDS is off)
   Voice.speak(text,o)  kept for old callers: hands the line to the one voice (Piper)
   Voice.voiceOn()/sfxOn()   the switches (js/app.js points them at the Settings checkboxes) */
(function (w) {
  'use strict';
  let ctx = null, out = null, noise = null;
  const ac = () => {
    if (!ctx) { ctx = new (w.AudioContext || w.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const V = { sfxOn: () => true, voiceOn: () => true };

  // one tone: start time, frequency, length, wave shape, loudness, and an optional frequency to glide to
  function tone(t, f, len, type = 'square', vol = 0.12, to) {
    const c = ac(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.03);
  }
  // a sweep of filtered noise: start time, length, filter from -> to, loudness, sharpness
  function sweep(t, len, from, to, vol = 0.18, q = 6) {
    const c = ac();
    if (!noise) { noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + len + 0.05);
  }
  const SFX = {
    boot(t) { tone(t, 55, 0.9, 'sawtooth', 0.07, 440); tone(t + 0.05, 110, 0.85, 'square', 0.03, 880); sweep(t, 0.9, 300, 4000, 0.08, 3); tone(t + 0.95, 1568, 0.07); tone(t + 1.08, 2093, 0.16); return 1.3; },
    scan(t) { sweep(t, 0.55, 500, 5200, 0.14, 9); tone(t, 220, 0.5, 'triangle', 0.04, 1760); return 0.55; },
    lock(t) { for (let i = 0; i < 3; i++) tone(t + i * 0.11, 1568, 0.06); tone(t + 0.36, 2093, 0.22); return 0.6; },
    servo(t) { sweep(t, 0.2, 900, 2400, 0.09, 12); tone(t, 140, 0.18, 'sawtooth', 0.025, 260); return 0.2; },
    turn(t) { tone(t, 740, 0.09); tone(t + 0.12, 988, 0.14); return 0.28; },
    reroute(t) { sweep(t, 0.35, 2600, 600, 0.12, 8); tone(t + 0.05, 988, 0.08); tone(t + 0.18, 740, 0.12); return 0.35; },
    alert(t) { for (let i = 0; i < 4; i++) tone(t + i * 0.2, i % 2 ? 660 : 880, 0.18, 'sawtooth', 0.09); return 0.8; },
    arrive(t) { tone(t, 1318, 0.2, 'triangle', 0.14); tone(t + 0.16, 988, 0.2, 'triangle', 0.14); tone(t + 0.32, 659, 0.45, 'triangle', 0.14); return 0.8; },
    tick(t) { tone(t, 3200, 0.02, 'square', 0.03); return 0.03; }
  };
  V.sfx = (name) => { if (!V.sfxOn()) return 0; try { const c = ac(); return (SFX[name] || SFX.tick)(c.currentTime + 0.01); } catch (_) { return 0; } };
  // a line to say: the one voice says it (js/piper.js). Before that file has loaded there is only the chime.
  V.speak = (text, o = {}) => { if (!text) return; if (w.Piper && w.Piper.say) w.Piper.say(text, o); else if (o.pre) V.sfx(o.pre); };
  // phones only allow sound after a tap: wake the sound engine on the first one
  V.unlock = () => { try { ac(); } catch (_) {} };
  w.Voice = V;
})(window);
