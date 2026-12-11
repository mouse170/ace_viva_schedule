import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_LABELS,
  MEMBERS,
  SPECIAL_ATTRIBUTE_FILTERS,
  TEAM_INFO,
  type AceVivaMember,
  type MemberCategory,
} from './data/members';
import { MemberPortrait } from './components/MemberPortrait';
import { MemberDetailDialog } from './components/MemberDetailDialog';
import { GirlSeatRecommendationSection } from './components/GirlSeatRecommendationSection';
import { SeatFinderSection } from './components/SeatFinderSection';
import { ScheduleSection } from './components/ScheduleSection';
import { ThemeEventSection } from './components/ThemeEventSection';
import { ArenaParallaxHero } from './components/ArenaParallaxHero';
import { ChristmasEasterEgg } from './components/ChristmasEasterEgg';
import { ZodiacIcon, isCurrentMonthBirthday } from './components/ZodiacIcon';
import {
  playChristmasJingleBells,
  type ChristmasPlaybackHandle,
} from './utils/christmasAudio';
import { MEMBER_KO_NAMES, useLanguage } from './i18n/LanguageContext';
import {
  ACTIVE_STATION_ROTATION_SCHEDULES,
  CLOSEST_STATION_SCHEDULE,
  getZoneSlotIndexForSeat,
  type AceZoneId,
  type CameraGearId,
} from './data/schedule';

type RosterFilter = 'all' | MemberCategory | 'favorites' | 'birthday_month';
type SortOption = 'default' | 'number_asc' | 'birthday_asc';

const FAVORITES_STORAGE_KEY = 'ace_viva_favorites_v1';
const USER_SEAT_STORAGE_KEY = 'ace_viva_user_seat_v1';
const CAMERA_GEAR_STORAGE_KEY = 'ace_viva_camera_gear_v1';

function parseBirthdaySortKey(birthdayStr: string): number {
  const match = birthdayStr.match(/(\d+)\s*月\s*(\d+)\s*日/);
  if (!match) return 9999;
  return parseInt(match[1], 10) * 100 + parseInt(match[2], 10);
}

