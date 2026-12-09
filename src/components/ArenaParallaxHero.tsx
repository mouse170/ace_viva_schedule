import React, { useEffect, useRef } from 'react';
import { MEMBERS } from '../data/members';
import { useLanguage } from '../i18n/LanguageContext';

interface ArenaParallaxHeroProps {
  onOpenTeamIntro: () => void;
}

/**
 * 2.5D Multi-Plane Volleyball Arena Hero
 * Combines 3 depth planes (z-scene arena backdrop, z-mid Z-sandwiched monumental type,
 * z-near frosted-glass mint/gold ribbons) driven by GPU-composited scroll & fine-pointer parallax.
 */
export const ArenaParallaxHero: React.FC<ArenaParallaxHeroProps> = ({
  onOpenTeamIntro,
}) => {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  const nearRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

    if (prefersReduced) return;

    let rafId = 0;
    let targetPtrX = 0;
    let targetPtrY = 0;
    let currentPtrX = 0;
    let currentPtrY = 0;

    const applyTransforms = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Normalized scroll progress through the hero [0 .. 1.2]
      const rawProgress = Math.max(0, Math.min(1.2, -rect.top / Math.max(vh, 1)));

      // Smoothly interpolate pointer offset
      currentPtrX += (targetPtrX - currentPtrX) * 0.12;
      currentPtrY += (targetPtrY - currentPtrY) * 0.12;

      if (sceneRef.current) {
        const sy = rawProgress * 56;
        const px = currentPtrX * -10;
        const py = currentPtrY * -8;
        sceneRef.current.style.transform = `translate3d(${px.toFixed(2)}px, ${(sy + py).toFixed(2)}px, 0) scale(1.08)`;
      }

      if (midRef.current) {
        const my = rawProgress * 92;
        const mOpacity = Math.max(0.15, 1 - rawProgress * 0.85);
        const px = currentPtrX * 6;
        const py = currentPtrY * 5;
        midRef.current.style.transform = `translate3d(${px.toFixed(2)}px, ${(my + py).toFixed(2)}px, 0)`;
        midRef.current.style.opacity = mOpacity.toFixed(3);
      }

      if (nearRef.current) {
        const ny = rawProgress * -42;
        const scale = 1.06 + rawProgress * 0.05;
        const px = currentPtrX * 22;
        const py = currentPtrY * 16;
        nearRef.current.style.transform = `translate3d(${px.toFixed(2)}px, ${(ny + py).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }

      if (
        Math.abs(targetPtrX - currentPtrX) > 0.002 ||
        Math.abs(targetPtrY - currentPtrY) > 0.002
      ) {
        rafId = window.requestAnimationFrame(applyTransforms);
      }
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyTransforms);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isCoarsePointer) return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetPtrX = (e.clientX / w - 0.5) * 2;
      targetPtrY = (e.clientY / h - 0.5) * 2;
      scheduleFrame();
    };

    window.addEventListener('scroll', scheduleFrame, { passive: true });
    if (!isCoarsePointer) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }
    scheduleFrame();

    return () => {
      window.removeEventListener('scroll', scheduleFrame);
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section
      ref={containerRef}
      aria-label={t('ACE VIVA 連莊女孩主視覺舞台', 'ACE VIVA 메인 스테이지')}
      className="relative isolate flex min-h-[76dvh] w-full items-center overflow-hidden bg-[#212047] pt-24 pb-20 text-[#F4FAF8] sm:min-h-[84dvh] sm:pt-28 sm:pb-24 lg:min-h-[88dvh]"
    >
      {/* Plane 1: z-scene (Atmospheric Indoor Volleyball Arena Backdrop) */}
      <div
        ref={sceneRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 will-change-transform"
        style={{ transform: 'translate3d(0, 0, 0) scale(1.08)' }}
      >
        <img
          src="./images/parallax/arena-scene.jpg"
          alt=""
          className="h-full w-full object-cover object-[62%_55%]"
        />
        {/* Subtle feathered contrast pocket on the left for effortless text legibility */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(closest-side at 28% 48%, rgba(24, 23, 54, 0.72), rgba(24, 23, 54, 0.28) 68%, transparent 100%)',
          }}
        />
      </div>

      {/* Plane 2: z-mid (Monumental Z-Sandwiched Typography & Primary Stage Action) */}
      <div
        ref={midRef}
        className="relative z-10 mx-auto w-full max-w-[1440px] px-5 sm:px-10 lg:pl-[22%] lg:pr-14 will-change-transform"
      >
        <div className="max-w-3xl">
          <div className="mb-4 flex items-center gap-3 sm:mb-5">
            <img
              src="./images/icons/cheer-emblem.png"
              alt=""
              className="h-11 w-11 shrink-0 object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.45)] sm:h-14 sm:w-14"
            />
            <span className="font-editorial text-lg font-semibold italic tracking-wide text-[#7ADAD0] sm:text-2xl">
              Taichung Win+ Streak · ACE VIVA
            </span>
          </div>

          <h1 className="text-[clamp(2.25rem,5.2vw,4.75rem)] font-black leading-[1.02] tracking-[-0.03em] text-[#F4FAF8] sm:whitespace-nowrap">
            {t('連莊女孩應援指南', 'ACE VIVA 응원 가이드')}
          </h1>

          <p className="mt-4 max-w-[44ch] text-base leading-relaxed text-[#E6F5F1]/90 sm:mt-5 sm:text-lg">
            {t(
              `集結 ${MEMBERS.length} 位連莊女孩完整圖鑑、2F 集氣區 24 席觀眾第一視角雷達，與主題週合併班表，進場前一次對準最佳視野。`,
              `${MEMBERS.length}명의 ACE VIVA 멤버 도감, 2F 응원석 24석 시야 레이더 및 테마 주간 일정을 한눈에 확인하세요.`
            )}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4 sm:mt-8 sm:gap-6">
            <a
              href="#seat-finder-section"
              className="inline-flex items-center gap-3 rounded-full bg-[#5ECBC0] px-6 py-3.5 text-sm font-black text-[#212047] shadow-[0_14px_34px_rgba(94,203,192,0.34)] transition-[transform,background-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#7ADAD0] active:scale-[0.98] sm:px-7 sm:py-4 sm:text-base"
            >
              <img
                src="./images/icons/radar-emblem.png"
                alt=""
                className="h-6 w-6 shrink-0 object-contain"
              />
              <span>{t('開啟 24 席應援雷達', '24석 시야 레이더 열기')}</span>
            </a>

            <a
              href="#roster-section"
              className="text-sm font-bold text-[#F4FAF8] transition-colors duration-150 hover:text-[#7ADAD0] sm:text-base"
            >
              {t(`瀏覽 ${MEMBERS.length} 位成員圖鑑 →`, `멤버 도감 보기 (${MEMBERS.length}) →`)}
            </a>

            <button
              type="button"
              onClick={onOpenTeamIntro}
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-[#F4FAF8] ring-1 ring-white/25 transition-colors duration-150 hover:bg-white/20 sm:text-base"
            >
              {t('成軍誌要', '팀 히스토리')}
            </button>
          </div>
        </div>
      </div>

      {/* Plane 3: z-near (Foreground Frosted-Glass & Gold Ribbons Overlapping Edges) */}
      <div
        ref={nearRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 will-change-transform"
        style={{ transform: 'translate3d(0, 0, 0) scale(1.06)' }}
      >
        <img
          src="./images/parallax/arena-ribbons.png"
          alt=""
          className="h-full w-full object-cover object-center opacity-90 sm:opacity-95"
        />
      </div>

      {/* Seamless Ground Horizon Transition into Roster Directory (#F4FAF8) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-b from-transparent via-[#F4FAF8]/55 to-[#F4FAF8] sm:h-28"
      />
    </section>
  );
};
