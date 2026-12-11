import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MEMBERS, type AceVivaMember } from '../data/members';
import {
  getMemberMatchAdjacentMoments,
  getSharedExperiencePeers,
} from '../data/memberRelations';
import {
  ACTIVE_HOME_SCHEDULE,
  CLOSEST_STATION_SCHEDULE,
} from '../data/schedule';
import { MemberPortrait } from './MemberPortrait';
import { MemberScheduleCopyBox } from './MemberScheduleCopyBox';
import { ZodiacIcon, isCurrentMonthBirthday } from './ZodiacIcon';
import { useLanguage } from '../i18n/LanguageContext';

interface MemberDetailDialogProps {
  member: AceVivaMember | null;
  members?: AceVivaMember[];
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onClose: () => void;
  onSelectScheduleMember: (memberId: string) => void;
  onSelectMember?: (member: AceVivaMember) => void;
}

export const MemberDetailDialog: React.FC<MemberDetailDialogProps> = ({
  member,
  members = MEMBERS,
  isFavorite,
  onToggleFavorite,
  onClose,
  onSelectScheduleMember,
  onSelectMember,
}) => {
  const { t, getMemberName, getExperienceShort, getSpecialAttr } = useLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copiedKey, setCopiedKey] = useState<'name' | 'ig' | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; lockedAxis: 'x' | 'y' | null } | null>(null);

  const navList = members.length > 0 ? members : MEMBERS;
  const currentIndex = member
    ? navList.findIndex((m) => m.id === member.id)
    : -1;
  const prevMember =
    currentIndex >= 0 && navList.length > 1
      ? navList[(currentIndex - 1 + navList.length) % navList.length]
      : null;
  const nextMember =
    currentIndex >= 0 && navList.length > 1
      ? navList[(currentIndex + 1) % navList.length]
      : null;

  const goToMember = (target: AceVivaMember | null) => {
    if (!target || !onSelectMember) return;
    onSelectMember(target);
    dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyText = async (text: string, key: 'name' | 'ig') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  // Keyboard Left/Right arrow navigation while modal is open
  useEffect(() => {
    if (!member || !onSelectMember) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && prevMember) {
        e.preventDefault();
        goToMember(prevMember);
      } else if (e.key === 'ArrowRight' && nextMember) {
        e.preventDefault();
        goToMember(nextMember);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, prevMember, nextMember]);

  // Open or close native modal <dialog> via showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (member) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [member]);

  // Fallback for browsers without native closedby="any" support per modern-web-guidance
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    let cleanupFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const handleBackdropClick = (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      };
      dialog.addEventListener('click', handleBackdropClick);
      cleanupFallback = () => dialog.removeEventListener('click', handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (cleanupFallback) cleanupFallback();
    };
  }, [onClose]);

  const attendingMatches = member
    ? ACTIVE_HOME_SCHEDULE.filter((match) => match.attendingMemberIds.includes(member.id))
    : [];

  const memberMap = useMemo(() => {
    const map = new Map<string, AceVivaMember>();
    for (const m of MEMBERS) {
      map.set(m.id, m);
    }
    return map;
  }, []);

  const sharedPeers = useMemo(
    () => (member ? getSharedExperiencePeers(member.id, MEMBERS) : []),
    [member]
  );

  const closestAdjacentMoments = useMemo(
    () =>
      member
        ? getMemberMatchAdjacentMoments(
            member.id,
            CLOSEST_STATION_SCHEDULE,
            memberMap
          )
        : [],
    [member, memberMap]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || !onSelectMember || navList.length <= 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      lockedAxis: null,
    };
    setDragOffsetX(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;

    if (!start.lockedAxis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      start.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
    }

    if (start.lockedAxis === 'x') {
      setDragOffsetX(Math.max(-84, Math.min(84, dx * 0.45)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setDragOffsetX(0);
    if (!start || start.lockedAxis !== 'x') return;
    const endX = e.changedTouches[0]?.clientX ?? start.x;
    const dx = endX - start.x;
    if (dx <= -48 && nextMember) {
      goToMember(nextMember);
    } else if (dx >= 48 && prevMember) {
      goToMember(prevMember);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      aria-labelledby={titleId}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-[2rem] bg-transparent p-0 text-[#212047] shadow-[0_32px_90px_-15px_rgba(33,32,71,0.5)] open:block"
    >
      {member && (
        /* Double-Bezel Outer Shell */
        <div
          style={
            dragOffsetX !== 0
              ? { transform: `translateX(${dragOffsetX}px)` }
              : undefined
          }
          className="rounded-[2rem] bg-[#D5EFE9] p-1.5 ring-1 ring-[#212047]/12 transition-transform duration-150 ease-out sm:p-2"
        >
          {/* Inner Core */}
          <div className="relative overflow-hidden rounded-[calc(2rem-0.375rem)] bg-[#F4FAF8] shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]">
            {/* Top Utility Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#212047]/[0.08] bg-white/70 px-4 py-3 sm:px-8 sm:py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="./images/logo.png"
                  alt="粉絲自製應援雷達徽章"
                  className="h-6 w-6 rounded-lg object-contain"
                />
                <span className="font-mono-num text-[11px] font-bold tracking-[0.1em] text-[#212047]/70">
                  連莊女孩檔案 · {member.roleBadge}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                {onSelectMember && navList.length > 1 && (
                  <div className="flex items-center gap-1 rounded-full bg-[#212047]/[0.06] p-0.5">
                    <button
                      type="button"
                      onClick={() => goToMember(prevMember)}
                      aria-label={t('上一位成員', '이전 멤버')}
                      title={prevMember ? `${getMemberName(prevMember)}` : undefined}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-black text-[#212047] transition-colors hover:bg-[#212047] hover:text-white"
                    >
                      ‹
                    </button>
                    <span className="px-1.5 font-mono-num text-[11px] font-extrabold text-[#212047]/80">
                      {currentIndex + 1}/{navList.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => goToMember(nextMember)}
                      aria-label={t('下一位成員', '다음 멤버')}
                      title={nextMember ? `${getMemberName(nextMember)}` : undefined}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-black text-[#212047] transition-colors hover:bg-[#212047] hover:text-white"
                    >
                      ›
                    </button>
                  </div>
                )}

                <form method="dialog">
                  <button
                    type="submit"
                    autoFocus
                    aria-label="關閉成員詳細檔案"
                    className="group flex items-center gap-2 rounded-full bg-[#212047]/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#212047] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#212047] hover:text-white active:scale-[0.97]"
                  >
                    <span>關閉</span>
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#212047]/10 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:rotate-90 group-hover:bg-white/20">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.25"
                        className="h-3.5 w-3.5"
                      >
                        <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                      </svg>
                    </span>
                  </button>
                </form>
              </div>
            </div>

            {onSelectMember && navList.length > 1 && (
              <div className="flex items-center justify-center gap-2 border-b border-[#212047]/[0.06] bg-[#E6F5F1]/70 px-4 py-1.5 text-[11px] font-bold text-[#3F8E67] sm:hidden">
                <span>◀ 左右滑動可切換成員 ▶</span>
              </div>
            )}

            {/* Content Split Grid */}
            <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 md:grid-cols-12">
              {/* Left Column: Official Typewriter Portrait & Quick Actions */}
              <div className="flex flex-col gap-4 md:col-span-5">
                <div className="rounded-[1.6rem] bg-[#5BAE84]/15 p-1.5 ring-1 ring-[#212047]/10">
                  <MemberPortrait
                    member={member}
                    variant="modal"
                    className="aspect-[3/4] w-full rounded-[calc(1.6rem-0.375rem)]"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col gap-2.5">
                  <a
                    href={member.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex w-full items-center justify-between rounded-full bg-gradient-to-r from-[#212047] via-[#2C2A5E] to-[#3F8E67] py-3 pr-3 pl-6 text-sm font-black text-white shadow-md ring-1 ring-[#5ECBC0]/45 transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    <span className="flex items-center gap-2">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-4 w-4 text-[#5ECBC0]"
                      >
                        <rect x="2" y="2" width="20" height="20" rx="5" />
                        <circle cx="12" cy="12" r="4" />
                        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                      </svg>
                      <span>一鍵開啟 IG (@{member.instagramHandle})</span>
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5BAE84] text-white transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:scale-105">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="h-4 w-4"
                      >
                        <path d="M7 17L17 7M17 7H8M17 7V16" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(member.id)}
                    className={`group flex w-full items-center justify-between rounded-full py-2.5 pr-2.5 pl-6 text-sm font-semibold transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                      isFavorite
                        ? 'bg-[#5BAE84] text-white'
                        : 'bg-[#212047]/[0.06] text-[#212047] hover:bg-[#212047]/[0.12]'
                    }`}
                  >
                    <span>
                      {isFavorite
                        ? t('已加入「我的主推」名單', '내 최애 멤버에 등록됨')
                        : t('加入「我的主推」收藏夾', '내 최애 멤버로 등록')}
                    </span>
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105 ${
                        isFavorite ? 'bg-white/20 text-white' : 'bg-[#5BAE84]/20 text-[#3F8E67]'
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill={isFavorite ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        strokeWidth="1.25"
                        className="h-4 w-4"
                      >
                        <path
                          d="M12 20.5s-7.5-4.35-9.5-8.6C1.1 8.8 3.2 5 6.8 5c2.1 0 3.9 1.2 5.2 2.9C13.3 6.2 15.1 5 17.2 5c3.6 0 5.7 3.8 4.3 6.9-2 4.25-9.5 8.6-9.5 8.6z"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>
                </div>
              </div>

              {/* Right Column: Editorial Bio, Attributes, Career & Schedule */}
              <div className="flex flex-col justify-between gap-6 md:col-span-7">
                <div>
                  {/* Header Identity */}
                  <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#212047]/10 pb-5">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-full bg-[#212047] px-3 py-0.5 font-mono-num text-[10px] font-semibold tracking-[0.14em] text-[#7ADAD0]">
                          {member.category === 'mc'
                            ? t(`主場主持人 · #${member.number}`, `홈 MC · #${member.number}`)
                            : t(`背號 #${member.number}`, `등번호 #${member.number}`)}
                        </span>
                        <span className="font-mono-num text-xs tracking-[0.12em] text-[#212047]/60">
                          {member.englishOrKoreanName}
                        </span>
                      </div>
                      <h2
                        id={titleId}
                        className="mt-2.5 flex flex-wrap items-baseline gap-3 text-3xl font-black tracking-tight text-[#212047] sm:text-4xl"
                      >
                        <span>{getMemberName(member)}</span>
                        {member.realOrAltName && (
                          <span className="text-base font-medium text-[#212047]/60">
                            （{member.realOrAltName}）
                          </span>
                        )}
                      </h2>

                      {/* Quick Open IG + Copy Name & Copy IG ID */}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <a
                          href={member.instagramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#5BAE84] px-3 py-1 font-mono-num text-xs font-black text-white shadow-2xs transition-colors hover:bg-[#3F8E67]"
                        >
                          <span>開啟 IG (@{member.instagramHandle}) ↗</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => handleCopyText(member.name, 'name')}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-num text-xs font-bold transition-all active:scale-95 ${
                            copiedKey === 'name'
                              ? 'bg-[#5BAE84] text-white'
                              : 'bg-white text-[#212047] ring-1 ring-[#212047]/15 hover:bg-[#E6F5F1]'
                          }`}
                        >
                          <span>
                            {copiedKey === 'name'
                              ? `已複製：${member.name}`
                              : `複製成員名（${member.name}）`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(`@${member.instagramHandle}`, 'ig')
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-num text-xs font-bold transition-all active:scale-95 ${
                            copiedKey === 'ig'
                              ? 'bg-[#5BAE84] text-white'
                              : 'bg-[#212047] text-[#7ADAD0] hover:bg-[#2E2C5E]'
                          }`}
                        >
                          <span>
                            {copiedKey === 'ig'
                              ? `已複製：@${member.instagramHandle}`
                              : `複製 IG 帳號（@${member.instagramHandle}）`}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="font-editorial text-5xl font-bold tracking-tighter text-[#4FA87D] italic">
                      #{member.number}
                    </div>
                  </div>

                  {/* Tagline & Bio */}
                  <p className="mt-4 text-base font-bold text-[#212047]">
                    「{member.tagline}」
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#212047]/80">
                    {member.bio}
                  </p>

                  {/* Key Metadata Grid (With Birthday Star Highlight & Custom Zodiac Icon) */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div
                      className={`rounded-2xl px-4 py-3 ${
                        isCurrentMonthBirthday(member.birthday)
                          ? 'bg-amber-400/20 ring-2 ring-amber-500 shadow-xs'
                          : 'bg-white ring-1 ring-[#212047]/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/60">
                          {t('生日', '생일')}
                        </span>
                        {isCurrentMonthBirthday(member.birthday) && (
                          <span className="rounded-full bg-amber-500 px-1.5 py-0.2 font-mono-num text-[9px] font-black text-white">
                            {t('本月壽星', '이달의 생일')}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-black text-[#212047]">
                        {member.birthday}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3 ring-1 ring-[#212047]/[0.08]">
                      <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/50">
                        {t('星座', '별자리')}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-[#212047]">
                        <ZodiacIcon
                          zodiac={member.zodiac}
                          className="h-5 w-5"
                        />
                        <span>{member.zodiac}</span>
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#E6F5F1] px-4 py-3 ring-1 ring-[#5BAE84]/30">
                      <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#3F8E67]">
                        {t('MBTI 性格', 'MBTI')}
                      </div>
                      <div className="mt-1 font-mono-num text-sm font-extrabold text-[#212047]">
                        {member.mbti}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3 ring-1 ring-[#212047]/[0.08]">
                      <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/50">
                        {t('背號', '등번호')}
                      </div>
                      <div className="mt-1 font-mono-num text-sm font-bold text-[#4FA87D]">
                        #{member.number}
                      </div>
                    </div>
                  </div>

                  {/* Special Attributes Badges */}
                  {member.specialAttributes.length > 0 && (
                    <div className="mt-5">
                      <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/55">
                        {t('特殊屬性與個人標籤', '특수 속성 및 태그')}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {member.specialAttributes.map((attr) => (
                          <span
                            key={attr}
                            className="rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-900 ring-1 ring-amber-400/55"
                          >
                            {getSpecialAttr(attr)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Dual Teams Badges */}
                  {member.dualTeams.length > 0 && (
                    <div className="mt-5">
                      <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/55">
                        {t('同步活躍身分與雙棲團隊', '겸직 및 활동 팀')}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {member.dualTeams.map((team) => (
                          <span
                            key={team}
                            className="rounded-full bg-[#5BAE84]/15 px-3.5 py-1 text-xs font-bold text-[#212047] ring-1 ring-[#5BAE84]/35"
                          >
                            {team}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Career Timeline */}
                  <div className="mt-6">
                    <div className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/55">
                      {t('應援與演藝資歷', '경력 및 활동 이력')}
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {member.career.map((item, idx) => (
                        <div
                          key={`${item.team}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-2.5 ring-1 ring-[#212047]/[0.07]"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                item.isCurrent ? 'bg-[#5BAE84]' : 'bg-[#212047]/25'
                              }`}
                            />
                            <span className="text-xs font-bold text-[#212047]">
                              {item.team}
                            </span>
                            <span className="text-[11px] text-[#212047]/55">
                              ({item.league})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-[#E6F5F1] px-2 py-0.5 text-[11px] font-semibold text-[#212047]">
                              {item.role}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#212047]/55">
                              {item.period}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Shared Experience Peers & Adjacent Station Preview */}
                  {sharedPeers.length > 0 && (
                    <div className="mt-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-num text-[10px] tracking-[0.14em] text-[#212047]/55">
                          {t(
                            `相同經歷夥伴串聯（${sharedPeers.length} 位）`,
                            `함께 활동한 동료 연결 (${sharedPeers.length}명)`
                          )}
                        </span>
                        {closestAdjacentMoments.length > 0 && (
                          <span className="rounded-full bg-[#F59E0B]/15 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[#B45309] ring-1 ring-[#F59E0B]/40">
                            {t(
                              `${CLOSEST_STATION_SCHEDULE.dateLabel} 有 ${closestAdjacentMoments.length} 次站位鄰近連線`,
                              `${CLOSEST_STATION_SCHEDULE.dateLabel} 인접 배치 ${closestAdjacentMoments.length}회`
                            )}
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {sharedPeers.map(({ peer, sharedTags }) => {
                          const hasClosestBond = closestAdjacentMoments.some(
                            (m) => m.partner.id === peer.id
                          );
                          return (
                            <button
                              key={peer.id}
                              type="button"
                              onClick={() => onSelectMember?.(peer)}
                              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-left text-xs font-bold transition-colors ${
                                hasClosestBond
                                  ? 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#F59E0B]/60 hover:bg-[#FDE68A]'
                                  : 'bg-white text-[#212047] ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                              }`}
                            >
                              <MemberPortrait
                                member={peer}
                                variant="avatar"
                                className="h-5 w-5 rounded-full"
                              />
                              <span>{getMemberName(peer)}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.2 font-mono-num text-[10px] ${
                                  hasClosestBond
                                    ? 'bg-[#F59E0B] text-white'
                                    : 'bg-[#E6F5F1] text-[#3F8E67]'
                                }`}
                              >
                                {sharedTags
                                  .map((tag) =>
                                    getExperienceShort(tag.id, tag.shortLabel)
                                  )
                                  .join(' · ')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {closestAdjacentMoments.length > 0 && (
                        <div className="mt-2.5 rounded-xl border border-[#F59E0B]/35 bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E]">
                          <div className="font-mono-num text-[10px] font-extrabold text-[#B45309]">
                            {t(
                              `近期站位鄰近預告（${CLOSEST_STATION_SCHEDULE.dateLabel}）：`,
                              `다가오는 인접 구역 예고 (${CLOSEST_STATION_SCHEDULE.dateLabel}):`
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {closestAdjacentMoments.slice(0, 6).map((moment, idx) => (
                              <span
                                key={`${moment.setLabel}-${moment.phaseLabel}-${moment.partner.id}-${idx}`}
                                className="rounded-md bg-white/90 px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#92400E] ring-1 ring-[#F59E0B]/30"
                              >
                                {moment.setLabel}{' '}
                                {moment.phaseLabel === '開局 0–10 分'
                                  ? t('開局', '초반')
                                  : t('換位', '교체')}
                                ·{moment.selfZone}
                                {t('區 鄰近 ', '구역 인접 ')}
                                {getMemberName(moment.partner)}（
                                {moment.sharedTags
                                  .map((tag) =>
                                    getExperienceShort(tag.id, tag.shortLabel)
                                  )
                                  .join('/')}
                                ）
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Upcoming Home Match Attendance Preview & Schedule Copy */}
                <div className="rounded-2xl bg-[#212047] p-4 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono-num text-[10px] tracking-[0.14em] text-[#7ADAD0]">
                        {t('近期主場出席預告', '다가오는 홈 경기 일정')}
                      </span>
                      <div className="mt-0.5 text-xs text-white/75">
                        {t(
                          `已排定出席 ${attendingMatches.length} 場臺中連莊主場賽事`,
                          `예정된 홈 경기 ${attendingMatches.length}경기 출석`
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        dialogRef.current?.close();
                        onSelectScheduleMember(member.id);
                      }}
                      className="rounded-full bg-[#5BAE84] px-3.5 py-1.5 text-xs font-bold text-white transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#4FA87D] active:scale-[0.97]"
                    >
                      {t('在班表中篩選她 →', '일정표에서 보기 →')}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {attendingMatches.map((match) => (
                      <span
                        key={match.id}
                        className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-mono-num text-[11px] text-white/90"
                      >
                        {match.date} ({match.dayOfWeek.split(' ')[0]}) 對戰 {match.opponent}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3.5">
                    <MemberScheduleCopyBox
                      member={member}
                      variant="dark"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
};
