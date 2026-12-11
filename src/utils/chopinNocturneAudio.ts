/**
 * Client-side Web Audio API Grand Piano Synthesizer
 * Plays the opening 15 seconds of Frédéric Chopin — Nocturne in E-flat major, Op. 9, No. 2
 * Zero external audio files required; synthesized purely in the browser.
 */

interface NoteEvent {
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number; // 0..1
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Synthesizes a single acoustic-like piano note using multi-harmonic partials,
 * subtle string detuning, hammer-strike brightness transient, and natural exponential decay.
 */
function triggerPianoNote(
  ctx: AudioContext,
  masterGain: GainNode,
  midi: number,
  when: number,
  duration: number,
  velocity: number
): void {
  const freq = midiToFreq(midi);
  const noteGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  // Warm low-pass filter that opens on hammer strike and mellows during sustain
  filter.type = 'lowpass';
  const peakCutoff = Math.min(7200, freq * (4.2 + velocity * 3.5));
  filter.frequency.setValueAtTime(peakCutoff, when);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(380, freq * 2.1),
    when + Math.min(1.4, duration)
  );
  filter.Q.value = 0.7;

  // Fundamental + 2nd + 3rd + 4th partials for rich grand piano timbre
  const partials: { ratio: number; detuneCents: number; type: OscillatorType; amp: number }[] = [
    { ratio: 1, detuneCents: 0, type: 'triangle', amp: 0.62 },
    { ratio: 1, detuneCents: 2.2, type: 'sine', amp: 0.36 },
    { ratio: 2, detuneCents: -1.5, type: 'sine', amp: 0.28 },
    { ratio: 3, detuneCents: 1.8, type: 'sine', amp: 0.14 },
    { ratio: 4, detuneCents: -2.0, type: 'sine', amp: 0.06 },
  ];

  const peakGain = 0.24 * velocity;
  noteGain.gain.setValueAtTime(0.0001, when);
  noteGain.gain.linearRampToValueAtTime(peakGain, when + 0.014);
  noteGain.gain.exponentialRampToValueAtTime(
    Math.max(0.0008, peakGain * 0.42),
    when + Math.min(0.65, duration * 0.45)
  );
  noteGain.gain.exponentialRampToValueAtTime(0.0001, when + duration + 0.35);

  filter.connect(noteGain);
  noteGain.connect(masterGain);

  const stopAt = when + duration + 0.42;
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const pGain = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(freq * p.ratio, when);
    osc.detune.setValueAtTime(p.detuneCents, when);
    pGain.gain.setValueAtTime(p.amp, when);
    osc.connect(pGain);
    pGain.connect(filter);
    osc.start(when);
    osc.stop(stopAt);
  }
}

/**
 * Opening 15 seconds of Chopin's Nocturne Op. 9, No. 2 in E-flat major (12/8 Andante)
 * MIDI reference: Eb2=39, G2=43, Ab2=44, Bb2=46, C3=48, Eb3=51, F3=53, G3=55, Ab3=56, Bb3=58,
 * C4=60, D4=62, Eb4=63, F4=65, G4=67, Ab4=68, Bb4=70, C5=72, D5=74, Eb5=75, F5=77, G5=79, Ab5=80, Bb5=82, C6=84
 */
