import React, { useEffect, useRef, useState } from 'react';

interface ChristmasEasterEggProps {
  isActive: boolean;
  durationSec: number;
  scrollRange: { startTop: number; endTop: number };
  onStop: () => void;
}

/**
 * Christmas Holiday Easter Egg Overlay + Snowfall & Full-Roster Vertical Choreography
 * - Smoothly glides from the first row of members down to the last row of all members
 * - Keeps snowfall & holiday fairy lights active until all members have been shown
 */
export const ChristmasEasterEgg: React.FC<ChristmasEasterEggProps> = ({
  isActive,
  durationSec,
  scrollRange,
  onStop,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(durationSec));

  useEffect(() => {
    if (!isActive) return;

    const totalMs = Math.max(1000, durationSec * 1000);
    setSecondsLeft(Math.ceil(durationSec));
    const startTs = performance.now();
    const startScrollY = window.scrollY;
    let userInterruptedScroll = false;

    const onUserInterrupt = () => {
      userInterruptedScroll = true;
    };
    window.addEventListener('wheel', onUserInterrupt, { passive: true });
    window.addEventListener('touchstart', onUserInterrupt, { passive: true });

    const interval = window.setInterval(() => {
      const elapsedSec = (performance.now() - startTs) / 1000;
      setSecondsLeft(Math.max(0, Math.ceil(durationSec - elapsedSec)));
    }, 250);

    let scrollRaf = 0;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const animateScroll = (now: number) => {
      if (userInterruptedScroll || prefersReduced) return;
      const t = Math.min(1, (now - startTs) / totalMs);
      const { startTop, endTop } = scrollRange;

      let targetY = startTop;
      if (t < 0.14) {
        // Phase 1: Glide smoothly to the top of the member roster (first row)
        const p = t / 0.14;
        const ease = p * p * (3 - 2 * p);
        targetY = startScrollY + (startTop - startScrollY) * ease;
      } else if (t < 0.92) {
        // Phase 2: Steady showcase glide across ALL member rows down to the last row
        const p = (t - 0.14) / 0.78;
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        targetY = startTop + (endTop - startTop) * ease;
      } else {
        // Phase 3: Rest cleanly on the final row of members until song ends
        targetY = endTop;
      }

      window.scrollTo({
        top: Math.max(0, targetY),
        behavior: 'instant' as ScrollBehavior,
      });

      if (t < 1) {
        scrollRaf = window.requestAnimationFrame(animateScroll);
      }
    };

    if (!prefersReduced) {
      scrollRaf = window.requestAnimationFrame(animateScroll);
    }

    return () => {
      window.clearInterval(interval);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      window.removeEventListener('wheel', onUserInterrupt);
      window.removeEventListener('touchstart', onUserInterrupt);
    };
  }, [isActive, durationSec, scrollRange]);

  // Snowfall + Warm Christmas Fairy-Light Bokeh Canvas
  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: 52 }, (_, i) => ({
      x: ((i * 73 + 19) % 100) / 100,
      y: ((i * 41 + 7) % 100) / 100,
      r: 2.2 + (i % 5) * 1.15,
      speedY: 0.045 + (i % 4) * 0.022,
      swayAmp: 12 + (i % 4) * 7,
      phase: i * 0.65,
    }));

    const fairyLights = Array.from({ length: 16 }, (_, i) => ({
      x: (i + 0.5) / 16,
      y: 0.04 + (i % 2) * 0.025,
      color:
        i % 3 === 0
          ? '239, 68, 68' // Crimson red
          : i % 3 === 1
            ? '250, 204, 21' // Warm gold
            : '52, 211, 153', // Pine emerald
      phase: i * 0.85,
    }));

    let lastTime = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now * 0.001;
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);

      // Subtle warm pine-crimson holiday atmospheric vignette
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(127, 29, 29, 0.24)');
      grad.addColorStop(0.5, 'rgba(20, 83, 45, 0.08)');
      grad.addColorStop(1, 'rgba(127, 29, 29, 0.20)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Top fairy lights garland glow
      for (const light of fairyLights) {
        const lx = light.x * w;
        const ly = light.y * h + Math.sin(light.x * Math.PI * 4) * 8;
        const pulse = 0.65 + 0.35 * Math.sin(t * 2.8 + light.phase);
        const halo = ctx.createRadialGradient(lx, ly, 2, lx, ly, 28);
        halo.addColorStop(0, `rgba(${light.color}, ${0.85 * pulse})`);
        halo.addColorStop(0.45, `rgba(${light.color}, ${0.28 * pulse})`);
        halo.addColorStop(1, `rgba(${light.color}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lx, ly, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Falling snowflakes
      for (const f of flakes) {
        f.y = (f.y + f.speedY * dt) % 1.05;
        const fx = f.x * w + Math.sin(t * 1.4 + f.phase) * f.swayAmp;
        const fy = f.y * h - 10;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isActive]);

  if (!isActive) return null;

  return (
    <>
      {/* Snowfall & Christmas Fairy Lights Overlay */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40"
      />

      {/* Minimal Floating Holiday HUD */}
      <div className="fixed right-3 bottom-16 z-50 flex items-center gap-2.5 rounded-full bg-[#7F1D1D]/95 px-4 py-2 text-xs font-extrabold text-[#FEF08A] shadow-[0_12px_30px_rgba(127,29,29,0.55)] ring-1 ring-[#FACC15]/70 backdrop-blur-md lg:bottom-5">
        <span>Jingle Bells · 耶誕模式</span>
        <span className="font-mono-num rounded-full bg-[#14532D] px-2 py-0.5 text-[11px] text-[#BBF7D0] ring-1 ring-[#FACC15]/50">
          {secondsLeft}s
        </span>
        <button
          type="button"
          onClick={onStop}
          className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white transition-colors hover:bg-white/25"
        >
          結束
        </button>
      </div>
    </>
  );
};
