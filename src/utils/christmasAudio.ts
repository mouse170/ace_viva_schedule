/**
 * Client-side Web Audio API Festive Piano & Celesta Synthesizer
 * Plays a seamless arrangement of "Jingle Bells" resolving cleanly on
 * "...in a one-horse open sleigh!" (G5 - G5 - F5 - D5 - C5) matched to `durationSec`.
 */

interface NoteEvent {
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number;
  bellShimmer?: boolean;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function triggerFestiveNote(
  ctx: AudioContext,
  masterGain: GainNode,
  midi: number,
  when: number,
  duration: number,
  velocity: number,
  bellShimmer = false
): void {
  const freq = midiToFreq(midi);
  const noteGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(
    Math.min(8200, freq * (bellShimmer ? 6.2 : 4.5)),
    when
  );
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(460, freq * 2.2),
    when + Math.min(1.0, duration)
  );
  filter.Q.value = 0.7;

  const partials: {
    ratio: number;
    detune: number;
    type: OscillatorType;
    amp: number;
  }[] = bellShimmer
    ? [
        { ratio: 1, detune: 0, type: 'sine', amp: 0.56 },
        { ratio: 2, detune: 1.4, type: 'triangle', amp: 0.3 },
        { ratio: 3, detune: -1.4, type: 'sine', amp: 0.14 },
        { ratio: 4, detune: 1.8, type: 'sine', amp: 0.06 },
      ]
    : [
        { ratio: 1, detune: 0, type: 'triangle', amp: 0.6 },
        { ratio: 1, detune: 2.0, type: 'sine', amp: 0.34 },
        { ratio: 2, detune: -1.5, type: 'sine', amp: 0.24 },
        { ratio: 3, detune: 1.5, type: 'sine', amp: 0.1 },
      ];

  const peakGain = 0.22 * velocity;
  noteGain.gain.setValueAtTime(0.0001, when);
  noteGain.gain.linearRampToValueAtTime(peakGain, when + 0.012);
  noteGain.gain.exponentialRampToValueAtTime(
    Math.max(0.0008, peakGain * 0.4),
    when + Math.min(0.45, duration * 0.45)
  );
  noteGain.gain.exponentialRampToValueAtTime(0.0001, when + duration + 0.28);

  filter.connect(noteGain);
  noteGain.connect(masterGain);

  const stopAt = when + duration + 0.34;
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const pGain = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(freq * p.ratio, when);
    osc.detune.setValueAtTime(p.detune, when);
    pGain.gain.setValueAtTime(p.amp, when);
    osc.connect(pGain);
    pGain.connect(filter);
    osc.start(when);
    osc.stop(stopAt);
  }
}

/**
 * Builds a continuous 8-bar (32-beat) or 16-bar (64-beat) Jingle Bells chorus in C major.
 * Always concludes on the authentic "...in a one-horse open sleigh!" cadence (G5-G5-F5-D5-C5).
 */
