/**
 * Client-side Web Audio API Festive Piano & Celesta Synthesizer
 * Plays a 15-second arrangement of "Jingle Bells" in C major.
 * Zero external audio files required; synthesized purely in the browser.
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
    Math.min(8200, freq * (bellShimmer ? 6.5 : 4.6)),
    when
  );
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(480, freq * 2.3),
    when + Math.min(1.0, duration)
  );
  filter.Q.value = 0.7;

  const partials: { ratio: number; detune: number; type: OscillatorType; amp: number }[] =
    bellShimmer
      ? [
          { ratio: 1, detune: 0, type: 'sine', amp: 0.55 },
          { ratio: 2, detune: 1.5, type: 'triangle', amp: 0.32 },
          { ratio: 3, detune: -1.5, type: 'sine', amp: 0.16 },
          { ratio: 4, detune: 2.0, type: 'sine', amp: 0.08 },
        ]
      : [
          { ratio: 1, detune: 0, type: 'triangle', amp: 0.6 },
          { ratio: 1, detune: 2.0, type: 'sine', amp: 0.34 },
          { ratio: 2, detune: -1.5, type: 'sine', amp: 0.25 },
          { ratio: 3, detune: 1.5, type: 'sine', amp: 0.1 },
        ];

  const peakGain = 0.23 * velocity;
  noteGain.gain.setValueAtTime(0.0001, when);
  noteGain.gain.linearRampToValueAtTime(peakGain, when + 0.012);
  noteGain.gain.exponentialRampToValueAtTime(
    Math.max(0.0008, peakGain * 0.38),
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
 * 15-second "Jingle Bells" chorus + festive turnaround in C major (~132 BPM, quarter = 0.45s)
 * C3=48, F3=53, G3=55, C4=60, D4=62, E4=64, F4=65, G4=67, A4=69, B4=71, C5=72, D5=74, E5=76, F5=77, G5=79
 */
