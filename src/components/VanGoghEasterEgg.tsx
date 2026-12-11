import React, { useEffect, useRef, useState } from 'react';

interface VanGoghEasterEggProps {
  isActive: boolean;
  onStop: () => void;
}

/**
 * 15-Second Van Gogh "Starry Night" Oil-Paint Easter Egg Overlay + Vertical Choreography
 * - Injects SVG impasto brushstroke filter (#van-gogh-oil-filter) used by `.van-gogh-mode img`
 * - Renders a Starry Night swirling brushstroke canvas overlay
 * - Drives gentle vertical scroll choreography so the page glides smoothly up & down for 15s
 */
export const VanGoghEasterEgg: React.FC<VanGoghEasterEggProps> = ({
  isActive,
  onStop,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [secondsLeft, setSecondsLeft] = useState(15);

  useEffect(() => {
    if (!isActive) return;

    setSecondsLeft(15);
    const startTs = performance.now();
    const startScrollY = window.scrollY;
    let userInterruptedScroll = false;

    const onUserInterrupt = () => {
      userInterruptedScroll = true;
    };
    window.addEventListener('wheel', onUserInterrupt, { passive: true });
    window.addEventListener('touchstart', onUserInterrupt, { passive: true });

    const interval = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - startTs) / 1000);
      setSecondsLeft(Math.max(0, 15 - elapsed));
    }, 250);

    // Gentle 15s vertical scroll glide (up toward member gallery -> smooth vertical wave)
    let scrollRaf = 0;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const animateScroll = (now: number) => {
      if (userInterruptedScroll || prefersReduced) return;
      const t = Math.min(1, (now - startTs) / 15000);
      const rosterEl = document.getElementById('roster-section');
      const targetBase = rosterEl
        ? Math.max(0, rosterEl.offsetTop - 40)
        : Math.max(0, startScrollY - 520);

      // Smoothly transition toward the member gallery and gently glide up & down
      const blend = Math.min(1, t / 0.25);
      const ease = blend * blend * (3 - 2 * blend);
      const basePos = startScrollY + (targetBase - startScrollY) * ease;
      const verticalWave = Math.sin(t * Math.PI * 3) * 160;
      window.scrollTo({
        top: Math.max(0, basePos + verticalWave),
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
  }, [isActive]);

  // Starry Night swirling brushstroke canvas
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

    const stars = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 193 + 71) % 100) / 100,
      y: ((i * 137 + 29) % 58) / 100,
      r: 10 + (i % 4) * 6,
      phase: i * 0.7,
    }));

    const draw = (time: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const t = time * 0.001;

      ctx.clearRect(0, 0, w, h);

      // Deep Prussian-cobalt Starry Night atmospheric wash
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, 'rgba(13, 31, 74, 0.36)');
      skyGrad.addColorStop(0.55, 'rgba(29, 78, 137, 0.16)');
      skyGrad.addColorStop(1, 'rgba(13, 31, 74, 0.28)');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // Swirling Van Gogh impasto brushstroke arcs
      for (let i = 0; i < 6; i++) {
        const cx = w * (0.18 + ((i * 0.17) % 0.75)) + Math.sin(t * 0.6 + i) * 32;
        const cy = h * (0.18 + (i % 3) * 0.24) + Math.cos(t * 0.5 + i) * 24;
        const baseRadius = 56 + (i % 3) * 34;

        for (let ring = 0; ring < 3; ring++) {
          ctx.beginPath();
          const r = baseRadius + ring * 16;
          const angleStart = t * (0.7 + ring * 0.15) + i;
          ctx.arc(cx, cy, r, angleStart, angleStart + Math.PI * 1.35);
          ctx.strokeStyle =
            ring % 2 === 0
              ? 'rgba(96, 165, 250, 0.24)'
              : 'rgba(250, 204, 21, 0.22)';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.setLineDash([18, 12]);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);

      // Glowing sunflower-gold Starry Night stars
      for (const s of stars) {
        const sx = s.x * w;
        const sy = s.y * h + Math.sin(t * 1.1 + s.phase) * 8;
        const pulse = 0.75 + 0.25 * Math.sin(t * 2.2 + s.phase);
        const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, s.r * 1.9);
        grad.addColorStop(0, `rgba(254, 240, 138, ${0.72 * pulse})`);
        grad.addColorStop(0.45, `rgba(250, 204, 21, ${0.28 * pulse})`);
        grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * 1.9, 0, Math.PI * 2);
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
      {/* SVG Impasto Brushstroke Filter applied to member photos in .van-gogh-mode */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed h-0 w-0 overflow-hidden"
      >
        <defs>
          <filter
            id="van-gogh-oil-filter"
            x="-5%"
            y="-5%"
            width="110%"
            height="110%"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.028 0.055"
              numOctaves="3"
              seed="7"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="7"
              xChannelSelector="R"
              yChannelSelector="G"
              result="displaced"
            />
            <feColorMatrix
              in="displaced"
              type="saturate"
              values="1.45"
              result="vivid"
            />
            <feComponentTransfer in="vivid">
              <feFuncR type="gamma" amplitude="1.06" exponent="0.94" />
              <feFuncG type="gamma" amplitude="1.04" exponent="0.96" />
              <feFuncB type="gamma" amplitude="1.08" exponent="0.92" />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      {/* Starry Night Swirling Overlay */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40"
      />

      {/* Minimal Floating Indicator */}
      <div className="fixed right-3 bottom-16 z-50 flex items-center gap-2.5 rounded-full bg-[#0D1F4A]/95 px-4 py-2 text-xs font-extrabold text-[#FDE047] shadow-[0_12px_30px_rgba(13,31,74,0.6)] ring-1 ring-[#FACC15]/60 backdrop-blur-md lg:bottom-5">
        <span>Chopin · Nocturne Op. 9 No. 2</span>
        <span className="font-mono-num rounded-full bg-[#FACC15]/20 px-2 py-0.5 text-[11px] text-[#FEF08A]">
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