function buildSeamlessJingleBellsScore(
  useFull16Bars: boolean,
  beatSec: number
): NoteEvent[] {
  const events: NoteEvent[] = [];

  const add = (
    midi: number,
    beatPos: number,
    beatLen: number,
    velocity: number,
    bellShimmer = false
  ) => {
    events.push({
      midi,
      startSec: beatPos * beatSec,
      durationSec: beatLen * beatSec,
      velocity,
      bellShimmer,
    });
  };

  const bassChord = (beat: number, root: number, chordNotes: number[]) => {
    add(root, beat, 0.9, 0.5);
    for (const n of chordNotes) {
      add(n, beat + 1, 0.85, 0.32);
    }
  };

  // Helper: 4-bar "Jingle bells, jingle bells, jingle all the way"
  const appendPhraseA = (offset: number) => {
    // Bar 1: E5 E5 E5(2)
    add(76, offset + 0, 0.9, 0.82, true);
    add(76, offset + 1, 0.9, 0.80, true);
    add(76, offset + 2, 1.8, 0.86, true);
    bassChord(offset + 0, 48, [60, 64, 67]);
    bassChord(offset + 2, 55, [60, 64, 67]);

    // Bar 2: E5 E5 E5(2)
    add(76, offset + 4, 0.9, 0.82, true);
    add(76, offset + 5, 0.9, 0.80, true);
    add(76, offset + 6, 1.8, 0.86, true);
    bassChord(offset + 4, 48, [60, 64, 67]);
    bassChord(offset + 6, 55, [60, 64, 67]);

    // Bar 3: E5 G5 C5(1.5) D5(0.5)
    add(76, offset + 8, 0.9, 0.84, true);
    add(79, offset + 9, 0.9, 0.88, true);
    add(72, offset + 10, 1.4, 0.82, true);
    add(74, offset + 11.5, 0.45, 0.76, true);
    bassChord(offset + 8, 48, [60, 64, 67]);
    bassChord(offset + 10, 55, [60, 64, 67]);

    // Bar 4: E5(3.6)
    add(76, offset + 12, 3.6, 0.88, true);
    bassChord(offset + 12, 48, [60, 64, 67]);
    bassChord(offset + 14, 55, [60, 64, 67]);
  };

  // Helper: 4-bar "Oh what fun it is to ride in a one-horse open sleigh"
  // isFinalEnding = true -> authentic "...one-horse open sleigh!" (G5 G5 F5 D5 C5)
  // isFinalEnding = false -> half-cadence turnaround (E5 D5 D5 E5 | D5 G5) leading seamlessly into Phrase A
  const appendPhraseB = (offset: number, isFinalEnding: boolean) => {
    // Bar 5: F5 F5 F5(1.5) F5(0.5) ("Oh what fun it")
    add(77, offset + 0, 0.9, 0.84, true);
    add(77, offset + 1, 0.9, 0.84, true);
    add(77, offset + 2, 1.4, 0.86, true);
    add(77, offset + 3.5, 0.45, 0.78, true);
    bassChord(offset + 0, 53, [60, 65, 69]);
    bassChord(offset + 2, 48, [60, 65, 69]);

    // Bar 6: F5 E5 E5 E5(0.5) E5(0.5) ("is to ride in a")
    add(77, offset + 4, 0.9, 0.84, true);
    add(76, offset + 5, 0.9, 0.82, true);
    add(76, offset + 6, 0.9, 0.82, true);
    add(76, offset + 7, 0.45, 0.76, true);
    add(76, offset + 7.5, 0.45, 0.78, true);
    bassChord(offset + 4, 48, [60, 64, 67]);
    bassChord(offset + 6, 55, [60, 64, 67]);

    if (!isFinalEnding) {
      // Bar 7-8 (Half Cadence): E5 D5 D5 E5 | D5(2) G5(2) -> flows straight back to E5 in Phrase A
      add(76, offset + 8, 0.9, 0.82, true);
      add(74, offset + 9, 0.9, 0.80, true);
      add(74, offset + 10, 0.9, 0.80, true);
      add(76, offset + 11, 0.9, 0.84, true);
      bassChord(offset + 8, 50, [62, 66, 69]);
      bassChord(offset + 10, 55, [62, 67, 71]);

      add(74, offset + 12, 1.8, 0.84, true);
      add(79, offset + 14, 1.8, 0.88, true);
      bassChord(offset + 12, 55, [62, 65, 71]);
      bassChord(offset + 14, 55, [62, 67, 71]);
    } else {
      // Bar 7-8 (Authentic Tonic Resolution): G5 G5 F5 D5 | C5(3.5) ("one-horse open sleigh!")
      add(79, offset + 8, 0.9, 0.88, true);  // one-
      add(79, offset + 9, 0.9, 0.88, true);  // horse
      add(77, offset + 10, 0.9, 0.84, true); // o-
      add(74, offset + 11, 0.9, 0.82, true); // pen
      bassChord(offset + 8, 55, [62, 67, 71]);
      bassChord(offset + 10, 55, [62, 65, 71]);

      // Bar 8: C5 + festive C-major resolution chord ("sleigh!")
      add(72, offset + 12, 3.2, 0.92, true);
      add(84, offset + 12, 3.2, 0.65, true);
      add(48, offset + 12, 3.2, 0.56);
      add(60, offset + 12, 3.2, 0.42);
      add(64, offset + 12, 3.2, 0.42);
      add(67, offset + 12, 3.2, 0.42);
    }
  };

  if (useFull16Bars) {
    appendPhraseA(0);
    appendPhraseB(16, false);
    appendPhraseA(32);
    appendPhraseB(48, true);
  } else {
    appendPhraseA(0);
    appendPhraseB(16, true);
  }

  return events;
}