function buildJingleBellsScore(): NoteEvent[] {
  const events: NoteEvent[] = [];
  const q = 0.45; // quarter note (~133 BPM)

  const add = (
    midi: number,
    beatPos: number,
    beatLen: number,
    velocity: number,
    bellShimmer = false
  ) => {
    events.push({
      midi,
      startSec: beatPos * q,
      durationSec: beatLen * q,
      velocity,
      bellShimmer,
    });
  };

  // Helper for cheerful C-major / F-major / G7-major left-hand oom-pah accompaniment
  const bassChord = (beat: number, root: number, chordNotes: number[]) => {
    add(root, beat, 0.9, 0.52);
    for (const n of chordNotes) {
      add(n, beat + 1, 0.85, 0.34);
    }
  };

  // --- Phrase 1 (Beats 0..15): "Jingle bells, jingle bells, jingle all the way" ---
  // Bar 1 (0..3): E5 E5 E5(2)
  add(76, 0, 0.9, 0.82, true);
  add(76, 1, 0.9, 0.80, true);
  add(76, 2, 1.8, 0.86, true);
  bassChord(0, 48, [60, 64, 67]);
  bassChord(2, 55, [60, 64, 67]);

  // Bar 2 (4..7): E5 E5 E5(2)
  add(76, 4, 0.9, 0.82, true);
  add(76, 5, 0.9, 0.80, true);
  add(76, 6, 1.8, 0.86, true);
  bassChord(4, 48, [60, 64, 67]);
  bassChord(6, 55, [60, 64, 67]);

  // Bar 3 (8..11): E5 G5 C5(1.5) D5(0.5)
  add(76, 8, 0.9, 0.84, true);
  add(79, 9, 0.9, 0.88, true);
  add(72, 10, 1.4, 0.82, true);
  add(74, 11.5, 0.45, 0.75, true);
  bassChord(8, 48, [60, 64, 67]);
  bassChord(10, 55, [60, 64, 67]);

  // Bar 4 (12..15): E5(4)
  add(76, 12, 3.6, 0.88, true);
  bassChord(12, 48, [60, 64, 67]);
  bassChord(14, 55, [60, 64, 67]);

  // --- Phrase 2 (Beats 16..31): "Oh what fun it is to ride in a one-horse open sleigh" ---
  // Bar 5 (16..19): F5 F5 F5(1.5) F5(0.5)
  add(77, 16, 0.9, 0.84, true);
  add(77, 17, 0.9, 0.84, true);
  add(77, 18, 1.4, 0.86, true);
  add(77, 19.5, 0.45, 0.78, true);
  bassChord(16, 53, [60, 65, 69]);
  bassChord(18, 48, [60, 65, 69]);

  // Bar 6 (20..23): F5 E5 E5 E5(0.5) E5(0.5)
  add(77, 20, 0.9, 0.84, true);
  add(76, 21, 0.9, 0.82, true);
  add(76, 22, 0.9, 0.82, true);
  add(76, 23, 0.45, 0.74, true);
  add(76, 23.5, 0.45, 0.76, true);
  bassChord(20, 48, [60, 64, 67]);
  bassChord(22, 55, [60, 64, 67]);

  // Bar 7 (24..27): E5 D5 D5 E5 | D5(2) G5(2)
  add(76, 24, 0.9, 0.82, true);
  add(74, 25, 0.9, 0.80, true);
  add(74, 26, 0.9, 0.80, true);
  add(76, 27, 0.9, 0.84, true);
  bassChord(24, 50, [62, 66, 69]);
  bassChord(26, 55, [62, 67, 71]);

  // Bar 8 (28..32): D5(2) G5(2) -> C5(2.5) final festive bell chord
  add(74, 28, 1.8, 0.84, true);
  add(79, 30, 1.8, 0.90, true);
  bassChord(28, 55, [62, 65, 71]);
  add(84, 32, 2.5, 0.92, true); // High C6 festive sparkle
  add(72, 32, 2.5, 0.80, true);
  add(48, 32, 2.5, 0.55);
  add(60, 32, 2.5, 0.45);
  add(64, 32, 2.5, 0.45);
  add(67, 32, 2.5, 0.45);

  return events;
}

export interface ChristmasPlaybackHandle {
  stop: () => void;
}

/**
 * Plays a festive Jingle Bells piano + celesta arrangement matched to `durationSec`
 * so the music finishes right after all members have been displayed.
 */
export function playChristmasJingleBells(
  durationSec = 20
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

  const safeDuration = Math.max(12, durationSec);
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.84, ctx.currentTime);
  const startTime = ctx.currentTime + 0.04;
  masterGain.gain.setValueAtTime(0.84, startTime + safeDuration - 1.1);
  masterGain.gain.linearRampToValueAtTime(0.001, startTime + safeDuration);

  const delay = ctx.createDelay();
  delay.delayTime.value = 0.16;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.2;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2400;

  masterGain.connect(ctx.destination);
  masterGain.connect(delay);
  delay.connect(delayFilter);
  delayFilter.connect(feedback);
  feedback.connect(delay);
  delayFilter.connect(ctx.destination);

  const score = buildJingleBellsScore();
  const cycleLen = 14.4; // 32 beats * 0.45s
  const loops = Math.ceil((safeDuration - 0.5) / cycleLen);

  for (let loopIdx = 0; loopIdx < loops; loopIdx++) {
    const offset = loopIdx * cycleLen;
    for (const note of score) {
      const t = offset + note.startSec;
      if (t < safeDuration - 0.6) {
        triggerFestiveNote(
          ctx,
          masterGain,
          note.midi,
          startTime + t,
          Math.min(note.durationSec, safeDuration - t - 0.2),
          note.velocity,
          note.bellShimmer
        );
      }
    }
  }

  let stopped = false;
  const autoStopTimer = window.setTimeout(() => {
    if (!stopped) {
      stopped = true;
      void ctx.close().catch(() => {});
    }
  }, Math.round((safeDuration + 0.3) * 1000));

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