export const App: React.FC = () => {
  const { lang, toggleLang, t, getMemberName, getCategoryLabel, getSpecialAttr } =
    useLanguage();
  const [activeCategory, setActiveCategory] = useState<RosterFilter>('all');
  const [selectedAttrTag, setSelectedAttrTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [selectedMember, setSelectedMember] = useState<AceVivaMember | null>(
    null
  );
  const [isTeamIntroOpen, setIsTeamIntroOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isChristmasActive, setIsChristmasActive] = useState(false);
  const [christmasDurationSec, setChristmasDurationSec] = useState(20);
  const [christmasScrollRange, setChristmasScrollRange] = useState({
    startTop: 0,
    endTop: 1200,
  });
  const christmasAudioRef = useRef<ChristmasPlaybackHandle | null>(null);
  const christmasTimerRef = useRef<number | null>(null);

  const stopChristmasEasterEgg = () => {
    christmasAudioRef.current?.stop();
    christmasAudioRef.current = null;
    if (christmasTimerRef.current !== null) {
      window.clearTimeout(christmasTimerRef.current);
      christmasTimerRef.current = null;
    }
    setIsChristmasActive(false);
  };

  const triggerChristmasEasterEgg = () => {
    stopChristmasEasterEgg();
    const gridEl = document.getElementById('roster-cards-grid');
    const rosterEl = document.getElementById('roster-section');
    const nextSectionEl = document.getElementById('girl-seat-guide-section');
    const startTop = gridEl
      ? Math.max(0, gridEl.offsetTop - 84)
      : rosterEl
        ? Math.max(0, rosterEl.offsetTop - 24)
        : 0;
    const endTop = nextSectionEl
      ? Math.max(
          startTop + 160,
          nextSectionEl.offsetTop - window.innerHeight + 40
        )
      : startTop + 1200;
    const scrollDistance = Math.max(200, endTop - startTop);
    // Compact duration matched directly to visible scroll distance (shorter on compact viewports)
    const computedDurationSec = Math.max(
      11,
      Math.min(22, Math.round(scrollDistance / 135) + 3)
    );

    setChristmasScrollRange({ startTop, endTop });
    setChristmasDurationSec(computedDurationSec);
    christmasAudioRef.current = playChristmasJingleBells(computedDurationSec);
    setIsChristmasActive(true);
    christmasTimerRef.current = window.setTimeout(() => {
      stopChristmasEasterEgg();
    }, computedDurationSec * 1000);
  };

  useEffect(() => {
    return () => {
      stopChristmasEasterEgg();
    };
  }, []);
  const [selectedGear, setSelectedGear] = useState<CameraGearId>(() => {
    try {
      const saved = localStorage.getItem(CAMERA_GEAR_STORAGE_KEY);
      if (
        saved === 'iphone_18_pm' ||
        saved === 's25_ultra' ||
        saved === 'dslr_24_70' ||
        saved === 'dslr_70_200'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'iphone_18_pm';
  });

  useEffect(() => {
    try {
      localStorage.setItem(CAMERA_GEAR_STORAGE_KEY, selectedGear);
    } catch {
      // Ignore storage errors
    }
  }, [selectedGear]);
  const [scheduleMemberFilter, setScheduleMemberFilter] = useState<
    string | 'all' | 'favorites'
  >('all');
  const [seatSimulatorJump, setSeatSimulatorJump] = useState<{
    matchId: string;
    zone: AceZoneId;
    seat: number;
    girlId?: string;
    timestamp: number;
  } | null>(null);
  const [currentUserSeat, setCurrentUserSeat] = useState<{
    matchId: string;
    zone: AceZoneId;
    seat: number;
  }>(() => {
    try {
      const saved = localStorage.getItem(USER_SEAT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.zone && parsed.seat) {
          const isValidActiveMatch = ACTIVE_STATION_ROTATION_SCHEDULES.some(
            (s) => s.matchId === parsed.matchId
          );
          return {
            matchId: isValidActiveMatch
              ? parsed.matchId
              : CLOSEST_STATION_SCHEDULE.matchId,
            zone: parsed.zone as AceZoneId,
            seat: Number(parsed.seat) || 12,
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
    return {
      matchId: CLOSEST_STATION_SCHEDULE.matchId,
      zone: 'B',
      seat: 12,
    };
  });
  const [copiedCardKey, setCopiedCardKey] = useState<string | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 72);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        USER_SEAT_STORAGE_KEY,
        JSON.stringify(currentUserSeat)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [currentUserSeat]);

  const currentMonth = new Date().getMonth() + 1;

  const handleCopyMemberInfo = async (
    text: string,
    key: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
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
    setCopiedCardKey(key);
    window.setTimeout(() => {
      setCopiedCardKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FAVORITES_STORAGE_KEY);
      return saved ? JSON.parse(saved) : ['yuri', 'chayounghyun'];
    } catch {
      return ['yuri', 'chayounghyun'];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [favoriteIds]);

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectScheduleMemberFromModal = (memberId: string) => {
    setScheduleMemberFilter(memberId);
    const el = document.getElementById('schedule-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Compute category counts
  const categoryCounts = useMemo(() => {
    return {
      all: MEMBERS.length,
      leader: MEMBERS.filter((m) => m.category === 'leader').length,
      mc: MEMBERS.filter((m) => m.category === 'mc').length,
      tw_member: MEMBERS.filter((m) => m.category === 'tw_member').length,
      kr_member: MEMBERS.filter((m) => m.category === 'kr_member').length,
      favorites: favoriteIds.length,
      birthday_month: MEMBERS.filter((m) =>
        isCurrentMonthBirthday(m.birthday, currentMonth)
      ).length,
    };
  }, [favoriteIds, currentMonth]);

  // 計算「自己座位正前方與隔壁緊鄰區女孩」映射表（依據使用者目前選擇的場次、區域與座位號 1-23 號）
  const frontSeatMemberMap = useMemo(() => {
    const schedule =
      ACTIVE_STATION_ROTATION_SCHEDULES.find(
        (s) => s.matchId === currentUserSeat.matchId
      ) ?? CLOSEST_STATION_SCHEDULE;
    const map = new Map<
      string,
      {
        order: number;
        relation: 'direct' | 'adjacent_zone';
        adjZoneLabel?: string;
        adjShortZone?: string;
        setsList: string[];
        setsLabel: string;
        setsShortLabel: string;
      }
    >();

    // 第一層：本區座位正前方女孩
    let orderCounter = 0;
    for (const setObj of schedule.sets) {
      // 破 10 分後佔單局 60% 時間，優先列入同局正前方順序，其次為開局 0-10 分
      const after10Arr = setObj.after10Points[currentUserSeat.zone];
      const initArr = setObj.initial[currentUserSeat.zone];
      const after10GirlId =
        after10Arr[getZoneSlotIndexForSeat(currentUserSeat.seat, after10Arr.length)];
      const initGirlId =
        initArr[getZoneSlotIndexForSeat(currentUserSeat.seat, initArr.length)];

      for (const gId of [after10GirlId, initGirlId]) {
        if (!gId) continue;
        const existing = map.get(gId);
        if (!existing) {
          orderCounter += 1;
          map.set(gId, {
            order: orderCounter,
            relation: 'direct',
            setsList: [setObj.setShortLabel],
            setsLabel: setObj.setShortLabel,
            setsShortLabel: setObj.setShortLabel.replace(/\s+/g, ''),
          });
        } else if (!existing.setsList.includes(setObj.setShortLabel)) {
          existing.setsList.push(setObj.setShortLabel);
          existing.setsLabel = existing.setsList.join('、');
          existing.setsShortLabel = existing.setsList
            .join('/')
            .replace(/\s+/g, '');
        }
      }
    }

    // 第二層：因 A / B / C 區緊連，補充隔壁緊鄰區交界站位女孩（C1 ↔ B23 · B1 ↔ A23）
    const adjSpecs: {
      zone: AceZoneId;
      edge: 'small' | 'large';
      label: string;
      shortLabel: string;
    }[] =
      currentUserSeat.zone === 'A'
        ? [{ zone: 'B', edge: 'small', label: '左鄰 B 區 8–1 號', shortLabel: 'B8-1' }]
        : currentUserSeat.zone === 'C'
          ? [
              {
                zone: 'B',
                edge: 'large',
                label: '右鄰 B 區 24–17 號',
                shortLabel: 'B24-17',
              },
            ]
          : currentUserSeat.seat >= 12
            ? [
                {
                  zone: 'C',
                  edge: 'small',
                  label: '左鄰 C 區 8–1 號',
                  shortLabel: 'C8-1',
                },
                {
                  zone: 'A',
                  edge: 'large',
                  label: '右鄰 A 區 24–17 號',
                  shortLabel: 'A24-17',
                },
              ]
            : [
                {
                  zone: 'A',
                  edge: 'large',
                  label: '右鄰 A 區 24–17 號',
                  shortLabel: 'A24-17',
                },
                {
                  zone: 'C',
                  edge: 'small',
                  label: '左鄰 C 區 8–1 號',
                  shortLabel: 'C8-1',
                },
              ];

    for (const adj of adjSpecs) {
      for (const setObj of schedule.sets) {
        const after10Arr = setObj.after10Points[adj.zone];
        const initArr = setObj.initial[adj.zone];
        const after10GirlId =
          after10Arr[adj.edge === 'small' ? 0 : after10Arr.length - 1];
        const initGirlId =
          initArr[adj.edge === 'small' ? 0 : initArr.length - 1];
        for (const gId of [after10GirlId, initGirlId]) {
          if (!gId) continue;
          const existing = map.get(gId);
          if (!existing) {
            orderCounter += 1;
            map.set(gId, {
              order: 100 + orderCounter,
              relation: 'adjacent_zone',
              adjZoneLabel: adj.label,
              adjShortZone: adj.shortLabel,
              setsList: [setObj.setShortLabel],
              setsLabel: setObj.setShortLabel,
              setsShortLabel: setObj.setShortLabel.replace(/\s+/g, ''),
            });
          }
        }
      }
    }

    return map;
  }, [currentUserSeat]);

  // Filtered and sorted members (1. 主推成員最優先 -> 2. 自己座位前面的女孩次之 -> 3. 其餘成員)
  const displayedMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = MEMBERS.filter((m) => {
      if (activeCategory === 'favorites') {
        if (!favoriteIds.includes(m.id)) return false;
      } else if (activeCategory === 'birthday_month') {
        if (!isCurrentMonthBirthday(m.birthday, currentMonth)) return false;
      } else if (activeCategory !== 'all' && m.category !== activeCategory) {
        return false;
      }

      if (selectedAttrTag && !m.specialAttributes.includes(selectedAttrTag)) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        m.name,
        MEMBER_KO_NAMES[m.id] ?? '',
        m.realOrAltName ?? '',
        m.englishOrKoreanName,
        m.number,
        `#${m.number}`,
        m.mbti,
        m.instagramHandle,
        m.roleBadge,
        m.bio,
        ...m.dualTeams,
        ...m.specialAttributes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...filtered].sort((a, b) => {
      // 第一優先：我的主推成員
      const aFavIndex = favoriteIds.indexOf(a.id);
      const bFavIndex = favoriteIds.indexOf(b.id);
      const aIsFav = aFavIndex !== -1;
      const bIsFav = bFavIndex !== -1;
      if (aIsFav !== bIsFav) {
        return aIsFav ? -1 : 1;
      }

      // 第二優先：自己座位正前面的女孩
      const aFront = frontSeatMemberMap.get(a.id);
      const bFront = frontSeatMemberMap.get(b.id);
      const aIsFront = Boolean(aFront);
      const bIsFront = Boolean(bFront);
      if (aIsFront !== bIsFront) {
        return aIsFront ? -1 : 1;
      }

      // 同為座位正前方女孩且預設排序時，依登場局數順序排列
      if (aFront && bFront && sortBy === 'default') {
        if (aFront.order !== bFront.order) {
          return aFront.order - bFront.order;
        }
      }

      // 第三層：依使用者選擇的排序條件（背號 / 生日 / 預設編制）
      if (sortBy === 'number_asc') {
        return a.numericOrder - b.numericOrder;
      }
      if (sortBy === 'birthday_asc') {
        return (
          parseBirthdaySortKey(a.birthday) - parseBirthdaySortKey(b.birthday)
        );
      }
      if (aIsFav && bIsFav) {
        return aFavIndex - bFavIndex;
      }
      return 0;
    });
  }, [
    activeCategory,
    selectedAttrTag,
    searchQuery,
    sortBy,
    favoriteIds,
    currentMonth,
    frontSeatMemberMap,
  ]);

  // Featured members for Hero Bento
  const captainYuri = MEMBERS.find((m) => m.id === 'yuri')!;
  const leaderMamai = MEMBERS.find((m) => m.id === 'mamai')!;
  const koreanAces = MEMBERS.filter((m) => m.category === 'kr_member');

  return (
    <div
      className={`relative min-h-[100dvh] w-full overflow-x-hidden bg-[#F4FAF8] pb-20 text-[#212047] lg:pb-0 ${
        isChristmasActive ? 'christmas-mode' : ''
      }`}
    >
      {/* Christmas + Jingle Bells Full-Roster Easter Egg Overlay */}
      <ChristmasEasterEgg
        isActive={isChristmasActive}
        durationSec={christmasDurationSec}
        scrollRange={christmasScrollRange}
        onStop={stopChristmasEasterEgg}
      />
      {/* Fixed Film Grain Overlay */}
      <div className="editorial-grain" aria-hidden="true" />

      {/* Responsive Top Navigation Bar (Borderless over Hero, Frosted Pill on Scroll) */}
      <header className="fixed inset-x-0 top-0 z-30 flex justify-center px-2 pt-2.5 pointer-events-none sm:px-4 sm:pt-4">
        <nav
          aria-label="主要導覽列"
          className={`pointer-events-auto flex w-full max-w-[calc(100vw-1rem)] items-center justify-between gap-1 rounded-full p-1.5 text-white transition-[background-color,box-shadow,border-color] duration-300 ease-out sm:max-w-fit sm:gap-2 sm:px-3 lg:gap-2.5 lg:px-4 lg:py-2 ${
            isScrolled
              ? 'bg-[#212047]/95 shadow-[0_16px_40px_rgba(33,32,71,0.32)] ring-1 ring-[#5ECBC0]/30 backdrop-blur-2xl'
              : 'bg-[#212047]/45 ring-1 ring-white/15 backdrop-blur-md'
          }`}
        >
          <a
            href="#roster-section"
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 py-1 pr-2.5 pl-1.5 text-xs font-extrabold tracking-wider text-white whitespace-nowrap transition-colors hover:bg-white/20 sm:gap-2 sm:pr-3 lg:text-sm"
          >
            <img
              src={TEAM_INFO.logoPath}
              alt="粉絲自製應援雷達圖示"
              className="h-5 w-5 shrink-0 rounded-lg object-contain sm:h-6 sm:w-6 lg:h-7 lg:w-7"
            />
            <span>連莊女孩</span>
            <span className="hidden rounded-full bg-[#5BAE84]/35 px-2 py-0.5 font-mono-num text-[9px] font-bold tracking-normal text-[#7ADAD0] ring-1 ring-[#5ECBC0]/40 sm:inline-block lg:text-xs">
              粉絲自製
            </span>
          </a>

          {/* Desktop Navigation Links */}
          <div className="hidden items-center gap-1.5 lg:flex">
            <a
              href="#roster-section"
              className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-extrabold text-white whitespace-nowrap transition-colors hover:bg-white/20 hover:text-[#7ADAD0] xl:text-base"
            >
              {t(`成員圖鑑 (${MEMBERS.length})`, `멤버 도감 (${MEMBERS.length})`)}
            </a>
            <a
              href="#girl-seat-guide-section"
              className="rounded-full bg-[#5BAE84] px-4 py-1.5 text-sm font-extrabold text-white whitespace-nowrap transition-colors hover:bg-[#4FA87D] xl:text-base"
            >
              {t('女孩選位推薦', '좌석 추천')}
            </a>
            <a
              href="#seat-finder-section"
              className="rounded-full bg-[#5BAE84]/20 px-3.5 py-1.5 text-sm font-extrabold text-[#7ADAD0] whitespace-nowrap ring-1 ring-[#5ECBC0]/35 transition-colors hover:bg-[#5BAE84] hover:text-white xl:text-base"
            >
              {t('24 席面前女孩查詢', '24석 좌석 조회')}
            </a>
            <a
              href="#theme-event-section"
              className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-[#7ADAD0] whitespace-nowrap transition-colors hover:bg-white/10 hover:text-white xl:text-base"
            >
              {t('主題活動', '테마 이벤트')}
            </a>
            <a
              href="#schedule-section"
              className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-white/80 whitespace-nowrap transition-colors hover:bg-white/10 hover:text-[#7ADAD0] xl:text-base"
            >
              {t('應援班表', '응원 일정')}
            </a>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {/* Language Switcher (繁中 / 한국어) — compact on mobile */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('切換為韓文介面', '중국어(번체)로 전환')}
              className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-1 font-mono-num text-[10px] font-black text-amber-200 whitespace-nowrap ring-1 ring-amber-300/50 transition-all hover:bg-amber-400 hover:text-[#212047] sm:px-3 sm:py-1.5 sm:text-xs"
            >
              <span className="sm:hidden">{lang === 'ko' ? '繁' : '한'}</span>
              <span className="hidden sm:inline">{lang === 'ko' ? '繁中' : '한국어'}</span>
            </button>

            {/* 頁首「啦啦隊介紹」點選開啟按鈕（手機以圖示+精簡字呈現） */}
            <button
              type="button"
              onClick={() => setIsTeamIntroOpen(true)}
              className="flex items-center gap-1 rounded-full bg-white/12 px-2 py-1 text-[10px] font-extrabold text-[#7ADAD0] whitespace-nowrap ring-1 ring-[#5ECBC0]/45 transition-all hover:bg-[#5BAE84] hover:text-white sm:px-3 sm:py-1.5 sm:text-xs lg:px-3.5 lg:text-sm"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-3 w-3 shrink-0 sm:hidden"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 16v-4M12 8h.01" strokeLinecap="round" />
              </svg>
              <span className="sm:hidden">{t('介紹', '소개')}</span>
              <span className="hidden sm:inline">{t('啦啦隊介紹', '팀 소개')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveCategory('favorites');
                document
                  .getElementById('roster-section')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              aria-label={t('我的主推', '내 최애')}
              className="flex items-center gap-1 rounded-full bg-[#5BAE84]/25 px-2 py-1 text-[10px] font-bold text-[#7ADAD0] whitespace-nowrap ring-1 ring-[#5BAE84]/45 transition-all hover:bg-[#5BAE84] hover:text-white sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs lg:px-3.5 lg:text-sm"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-3 w-3 shrink-0 text-[#5ECBC0] sm:hidden"
                aria-hidden="true"
              >
                <path d="M12 20.5s-7.5-4.35-9.5-8.6C1.1 8.8 3.2 5 6.8 5c2.1 0 3.9 1.2 5.2 2.9C13.3 6.2 15.1 5 17.2 5c3.6 0 5.7 3.8 4.3 6.9-2 4.25-9.5 8.6-9.5 8.6z" />
              </svg>
              <span className="hidden sm:inline">{t('我的主推', '내 최애')}</span>
              <span className="rounded-full bg-[#5BAE84] px-1.5 py-0.2 font-mono-num text-[10px] font-extrabold text-white lg:text-xs">
                {favoriteIds.length}
              </span>
            </button>

            <a
              href={TEAM_INFO.officialInstagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-[#5BAE84] px-2 py-1 text-[10px] font-extrabold text-white whitespace-nowrap transition-transform hover:bg-[#4FA87D] active:scale-[0.97] sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs lg:px-4 lg:text-sm"
            >
              <span className="sm:hidden">IG</span>
              <span className="hidden sm:inline">{t('官方 IG', '공식 IG')}</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </nav>
      </header>

      {/* Mobile Fixed Bottom Quick-Navigation Bar (Compact Single-Row Floating Pill Matching Top Bar Size + Icons) */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-2 pointer-events-none lg:hidden">
        <nav
          aria-label="手機版底部快速導覽列"
          className="pointer-events-auto flex w-full max-w-[calc(100vw-1rem)] items-center justify-between gap-1 rounded-full bg-[#212047]/95 p-1.5 text-white shadow-[0_12px_32px_rgba(33,32,71,0.35)] ring-1 ring-[#5ECBC0]/30 backdrop-blur-2xl sm:max-w-fit sm:gap-1.5"
        >
          <a
            href="#roster-section"
            className="flex flex-1 items-center justify-center gap-0.5 rounded-full bg-white/10 px-1.5 py-1 text-[10px] font-extrabold text-white whitespace-nowrap transition-colors hover:bg-white/20 active:bg-[#5BAE84] sm:flex-initial sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="h-3 w-3 shrink-0 text-[#7ADAD0] sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>{t('圖鑑', '멤버')}</span>
          </a>
          <a
            href="#girl-seat-guide-section"
            className="flex flex-1 items-center justify-center gap-0.5 rounded-full bg-[#5BAE84] px-1.5 py-1 text-[10px] font-extrabold text-white whitespace-nowrap shadow-2xs transition-colors hover:bg-[#4FA87D] active:bg-[#3F8E67] sm:flex-initial sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-3 w-3 shrink-0 text-white sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <path d="M12 2.75l2.76 5.59 6.17.9-4.46 4.35 1.05 6.15L12 16.83l-5.52 2.91 1.05-6.15-4.46-4.35 6.17-.9L12 2.75z" />
            </svg>
            <span>{t('選位', '추천')}</span>
          </a>
          <a
            href="#seat-finder-section"
            className="flex flex-1 items-center justify-center gap-0.5 rounded-full bg-white/10 px-1.5 py-1 text-[10px] font-extrabold text-[#7ADAD0] whitespace-nowrap ring-1 ring-[#5ECBC0]/35 transition-colors hover:bg-white/20 active:bg-[#5BAE84] active:text-white sm:flex-initial sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="h-3 w-3 shrink-0 text-[#5ECBC0] sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8" />
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v2M12 20v2M2 12h2M20 12h2" strokeLinecap="round" />
            </svg>
            <span>{t('雷達', '레이더')}</span>
          </a>
          <a
            href="#theme-event-section"
            className="flex flex-1 items-center justify-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-1 text-[10px] font-extrabold text-amber-200 whitespace-nowrap ring-1 ring-amber-300/45 transition-colors hover:bg-amber-400 hover:text-[#212047] sm:flex-initial sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="h-3 w-3 shrink-0 text-amber-300 sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.6-.8L12 3z" strokeLinejoin="round" />
            </svg>
            <span>{t('主題日', '테마')}</span>
          </a>
          <a
            href="#schedule-section"
            className="flex flex-1 items-center justify-center gap-0.5 rounded-full bg-white/10 px-1.5 py-1 text-[10px] font-extrabold text-white whitespace-nowrap transition-colors hover:bg-white/20 active:bg-[#5BAE84] sm:flex-initial sm:gap-1 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="h-3 w-3 shrink-0 text-[#7ADAD0] sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M16 3v4M8 3v4M3 10h18" strokeLinecap="round" />
            </svg>
            <span>{t('班表', '일정')}</span>
          </a>
        </nav>
      </div>

      {/* 2.5D Multi-Plane Volleyball Arena Hero */}
      <ArenaParallaxHero onOpenTeamIntro={() => setIsTeamIntroOpen(true)} />

      {/* Main Roster Directory Section */}
      <section
        id="roster-section"
        className="mx-auto max-w-[1440px] px-2.5 pt-10 pb-12 sm:px-6 sm:pt-14 sm:pb-20 lg:px-10 lg:pt-16"
      >
        {/* Section Heading */}
        <div className="flex flex-col justify-between gap-3 border-b border-[#212047]/10 pb-4 sm:gap-5 sm:pb-6 lg:flex-row lg:items-end">
          <div>
            <h2 className="text-2xl font-black tracking-tight text-[#212047] sm:text-4xl lg:text-5xl">
              {t('連莊女孩全體成員應援圖鑑', 'ACE VIVA 전체 멤버 응원 도감')}
            </h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-[#212047]/70 sm:text-sm">
              <span>{t(`2026–2027 連莊女孩 · 全體 ${MEMBERS.length} 人陣容`, `2026–2027 ACE VIVA · 전체 ${MEMBERS.length}명 멤버`)}</span>
              <a
                href="#theme-event-section"
                className="font-bold text-[#3F8E67] transition-colors hover:text-[#212047]"
              >
                {t('11/21–22 致青春主題日 & 賽前活動 ↓', '11/21–22 테마 이벤트 & 사인회 ↓')}
              </a>
            </p>
            {lang === 'ko' && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300/80">
                <span>
                  ※ 본 사이트의 한국어 안내는 기계 번역을 기반으로 제공되며, 오역이나 표기 차이가 있을 수 있습니다. 정확한 일정은 공식 공지를 참고해 주세요.
                </span>
              </p>
            )}
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
            <div className="relative">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('搜尋姓名、背號、MBTI、雙棲球隊...', '이름, 등번호, MBTI, 소속팀 검색...')}
                aria-label={t('搜尋成員姓名、背號、MBTI、IG 或雙棲球隊', '멤버 이름, 등번호, MBTI, IG, 소속팀 검색')}
                className="w-full rounded-full bg-white py-2 pr-4 pl-9 text-xs font-medium text-[#212047] ring-1 ring-[#5BAE84]/35 transition-shadow placeholder:text-[#212047]/40 focus:ring-2 focus:ring-[#212047] focus:outline-none sm:w-64 sm:py-2.5 sm:pl-10 lg:w-72 lg:py-3 lg:text-sm"
              />
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#4FA87D]"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label={t('成員排序方式', '멤버 정렬 방식')}
              className="rounded-full bg-white px-3.5 py-2 text-xs font-bold text-[#212047] ring-1 ring-[#5BAE84]/35 focus:ring-2 focus:ring-[#212047] focus:outline-none sm:px-4 sm:py-2.5 lg:px-5 lg:py-3 lg:text-sm"
            >
              <option value="default">{t('排序：主推 → 座位面前 → 預設', '정렬: 최애 → 내 앞자리 → 기본')}</option>
              <option value="number_asc">{t('排序：主推 → 座位面前 → 背號', '정렬: 최애 → 내 앞자리 → 등번호')}</option>
              <option value="birthday_asc">{t('排序：主推 → 座位面前 → 生日', '정렬: 최애 → 내 앞자리 → 생일')}</option>
            </select>
          </div>
        </div>

        {/* Priority Order & Current Seat Quick-Sync Strip (Compact Visual Badges) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#212047] px-3 py-2 text-white shadow-xs ring-1 ring-[#5ECBC0]/35 sm:mt-4 sm:px-4 sm:py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
            <span className="font-mono-num font-bold text-[#7ADAD0]">
              排序：
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#5BAE84] px-2.5 py-0.5 font-extrabold text-white">
              <span>★ 主推 ({favoriteIds.length})</span>
            </span>
            <span className="text-white/40">→</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 font-extrabold text-[#5ECBC0] ring-1 ring-[#5ECBC0]/50">
              <span>
                ▲ {currentUserSeat.zone}
                {currentUserSeat.seat} 面前＋↔ 鄰區 ({frontSeatMemberMap.size})
              </span>
            </span>
          </div>

          {/* Inline Quick Seat Switcher so User Can Immediately Adjust "My Seat" in Roster */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
            <span className="font-mono-num text-white/75">座位：</span>
            <select
              value={currentUserSeat.matchId}
              onChange={(e) => {
                const next = { ...currentUserSeat, matchId: e.target.value };
                setCurrentUserSeat(next);
                setSeatSimulatorJump({ ...next, timestamp: Date.now() });
              }}
              aria-label="選擇場次日期"
              className="rounded-lg bg-white/12 px-2 py-1 font-mono-num text-[11px] font-bold text-[#7ADAD0] ring-1 ring-white/20 focus:outline-none sm:text-xs"
            >
              {ACTIVE_STATION_ROTATION_SCHEDULES.map((s) => (
                <option
                  key={s.matchId}
                  value={s.matchId}
                  className="bg-[#212047] text-white"
                >
                  {s.dayLabel}（對戰 {s.opponent}）
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              {(['A', 'B', 'C'] as AceZoneId[]).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => {
                    const next = { ...currentUserSeat, zone: z };
                    setCurrentUserSeat(next);
                    setSeatSimulatorJump({ ...next, timestamp: Date.now() });
                  }}
                  className={`rounded-lg px-2 py-0.5 font-mono-num text-[11px] font-extrabold transition-all sm:text-xs ${
                    currentUserSeat.zone === z
                      ? 'bg-[#5BAE84] text-white'
                      : 'bg-white/10 text-white/75 hover:bg-white/20'
                  }`}
                >
                  {z}區
                </button>
              ))}
            </div>

            <select
              value={currentUserSeat.seat}
              onChange={(e) => {
                const next = {
                  ...currentUserSeat,
                  seat: Number(e.target.value),
                };
                setCurrentUserSeat(next);
                setSeatSimulatorJump({ ...next, timestamp: Date.now() });
              }}
              aria-label="選擇座位號碼"
              className="rounded-lg bg-white/12 px-2 py-1 font-mono-num text-[11px] font-bold text-white ring-1 ring-white/20 focus:outline-none sm:text-xs"
            >
              {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                <option
                  key={n}
                  value={n}
                  className="bg-[#212047] text-white"
                >
                  {n} 號席
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="no-scrollbar -mx-1 mt-3.5 flex gap-1.5 overflow-x-auto px-1 pb-1.5 sm:mx-0 sm:mt-6 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
          {(['all', 'leader', 'mc', 'tw_member', 'kr_member'] as const).map(
            (catKey) => {
              const info = CATEGORY_LABELS[catKey];
              const isActive = activeCategory === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setActiveCategory(catKey)}
                  className={`group flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all active:scale-[0.97] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-xs lg:px-6 lg:py-3 lg:text-base ${
                    isActive
                      ? 'bg-[#212047] text-white shadow-[0_10px_25px_-8px_rgba(33,32,71,0.45)]'
                      : 'bg-white text-[#212047]/80 ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                  }`}
                >
                  <span>
                    {catKey === 'all'
                      ? t('全部成員', '전체')
                      : getCategoryLabel(catKey, info.label)}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono-num text-[9px] sm:px-2 sm:py-0.5 sm:text-[10px] lg:text-xs ${
                      isActive
                        ? 'bg-[#5BAE84] text-white'
                        : 'bg-[#E6F5F1] text-[#3F8E67]'
                    }`}
                  >
                    {categoryCounts[catKey]}
                  </span>
                </button>
              );
            }
          )}

          <button
            type="button"
            onClick={() => setActiveCategory('favorites')}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all active:scale-[0.97] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-xs lg:px-6 lg:py-3 lg:text-base ${
              activeCategory === 'favorites'
                ? 'bg-[#5BAE84] text-white shadow-sm'
                : 'bg-[#5BAE84]/15 text-[#212047] hover:bg-[#5BAE84]/25'
            }`}
          >
            <span>{t('我的主推收藏', '내 최애 멤버')}</span>
            <span className="rounded-full bg-[#212047]/15 px-1.5 py-0.2 font-mono-num text-[9px] sm:px-2 sm:py-0.5 sm:text-[10px] lg:text-xs">
              {categoryCounts.favorites}
            </span>
          </button>

          {categoryCounts.birthday_month > 0 && (
            <button
              type="button"
              onClick={() =>
                setActiveCategory(
                  activeCategory === 'birthday_month' ? 'all' : 'birthday_month'
                )
              }
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black whitespace-nowrap transition-all active:scale-[0.97] sm:gap-2 sm:px-5 sm:py-2.5 sm:text-xs lg:px-6 lg:py-3 lg:text-base ${
                activeCategory === 'birthday_month'
                  ? 'bg-amber-500 text-white shadow-sm ring-2 ring-[#212047]'
                  : 'bg-amber-400/20 text-[#212047] ring-1 ring-amber-500/60 hover:bg-amber-400/35'
              }`}
            >
              <span>{t(`★ ${currentMonth} 月壽星`, `★ ${currentMonth}월 생일`)}</span>
              <span className="rounded-full bg-[#212047] px-1.5 py-0.2 font-mono-num text-[9px] text-amber-300 sm:px-2 sm:py-0.5 sm:text-[10px] lg:text-xs">
                {categoryCounts.birthday_month}
              </span>
            </button>
          )}
        </div>

        {/* Special Attribute Filter Strip */}
        <div className="no-scrollbar -mx-1 mt-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:mt-3 sm:flex-wrap sm:overflow-visible sm:px-0">
          <span className="shrink-0 font-mono-num text-[10px] font-extrabold text-[#3F8E67] sm:text-xs">
            {t('特殊屬性：', '특수 속성:')}
          </span>
          <button
            type="button"
            onClick={() => setSelectedAttrTag(null)}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold whitespace-nowrap transition-colors sm:text-xs ${
              selectedAttrTag === null
                ? 'bg-[#212047] text-[#7ADAD0]'
                : 'bg-white text-[#212047]/70 ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
            }`}
          >
            {t('全部', '전체')}
          </button>
          {SPECIAL_ATTRIBUTE_FILTERS.map((attr) => {
            const isSelected = selectedAttrTag === attr;
            return (
              <button
                key={attr}
                type="button"
                onClick={() =>
                  setSelectedAttrTag((prev) => (prev === attr ? null : attr))
                }
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold whitespace-nowrap transition-colors sm:text-xs ${
                  isSelected
                    ? 'bg-amber-500 text-white ring-1 ring-[#212047]'
                    : 'bg-amber-50 text-amber-900 ring-1 ring-amber-400/50 hover:bg-amber-100'
                }`}
              >
                {getSpecialAttr(attr)}
              </button>
            );
          })}
        </div>

        {/* Empty State */}
        {displayedMembers.length === 0 && (
          <div className="mt-10 rounded-[2rem] bg-white p-10 text-center ring-1 ring-[#212047]/10">
            <p className="text-base font-extrabold text-[#212047] sm:text-lg">
              找不到符合條件的連莊女孩成員
            </p>
            <p className="mt-2 text-xs text-[#212047]/65 sm:text-sm">
              請嘗試調整搜尋關鍵字或切換上方分類篩選標籤。
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-full bg-[#212047] px-5 py-2.5 text-xs font-bold text-white"
            >
              重置所有篩選條件
            </button>
          </div>
        )}

        {/* Member Cards Grid: 3 Columns Compact on Mobile (6-9+ Visible at Once) / 2-4 Columns on Tablet & Desktop */}
        <div
          id="roster-cards-grid"
          className="mt-3.5 grid grid-cols-3 gap-2 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4"
        >
          {displayedMembers.map((member) => {
            const isFav = favoriteIds.includes(member.id);
            const frontInfo = frontSeatMemberMap.get(member.id);
            const isBirthdayStar = isCurrentMonthBirthday(
              member.birthday,
              currentMonth
            );
            const nameCopyKey = `${member.id}:name`;
            const igCopyKey = `${member.id}:ig`;

            return (
              <article
                key={member.id}
                className={`group relative min-w-0 rounded-2xl p-0.5 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_24px_60px_-15px_rgba(33,32,71,0.18)] sm:rounded-[2rem] sm:p-1.5 ${
                  isFav
                    ? 'bg-[#5BAE84] ring-2 ring-[#5BAE84] shadow-[0_10px_28px_-8px_rgba(91,174,132,0.45)]'
                    : frontInfo
                      ? 'bg-[#212047]/20 ring-2 ring-[#5ECBC0] shadow-[0_10px_25px_-8px_rgba(33,32,71,0.2)]'
                      : isBirthdayStar
                        ? 'bg-gradient-to-br from-amber-300 via-[#5ECBC0] to-amber-400 ring-2 ring-amber-500 shadow-[0_14px_35px_-10px_rgba(245,158,11,0.35)]'
                        : 'bg-[#D5EFE9]/80 ring-1 ring-[#5BAE84]/30 hover:bg-[#5BAE84]/30'
                }`}
              >
                {/* Inner Core */}
                <div className="roster-card-inner flex h-full flex-col justify-between overflow-hidden rounded-[calc(1rem-2px)] bg-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)] sm:rounded-[calc(2rem-0.375rem)]">
                  <div>
                    {/* Portrait Wrapper + Priority Ribbon + Floating Favorite Heart */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSelectedMember(member)}
                        aria-label={`開啟 ${member.name} 的詳細個人檔案`}
                        className="block w-full text-left focus:outline-none"
                      >
                        {/* Mobile: Compact 5:4 Face-Centered Close-Up (Fits 3x2 = 6 to 3x3 = 9 Cards per Screen); Tablet/Desktop: 3:4 Portrait */}
                        <MemberPortrait
                          member={member}
                          variant="avatar"
                          className="aspect-[5/4] w-full sm:hidden"
                        />
                        <MemberPortrait
                          member={member}
                          variant="card"
                          className="hidden aspect-[3/4] w-full sm:block"
                        />
                      </button>

                      {/* Top-Left Priority / Birthday Badge */}
                      {isFav ? (
                        <div className="pointer-events-none absolute top-1.5 left-1.5 z-20 inline-flex items-center gap-0.5 rounded-full bg-[#5BAE84] px-1.5 py-0.5 font-mono-num text-[9px] font-black text-white shadow-xs ring-1 ring-white sm:top-3.5 sm:left-3.5 sm:px-3 sm:py-1 sm:text-xs">
                          <span>★ {t('主推', '최애')}</span>
                        </div>
                      ) : frontInfo ? (
                        <div
                          className={`pointer-events-none absolute top-1.5 left-1.5 z-20 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono-num text-[9px] font-black shadow-xs ring-1 sm:top-3.5 sm:left-3.5 sm:px-3 sm:py-1 sm:text-xs ${
                            frontInfo.relation === 'direct'
                              ? 'bg-[#212047]/90 text-[#5ECBC0] ring-[#5ECBC0]'
                              : 'bg-[#3F8E67]/95 text-white ring-[#7ADAD0]'
                          }`}
                        >
                          <span>
                            {frontInfo.relation === 'direct'
                              ? `▲ ${currentUserSeat.zone}${currentUserSeat.seat}${t('面前', ' 앞')}`
                              : `↔ ${t('鄰區', '인접')}${frontInfo.adjShortZone}`}
                          </span>
                        </div>
                      ) : isBirthdayStar ? (
                        <div className="pointer-events-none absolute top-1.5 left-1.5 z-20 inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 font-mono-num text-[9px] font-black text-white shadow-xs ring-1 ring-white sm:top-3.5 sm:left-3.5 sm:px-3 sm:py-1 sm:text-xs">
                          <span>★ {currentMonth}{t('月壽星', '월 생일')}</span>
                        </div>
                      ) : null}

                      {/* Favorite Toggle Pill */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(member.id);
                        }}
                        aria-label={
                          isFav
                            ? `將 ${member.name} 從我的主推移除`
                            : `將 ${member.name} 加入我的主推`
                        }
                        className={`absolute top-1.5 right-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full transition-all active:scale-90 sm:top-3.5 sm:right-3.5 sm:h-9 sm:w-9 lg:h-10 lg:w-10 ${
                          isFav
                            ? 'bg-[#5BAE84] text-white shadow-md'
                            : 'bg-[#212047]/65 text-white hover:bg-[#212047] hover:text-[#7ADAD0]'
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill={isFav ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth="1.5"
                          className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-5 lg:w-5"
                        >
                          <path
                            d="M12 20.5s-7.5-4.35-9.5-8.6C1.1 8.8 3.2 5 6.8 5c2.1 0 3.9 1.2 5.2 2.9C13.3 6.2 15.1 5 17.2 5c3.6 0 5.7 3.8 4.3 6.9-2 4.25-9.5 8.6-9.5 8.6z"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </div>

                    {/* Card Body Info: Compact on Mobile (<sm) / Full Editorial on Tablet & Desktop (sm+) */}
                    <div className="p-1.5 sm:p-5 lg:p-6">
                      {/* Mobile Compact Body */}
                      <div className="sm:hidden">
                        <div className="flex items-baseline justify-between gap-1">
                          <h3 className="truncate text-xs font-black tracking-tight text-[#212047]">
                            <button
                              type="button"
                              onClick={() => setSelectedMember(member)}
                              className="truncate text-left focus:outline-none"
                            >
                              {getMemberName(member)}
                            </button>
                          </h3>
                          <span className="shrink-0 font-mono-num text-[10px] font-extrabold text-[#4FA87D]">
                            #{member.number}
                          </span>
                        </div>

                        {frontInfo ? (
                          <div className="mt-0.5 truncate rounded bg-[#E6F5F1] px-1 py-0.2 font-mono-num text-[9px] font-extrabold text-[#212047]">
                            {frontInfo.relation === 'direct'
                              ? `▲ ${frontInfo.setsShortLabel}面前`
                              : `↔ 鄰區${frontInfo.adjShortZone}`}
                          </div>
                        ) : (
                          <div className="mt-0.5 flex items-center justify-between gap-0.5 text-[9px] font-bold text-[#212047]/70">
                            <span
                              className={
                                isBirthdayStar
                                  ? 'font-black text-amber-700'
                                  : 'truncate'
                              }
                            >
                              {isBirthdayStar ? '★' : ''}
                              {member.birthday.replace(/\s+/g, '')}
                            </span>
                            <ZodiacIcon
                              zodiac={member.zodiac}
                              className="h-3 w-3 shrink-0"
                            />
                          </div>
                        )}
                      </div>

                      {/* Tablet / Desktop Full Body */}
                      <div className="hidden sm:block">
                        <div className="flex items-baseline justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-xl font-black tracking-tight text-[#212047] lg:text-2xl">
                                <button
                                  type="button"
                                  onClick={() => setSelectedMember(member)}
                                  className="text-left hover:text-[#4FA87D] focus:outline-none"
                                >
                                  {member.name}
                                </button>
                              </h3>
                              <span className="rounded-md bg-[#E6F5F1] px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#3F8E67] lg:text-xs">
                                {member.mbti}
                              </span>
                            </div>

                            {frontInfo && (
                              <div
                                className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-extrabold ${
                                  frontInfo.relation === 'direct'
                                    ? 'bg-[#212047] text-[#5ECBC0]'
                                    : 'bg-[#E6F5F1] text-[#3F8E67] ring-1 ring-[#5BAE84]/50'
                                }`}
                              >
                                <span>
                                  {frontInfo.relation === 'direct'
                                    ? `▲ 你的座位 ${currentUserSeat.zone}${currentUserSeat.seat} 正前方（${frontInfo.setsLabel}）`
                                    : `↔ 隔壁緊鄰區 ${frontInfo.adjZoneLabel}（${frontInfo.setsLabel}）`}
                                </span>
                              </div>
                            )}

                            {/* Birthday + Custom Zodiac Icon */}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-num text-[11px] font-bold lg:text-xs ${
                                  isBirthdayStar
                                    ? 'bg-amber-400/25 font-black text-amber-900 ring-1 ring-amber-500'
                                    : 'bg-[#F4FAF8] text-[#212047]/70 ring-1 ring-[#212047]/10'
                                }`}
                              >
                                {isBirthdayStar && (
                                  <span className="text-amber-600">★</span>
                                )}
                                <span>{member.birthday}</span>
                                {isBirthdayStar && <span>· 本月壽星</span>}
                              </span>

                              <span className="inline-flex items-center gap-1 rounded-full bg-[#F4FAF8] py-0.5 pr-2 pl-0.5 text-[11px] font-bold text-[#212047]/80 ring-1 ring-[#5BAE84]/30 lg:text-xs">
                                <ZodiacIcon
                                  zodiac={member.zodiac}
                                  className="h-4.5 w-4.5"
                                />
                                <span>{member.zodiac}</span>
                              </span>
                            </div>
                          </div>

                          <span className="shrink-0 font-editorial text-3xl font-bold text-[#4FA87D] italic lg:text-4xl">
                            #{member.number}
                          </span>
                        </div>

                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#212047]/70 lg:text-sm">
                          {member.tagline}
                        </p>

                        {/* Dual Team & Special Attribute Chips */}
                        <div className="mt-3.5 flex flex-wrap gap-1.5">
                          {member.dualTeams.map((team) => (
                            <span
                              key={team}
                              className="rounded-md bg-[#F4FAF8] px-2 py-0.5 text-[11px] font-semibold text-[#212047] ring-1 ring-[#5BAE84]/30 lg:px-2.5 lg:py-1 lg:text-xs"
                            >
                              {team}
                            </span>
                          ))}
                          {member.specialAttributes
                            .filter((attr) => attr !== '雙棲應援')
                            .slice(0, 2)
                            .map((attr) => (
                              <span
                                key={attr}
                                className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-400/50 lg:px-2.5 lg:py-1 lg:text-xs"
                              >
                                {getSpecialAttr(attr)}
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Prominent 1-Click Open IG Button + Quick Copy on Both Mobile & Desktop */}
                  <div className="flex flex-col gap-1 border-t border-[#212047]/[0.07] bg-[#F4FAF8] px-1.5 py-1.5 sm:gap-2 sm:px-4 sm:py-3.5 lg:px-5 lg:py-4">
                    {/* Prominent 1-Click Open Instagram Button (Visible on Both Mobile & Desktop!) */}
                    <a
                      href={member.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`一鍵開啟 ${member.name} 的官方 Instagram (@${member.instagramHandle})`}
                      className="flex w-full items-center justify-between gap-1 rounded-lg bg-gradient-to-r from-[#212047] via-[#2C2A5E] to-[#3F8E67] px-2 py-1 text-white shadow-xs ring-1 ring-[#5ECBC0]/40 transition-all hover:brightness-110 active:scale-95 sm:rounded-xl sm:px-3.5 sm:py-2"
                    >
                      <span className="flex min-w-0 items-center gap-1 sm:gap-2">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="h-3 w-3 shrink-0 text-[#5ECBC0] sm:h-4 sm:w-4"
                        >
                          <rect x="2" y="2" width="20" height="20" rx="5" />
                          <circle cx="12" cy="12" r="4" />
                          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                        </svg>
                        <span className="truncate font-mono-num text-[10px] font-black tracking-tight text-white sm:hidden">
                          IG ↗
                        </span>
                        <span className="hidden truncate font-mono-num text-xs font-black text-white sm:inline lg:text-sm">
                          IG @{member.instagramHandle}
                        </span>
                      </span>
                      <span className="hidden shrink-0 rounded-full bg-[#5BAE84] px-2 py-0.5 text-[10px] font-extrabold text-white sm:inline-block lg:text-xs">
                        一鍵開啟 ↗
                      </span>
                    </a>

                    {/* Secondary Row: Copy Name / Copy @IG / Open Profile */}
                    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 sm:gap-1.5">
                      <button
                        type="button"
                        onClick={(e) =>
                          handleCopyMemberInfo(member.name, nameCopyKey, e)
                        }
                        className={`truncate rounded-md px-1 py-0.5 font-mono-num text-[9px] font-bold transition-all active:scale-95 sm:rounded-lg sm:px-1.5 sm:py-1 sm:text-[10px] lg:py-1.5 lg:text-xs ${
                          copiedCardKey === nameCopyKey
                            ? 'bg-[#5BAE84] text-white'
                            : 'bg-white text-[#212047] ring-1 ring-[#212047]/12 hover:bg-[#E6F5F1]'
                        }`}
                      >
                        {copiedCardKey === nameCopyKey
                          ? '已複製'
                          : '複製名'}
                      </button>

                      <button
                        type="button"
                        onClick={(e) =>
                          handleCopyMemberInfo(
                            `@${member.instagramHandle}`,
                            igCopyKey,
                            e
                          )
                        }
                        className={`truncate rounded-md px-1 py-0.5 font-mono-num text-[9px] font-bold transition-all active:scale-95 sm:rounded-lg sm:px-1.5 sm:py-1 sm:text-[10px] lg:py-1.5 lg:text-xs ${
                          copiedCardKey === igCopyKey
                            ? 'bg-[#5BAE84] text-white'
                            : 'bg-[#212047]/90 text-[#7ADAD0] hover:bg-[#212047]'
                        }`}
                      >
                        {copiedCardKey === igCopyKey
                          ? '已複製'
                          : '複製@IG'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedMember(member)}
                        className="hidden items-center justify-center gap-0.5 rounded-lg bg-[#E6F5F1] px-1.5 py-1 text-[10px] font-extrabold text-[#212047] ring-1 ring-[#5BAE84]/35 transition-colors hover:bg-[#5BAE84] hover:text-white sm:inline-flex lg:py-1.5 lg:text-xs"
                      >
                        <span>詳細檔案</span>
                        <span>→</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Girl-Centric Seat Recommendation Guide */}
      <GirlSeatRecommendationSection
        favoriteIds={favoriteIds}
        selectedGear={selectedGear}
        onSelectGear={setSelectedGear}
        onOpenMemberDetail={(m) => setSelectedMember(m)}
        onJumpToSeatSimulator={(matchId, zone, seat, girlId) => {
          setCurrentUserSeat({ matchId, zone, seat });
          setSeatSimulatorJump({
            matchId,
            zone,
            seat,
            girlId,
            timestamp: Date.now(),
          });
          document
            .getElementById('seat-finder-section')
            ?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* Interactive 2F ACE Zone (A/B/C · 24 Seats) Seat & Girl Station Finder */}
      <SeatFinderSection
        favoriteIds={favoriteIds}
        selectedGear={selectedGear}
        onSelectGear={setSelectedGear}
        externalSelection={seatSimulatorJump}
        onSeatChange={setCurrentUserSeat}
        onOpenMemberDetail={(m) => setSelectedMember(m)}
        onTriggerEasterEgg={triggerChristmasEasterEgg}
      />

      {/* Theme Week & Pre-Game Event Guide Section */}
      <ThemeEventSection onOpenMemberDetail={(m) => setSelectedMember(m)} />

      {/* Bidirectional Home Match Attendance Schedule Section */}
      <ScheduleSection
        selectedMemberId={scheduleMemberFilter}
        favoriteIds={favoriteIds}
        onSelectMemberFilter={setScheduleMemberFilter}
        onOpenMemberDetail={(m) => setSelectedMember(m)}
      />

      {/* Dedicated Disclaimer & Official Announcement Notice Section + Footer */}
      <footer
        id="disclaimer-section"
        className="border-t border-[#212047]/10 bg-[#212047] text-white"
      >
        <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 sm:py-16 lg:px-10">
          {/* Prominent Fan-Made Disclaimer Banner */}
          <div className="mb-10 rounded-[1.75rem] border border-[#5ECBC0]/35 bg-white/[0.06] p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)] sm:p-7 lg:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#5BAE84] px-3 py-1 font-mono-num text-[10px] font-extrabold tracking-[0.14em] text-white lg:text-xs">
                  粉絲自製與免責聲明
                </span>
                <span className="font-mono-num text-xs font-bold text-[#7ADAD0] lg:text-sm">
                  非官方應援網站 · 請以官方實際公告為準
                </span>
              </div>
              <a
                href={TEAM_INFO.officialInstagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#7ADAD0] transition-colors hover:bg-[#5BAE84] hover:text-white lg:px-4 lg:py-1.5 lg:text-sm"
              >
                <span>前往連莊女孩官方 IG 查閱最新公告</span>
                <span>↗</span>
              </a>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 text-xs leading-relaxed text-white/80 md:grid-cols-2 lg:grid-cols-4 lg:text-sm">
              <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 lg:p-5">
                <div className="font-mono-num text-[10px] font-bold tracking-[0.15em] text-[#7ADAD0] lg:text-xs">
                  01 · 網站性質說明
                </div>
                <div className="mt-1 font-extrabold text-white lg:text-base">
                  純粉絲自製之非營利應援工具
                </div>
                <p className="mt-1.5 text-white/75">
                  本網站由支持臺中連莊職業排球隊與連莊女孩（Ace Viva）之球迷粉絲獨立製作與維護，旨在方便球迷查詢成員資料、應援班表與集氣區視角，與球團及經紀公司無任何官方委任或商業從屬關係。
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 lg:p-5">
                <div className="font-mono-num text-[10px] font-bold tracking-[0.15em] text-[#7ADAD0] lg:text-xs">
                  02 · 班表與座位推算免責
                </div>
                <div className="mt-1 font-extrabold text-white lg:text-base">
                  一律以官方最新實際公告為準
                </div>
                <p className="mt-1.5 text-white/75">
                  站內所列之出席名單、2F 集氣區（A / B / C 區）各局站位、破 10 分換位規則、1–24 號座位視角對應與主推距離計算，均為依據官方公開貼文所作之輔助推算；若遇現場座位編號調整、動線變更或成員臨時異動，概以官方與現場實際公告為準。
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 lg:p-5">
                <div className="font-mono-num text-[10px] font-bold tracking-[0.15em] text-[#7ADAD0] lg:text-xs">
                  03 · 圖像與商標權歸屬
                </div>
                <div className="mt-1 font-extrabold text-white lg:text-base">
                  權利歸屬原官方與成員所有
                </div>
                <p className="mt-1.5 text-white/75">
                  本站引用之成員形象照及相關名稱，其著作權、商標權與肖像權均歸屬臺中連莊職業排球隊、LEXX 原質娛樂及各成員本人所有，本站僅作非營利應援推廣與資訊索引使用。
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-amber-300/30 lg:p-5">
                <div className="font-mono-num text-[10px] font-bold tracking-[0.15em] text-amber-300 lg:text-xs">
                  {t('04 · 韓文機器翻譯免責', '04 · 한국어 기계 번역 면책')}
                </div>
                <div className="mt-1 font-extrabold text-white lg:text-base">
                  {t('韓文介面由機器翻譯產生，僅供參考', '기계 번역 기반 안내 (참고용)')}
                </div>
                <p className="mt-1.5 text-white/75">
                  {t(
                    '本網站之韓文語系與成員韓文音譯名稱係透過機器翻譯輔助生成，可能存在語意誤差或譯名差異，實際資訊請一律以繁體中文原文及官方公告為準。（한국어 번역은 기계 번역을 통해 제공되며, 오역이 있을 수 있습니다.）',
                    '본 사이트의 한국어 번역 및 멤버 한글 음차 표기는 기계 번역을 통해 제공되며, 오역이나 표기 차이가 있을 수 있습니다. 정확한 정보는 번체 중국어 원문 및 공식 인스타그램 공지를 기준으로 확인해 주세요.'
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:gap-10">
            <div className="md:col-span-6">
              <div className="flex flex-wrap items-center gap-3">
                <img
                  src={TEAM_INFO.logoPath}
                  alt="粉絲自製應援雷達圖示"
                  className="h-10 w-10 shrink-0 rounded-xl object-contain lg:h-12 lg:w-12"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-black tracking-wider text-[#7ADAD0] lg:text-3xl">
                    連莊女孩應援指南
                  </span>
                  <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono-num text-[10px] font-bold text-white/80 lg:text-xs">
                    粉絲自製非官方網站
                  </span>
                </div>
              </div>
              <p className="mt-3 max-w-lg text-xs leading-relaxed text-white/75 lg:text-sm">
                粉絲自製之台灣職業排球聯盟（TPVL）臺中連莊職業排球隊啦啦隊應援介紹、2F 集氣區選位推薦與班表查詢平台。資料來源整理自維基百科「Ace Viva」條目與官方 Instagram (@ace_viva_official) 公開資訊，實際資訊請以官方公告為準。
              </p>
            </div>

            <div className="md:col-span-6">
              <div className="rounded-2xl border border-[#5ECBC0]/25 bg-white/[0.05] p-4 sm:p-5 lg:p-6">
                <div className="font-mono-num text-[10px] font-bold tracking-[0.2em] text-[#7ADAD0] lg:text-xs">
                  官方資訊查證管道
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/80 lg:text-sm">
                  購票選位前或進場應援當日，建議先前往以下官方社群確認最新班表與現場活動公告：
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={TEAM_INFO.officialInstagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#5BAE84] px-3.5 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-[#4FA87D] lg:px-4 lg:py-2 lg:text-sm"
                  >
                    連莊女孩官方 IG (@{TEAM_INFO.officialInstagramHandle}) ↗
                  </a>
                  <a
                    href={TEAM_INFO.clubInstagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20 lg:px-4 lg:py-2 lg:text-sm"
                  >
                    臺中連莊球團 IG (@{TEAM_INFO.clubInstagramHandle}) ↗
                  </a>
                  <a
                    href={TEAM_INFO.wikipediaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20 lg:px-4 lg:py-2 lg:text-sm"
                  >
                    維基百科條目 ↗
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/55 sm:mt-10 sm:pt-8 lg:text-sm">
            <span>
              © 2026–2027 連莊女孩粉絲自製應援網站（非官方，所有資訊以官方實際公告為準）
            </span>
            <div className="flex flex-wrap items-center gap-5">
              <a
                href={TEAM_INFO.officialInstagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#7ADAD0]"
              >
                官方 IG (@ace_viva_official)
              </a>
              <a
                href={TEAM_INFO.wikipediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#7ADAD0]"
              >
                維基百科 Ace Viva
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* 頁首點選開啟之「啦啦隊介紹与成軍誌要」收納彈窗（平常不佔用頁面空間） */}
      {isTeamIntroOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#212047]/80 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setIsTeamIntroOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="連莊女孩啦啦隊介紹與成軍誌要"
            className="max-h-[90dvh] w-full max-w-4xl overflow-y-auto rounded-[1.75rem] bg-[#D5EFE9] p-1.5 shadow-2xl ring-1 ring-[#5ECBC0]/45 sm:rounded-[2rem] sm:p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rounded-[calc(1.75rem-0.375rem)] bg-white p-4 sm:rounded-[calc(2rem-0.375rem)] sm:p-7">
              {/* Top Modal Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[#212047]/10 pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src={TEAM_INFO.logoPath}
                    alt="粉絲自製應援雷達圖示"
                    className="h-10 w-10 shrink-0 rounded-xl object-contain sm:h-12 sm:w-12"
                  />
                  <div>
                    <span className="inline-block rounded-full bg-[#212047] px-2.5 py-0.5 text-[10px] font-bold text-[#7ADAD0] sm:text-xs">
                      臺中連莊職業排球隊專屬啦啦隊
                    </span>
                    <h2 className="mt-0.5 text-lg font-black text-[#212047] sm:text-2xl">
                      連莊女孩（Ace Viva）啦啦隊介紹與成軍誌要
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTeamIntroOpen(false)}
                  className="shrink-0 rounded-full bg-[#212047]/10 px-4 py-1.5 text-xs font-extrabold text-[#212047] transition-colors hover:bg-[#212047] hover:text-white"
                >
                  關閉 ✕
                </button>
              </div>

              {/* Team Introduction Text & Metrics */}
              <div className="mt-4 rounded-2xl bg-[#F4FAF8] p-4 ring-1 ring-[#5BAE84]/30 sm:p-5">
                <p className="text-xs leading-relaxed text-[#212047]/85 sm:text-sm lg:text-base">
                  2025 年台灣職業排球聯盟（TPVL）成立，臺中連莊職業排球隊於 2026 年 8 月新賽季重新組建專屬啦啦隊品牌「Ace Viva（連莊女孩）」，由 LEXX 原質娛樂負責經紀營運。團隊由創隊首任隊長{' '}
                  <strong className="font-black text-[#212047]">
                    Yuri（#6 陳洛心）
                  </strong>
                  、應援團長{' '}
                  <strong className="font-black text-[#212047]">
                    馬妹（#41）
                  </strong>
                  、主場雙主持人{' '}
                  <strong className="font-black text-[#212047]">
                    巫苡萱（#111）與心璇（#25）
                  </strong>
                  ，以及韓國職棒「韓籍三本柱」{' '}
                  <strong className="font-black text-[#212047]">
                    車榮玹（#21）、李珠熙（#20）、鄭熙靜（#42）
                  </strong>{' '}
                  等共 18 位成員組成。
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl bg-white p-3 ring-1 ring-[#5BAE84]/25">
                    <div className="font-mono-num text-lg font-black text-[#212047] sm:text-xl">
                      16 + 2 人
                    </div>
                    <div className="text-xs font-bold text-[#212047]/65">
                      16 位隊員與 2 位主持
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-[#5BAE84]/25">
                    <div className="font-mono-num text-lg font-black text-[#4FA87D] sm:text-xl">
                      韓籍三本柱
                    </div>
                    <div className="text-xs font-bold text-[#212047]/65">
                      車榮玹 · 李珠熙 · 鄭熙靜
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-[#5BAE84]/25">
                    <div className="font-mono-num text-lg font-black text-[#212047] sm:text-xl">
                      2026 年 8 月
                    </div>
                    <div className="text-xs font-bold text-[#212047]/65">
                      LEXX 原質娛樂經紀
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-[#5BAE84]/25">
                    <div className="font-mono-num text-lg font-black text-[#4FA87D] sm:text-xl">
                      臺中台體大
                    </div>
                    <div className="text-xs font-bold text-[#212047]/65">
                      2F 集氣區 A / B / C 應援
                    </div>
                  </div>
                </div>
              </div>

              {/* Core Leaders Quick Cards (Captain, Cheer Leader, Korean 3 Pillars) */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsTeamIntroOpen(false);
                    setSelectedMember(captainYuri);
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-[#212047] p-3.5 text-left text-white ring-1 ring-[#5ECBC0]/40 transition-transform hover:scale-[1.01]"
                >
                  <MemberPortrait
                    member={captainYuri}
                    variant="avatar"
                    className="h-14 w-14 shrink-0 rounded-full ring-2 ring-[#5ECBC0]"
                  />
                  <div className="min-w-0">
                    <span className="rounded-full bg-[#5BAE84] px-2 py-0.5 text-[10px] font-bold text-white">
                      創隊首任隊長 #6
                    </span>
                    <div className="mt-1 text-base font-black">
                      Yuri 陳洛心
                    </div>
                    <div className="text-xs text-[#7ADAD0]">點此檢視檔案 →</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsTeamIntroOpen(false);
                    setSelectedMember(leaderMamai);
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-[#212047] p-3.5 text-left text-white ring-1 ring-[#5ECBC0]/40 transition-transform hover:scale-[1.01]"
                >
                  <MemberPortrait
                    member={leaderMamai}
                    variant="avatar"
                    className="h-14 w-14 shrink-0 rounded-full ring-2 ring-[#5ECBC0]"
                  />
                  <div className="min-w-0">
                    <span className="rounded-full bg-[#5BAE84] px-2 py-0.5 text-[10px] font-bold text-white">
                      應援團長 #41
                    </span>
                    <div className="mt-1 text-base font-black">馬妹</div>
                    <div className="text-xs text-[#7ADAD0]">點此檢視檔案 →</div>
                  </div>
                </button>

                <div className="flex flex-col justify-center rounded-2xl bg-[#E6F5F1] p-3.5 ring-1 ring-[#5BAE84]/40">
                  <div className="text-[11px] font-extrabold text-[#3F8E67]">
                    韓籍三本柱強勢加盟
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {koreanAces.map((kr) => (
                      <button
                        key={kr.id}
                        type="button"
                        onClick={() => {
                          setIsTeamIntroOpen(false);
                          setSelectedMember(kr);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-black text-[#212047] ring-1 ring-[#212047]/15 hover:bg-[#212047] hover:text-white"
                      >
                        <MemberPortrait
                          member={kr}
                          variant="avatar"
                          className="h-5 w-5 rounded-full"
                        />
                        <span>
                          #{kr.number} {kr.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Historical Milestones */}
              <div className="mt-4">
                <div className="text-xs font-extrabold text-[#212047]">
                  品牌成軍重要里程碑
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {TEAM_INFO.historyMilestones.map((milestone) => (
                    <div
                      key={milestone.date}
                      className="rounded-2xl bg-[#212047] p-4 text-white"
                    >
                      <div className="font-mono-num text-xs font-bold text-[#7ADAD0]">
                        {milestone.date}
                      </div>
                      <div className="mt-1 text-sm font-extrabold text-white">
                        {milestone.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-white/75">
                        {milestone.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Official Channels & Fan Disclaimer Footer */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#212047]/10 pt-4">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={TEAM_INFO.officialInstagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#5BAE84] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4FA87D]"
                  >
                    連莊女孩官方 IG (@{TEAM_INFO.officialInstagramHandle}) ↗
                  </a>
                  <a
                    href={TEAM_INFO.clubInstagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#212047] px-4 py-2 text-xs font-bold text-white hover:bg-[#2E2C5E]"
                  >
                    臺中連莊球團 IG (@{TEAM_INFO.clubInstagramHandle}) ↗
                  </a>
                  <a
                    href={TEAM_INFO.wikipediaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#F4FAF8] px-4 py-2 text-xs font-bold text-[#212047] ring-1 ring-[#212047]/15 hover:bg-[#E6F5F1]"
                  >
                    維基百科條目 ↗
                  </a>
                </div>
                <span className="text-[11px] font-semibold text-[#212047]/65">
                  ※ 本站為粉絲自製非官方應援工具，實際資訊請以官方公告為準。
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Native <dialog> Member Detail Modal */}
      <MemberDetailDialog
        member={selectedMember}
        members={displayedMembers.length > 0 ? displayedMembers : MEMBERS}
        isFavorite={
          selectedMember ? favoriteIds.includes(selectedMember.id) : false
        }
        onToggleFavorite={toggleFavorite}
        onClose={() => setSelectedMember(null)}
        onSelectScheduleMember={handleSelectScheduleMemberFromModal}
        onSelectMember={setSelectedMember}
      />
    </div>
  );
};

export default App;