export const JINGLE_BELLS_TRIGGER_NOTES = [
  76, 76, 76, // Jin-gle bells (E5 E5 E5)
  76, 76, 76, // Jin-gle bells (E5 E5 E5)
  76, 79, 72, 74, 76, // Jin-gle all the way (E5 G5 C5 D5 E5)
] as const;

let sharedZoneCtx: AudioContext | null = null;

/**
 * Plays a single crisp piano/celesta note immediately on zone button click
 * using a shared AudioContext for zero-latency step-by-step melody feedback.
 */
export function playZoneStepNote(midi: number): void {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedZoneCtx || sharedZoneCtx.state === 'closed') {
      sharedZoneCtx = new AudioCtx();
    }
    if (sharedZoneCtx.state === 'suspended') {
      void sharedZoneCtx.resume();
    }

    const masterGain = sharedZoneCtx.createGain();
    masterGain.gain.setValueAtTime(0.75, sharedZoneCtx.currentTime);
    masterGain.connect(sharedZoneCtx.destination);

    triggerFestiveNote(
      sharedZoneCtx,
      masterGain,
      midi,
      sharedZoneCtx.currentTime + 0.01,
      0.55,
      0.85,
      true
    );
  } catch {
    // Ignore Web Audio errors on restricted devices
  }
}

export interface ChristmasPlaybackHandle {
  stop: () => void;
}

/**
 * Plays a seamless Jingle Bells piano + celesta arrangement ending right on
 * "...one-horse open sleigh!" matched strictly to `durationSec`.
 */
export function playChristmasJingleBells(
  durationSec = 14
): ChristmasPlaybackHandle {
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

  const safeDuration = Math.max(10, durationSec);
  const useFull16Bars = safeDuration >= 16.5;
  const totalBeats = useFull16Bars ? 64 : 32;
  // Reserve ~0.8s at end for final chord decay; fit tempo naturally to animation length
  const beatSec = (safeDuration - 0.8) / totalBeats;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.84, ctx.currentTime);
  // Start 0.38s after the 11th trigger note ("way") so the melody flows seamlessly
  const startTime = ctx.currentTime + 0.38;
  masterGain.gain.setValueAtTime(0.84, startTime + safeDuration - 0.9);
  masterGain.gain.linearRampToValueAtTime(0.001, startTime + safeDuration);

  const delay = ctx.createDelay();
  delay.delayTime.value = 0.15;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.18;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2400;

  masterGain.connect(ctx.destination);
  masterGain.connect(delay);
  delay.connect(delayFilter);
  delayFilter.connect(feedback);
  feedback.connect(delay);
  delayFilter.connect(ctx.destination);

  const score = buildSeamlessJingleBellsScore(useFull16Bars, beatSec);
  for (const note of score) {
    if (note.startSec < safeDuration - 0.15) {
      triggerFestiveNote(
        ctx,
        masterGain,
        note.midi,
        startTime + note.startSec,
        Math.min(note.durationSec, safeDuration - note.startSec - 0.05),
        note.velocity,
        note.bellShimmer
      );
    }
  }

  let stopped = false;
  const autoStopTimer = window.setTimeout(() => {
    if (!stopped) {
      stopped = true;
      void ctx.close().catch(() => {});
    }
  }, Math.round((safeDuration + 0.2) * 1000));

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(autoStopTimer);
      try {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 150);
      } catch {
        void ctx.close().catch(() => {});
      }
    },
  };
}