function buildChopinNocturneScore(): NoteEvent[] {
  const events: NoteEvent[] = [];
  // Expressive eighth-note unit (~0.36s, ~15s total for pickup + first 3.5 bars)
  const e = 0.365;

  const add = (midi: number, eighthPos: number, eighthLen: number, velocity: number) => {
    events.push({
      midi,
      startSec: eighthPos * e,
      durationSec: eighthLen * e,
      velocity,
    });
  };

  // --- Pickup (1 eighth before Bar 1) ---
  add(70, 0, 1.1, 0.55); // Bb4

  // --- Bar 1 (12 eighths: pos 1..12) ---
  // Right hand cantabile melody
  add(79, 1, 5.8, 0.82);   // G5 (dotted quarter + tie)
  add(77, 7, 1.0, 0.64);   // F5
  add(79, 8, 1.0, 0.68);   // G5
  add(77, 9, 1.0, 0.62);   // F5
  add(75, 10, 2.2, 0.72);  // Eb5
  add(70, 12, 1.0, 0.58);  // Bb4 (pickup to Bar 2)

  // Left hand 12/8 Eb major accompaniment
  add(39, 1, 2.8, 0.45); add(55, 2, 1.2, 0.32); add(58, 2, 1.2, 0.30); add(63, 2, 1.2, 0.32); add(55, 3, 1.2, 0.30); add(58, 3, 1.2, 0.28); add(67, 3, 1.2, 0.32);
  add(46, 4, 2.8, 0.42); add(56, 5, 1.2, 0.30); add(62, 5, 1.2, 0.30); add(65, 5, 1.2, 0.32); add(56, 6, 1.2, 0.28); add(62, 6, 1.2, 0.28); add(65, 6, 1.2, 0.30);
  add(48, 7, 2.8, 0.44); add(55, 8, 1.2, 0.30); add(63, 8, 1.2, 0.32); add(51, 9, 1.8, 0.36); add(55, 9, 1.2, 0.30); add(61, 9, 1.2, 0.30);
  add(44, 10, 2.8, 0.44); add(51, 11, 1.2, 0.30); add(60, 11, 1.2, 0.32); add(44, 12, 1.6, 0.36); add(53, 12, 1.2, 0.28); add(62, 12, 1.2, 0.30);

  // --- Bar 2 (12 eighths: pos 13..24) ---
  // Right hand
  add(79, 13, 2.9, 0.80);  // G5
  add(72, 16, 2.9, 0.72);  // C5
  add(84, 19, 1.1, 0.86);  // C6 (expressive leap)
  add(82, 20, 1.0, 0.76);  // Bb5
  add(80, 21, 1.0, 0.72);  // Ab5
  add(79, 22, 1.0, 0.70);  // G5
  add(77, 23, 1.0, 0.66);  // F5
  add(79, 24, 1.0, 0.68);  // G5

  // Left hand Bar 2
  add(39, 13, 2.8, 0.45); add(55, 14, 1.2, 0.30); add(58, 14, 1.2, 0.30); add(63, 14, 1.2, 0.32); add(55, 15, 1.2, 0.28); add(63, 15, 1.2, 0.30);
  add(43, 16, 2.8, 0.42); add(55, 17, 1.2, 0.30); add(59, 17, 1.2, 0.30); add(65, 17, 1.2, 0.32); add(55, 18, 1.2, 0.28); add(65, 18, 1.2, 0.30);
  add(48, 19, 2.8, 0.44); add(55, 20, 1.2, 0.30); add(63, 20, 1.2, 0.32); add(48, 21, 1.8, 0.36); add(56, 21, 1.2, 0.30); add(63, 21, 1.2, 0.30);
  add(46, 22, 2.8, 0.42); add(53, 23, 1.2, 0.30); add(62, 23, 1.2, 0.32); add(46, 24, 1.8, 0.36); add(56, 24, 1.2, 0.30); add(62, 24, 1.2, 0.30);

  // --- Bar 3 (12 eighths: pos 25..36) ---
  // Right hand
  add(75, 25, 3.0, 0.78);  // Eb5
  add(70, 28, 2.8, 0.68);  // Bb4
  add(79, 31, 2.8, 0.80);  // G5
  add(77, 34, 1.1, 0.66);  // F5
  add(75, 35, 1.1, 0.68);  // Eb5
  add(74, 36, 1.2, 0.64);  // D5

  // Left hand Bar 3
  add(39, 25, 2.8, 0.45); add(55, 26, 1.2, 0.30); add(58, 26, 1.2, 0.30); add(63, 26, 1.2, 0.32); add(55, 27, 1.2, 0.28); add(63, 27, 1.2, 0.30);
  add(46, 28, 2.8, 0.42); add(56, 29, 1.2, 0.30); add(62, 29, 1.2, 0.30); add(65, 29, 1.2, 0.32); add(56, 30, 1.2, 0.28); add(65, 30, 1.2, 0.30);
  add(39, 31, 2.8, 0.44); add(55, 32, 1.2, 0.30); add(58, 32, 1.2, 0.32); add(63, 32, 1.2, 0.30); add(55, 33, 1.2, 0.28); add(63, 33, 1.2, 0.30);
  add(44, 34, 2.8, 0.42); add(53, 35, 1.2, 0.30); add(60, 35, 1.2, 0.32); add(46, 36, 1.8, 0.36); add(56, 36, 1.2, 0.30); add(62, 36, 1.2, 0.30);

  // --- Bar 4 Opening Resolution (pos 37..40, fading out cleanly by 15.0s) ---
  add(75, 37, 4.0, 0.75);  // Eb5 resolution
  add(39, 37, 4.0, 0.44);  // Eb2 bass
  add(55, 38, 2.5, 0.30);
  add(58, 38, 2.5, 0.30);
  add(63, 38, 2.5, 0.32);

  return events;
}

export interface ChopinPlaybackHandle {
  stop: () => void;
}

/**
 * Starts synthesizing and playing the first 15 seconds of Chopin - Nocturne Op. 9 No. 2.
 * Returns a handle to stop playback early.
 */
export function playChopinNocturne15s(): ChopinPlaybackHandle {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    return { stop: () => {} };
  }

  const ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.82, ctx.currentTime);
  // Gentle fade-out at 14.2s..15.0s
  const startTime = ctx.currentTime + 0.05;
  masterGain.gain.setValueAtTime(0.82, startTime + 14.0);
  masterGain.gain.linearRampToValueAtTime(0.001, startTime + 15.0);

  // Subtle concert hall warmth via short stereo-free feedback delay
  const delay = ctx.createDelay();
  delay.delayTime.value = 0.19;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.22;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 1800;

  masterGain.connect(ctx.destination);
  masterGain.connect(delay);
  delay.connect(delayFilter);
  delayFilter.connect(feedback);
  feedback.connect(delay);
  delayFilter.connect(ctx.destination);

  const score = buildChopinNocturneScore();
  for (const note of score) {
    if (note.startSec < 14.8) {
      triggerPianoNote(
        ctx,
        masterGain,
        note.midi,
        startTime + note.startSec,
        note.durationSec,
        note.velocity
      );
    }
  }

  let stopped = false;
  const autoStopTimer = window.setTimeout(() => {
    if (!stopped) {
      stopped = true;
      void ctx.close().catch(() => {});
    }
  }, 15200);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(autoStopTimer);
      try {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 180);
      } catch {
        void ctx.close().catch(() => {});
      }
    },
  };
}
