import React, { useMemo, useState } from 'react';
import { MEMBERS, type AceVivaMember } from '../data/members';
import { getPhaseAdjacentBonds } from '../data/memberRelations';
import {
  ACTIVE_STATION_ROTATION_SCHEDULES,
  CAMERA_GEARS,
  CLOSEST_STATION_SCHEDULE,
  MAX_PHYSICAL_SEAT_COORD,
  computePhaseDistance,
  evaluateGearTrafficLight,
  findGirlPhaseDistance,
  getCameraGearProfile,
  getFullMatchGirlDistanceSummary,
  getMultiFavoriteTopSeats,
  getSeatPositionMapping,
  getZoneSlotIndexForSeat,
  toPhysicalSeatCoord,
  type AceZoneId,
  type CameraGearId,
  type PhaseDistanceDetail,
} from '../data/schedule';
import { MemberPortrait } from './MemberPortrait';
import { useLanguage } from '../i18n/LanguageContext';
import {
  JINGLE_BELLS_TRIGGER_NOTES,
  playZoneStepNote,
} from '../utils/christmasAudio';
import {
  OshiStrategyCardModal,
  type StrategyCardMode,
} from './OshiStrategyCardModal';

interface SeatFinderSectionProps {
  favoriteIds: string[];
  selectedGear?: CameraGearId;
  onSelectGear?: (gear: CameraGearId) => void;
  externalSelection?: {
    matchId: string;
    zone: AceZoneId;
    seat: number;
    girlId?: string;
    timestamp: number;
  } | null;
  onSeatChange?: (selection: {
    matchId: string;
    zone: AceZoneId;
    seat: number;
  }) => void;
  onOpenMemberDetail: (member: AceVivaMember) => void;
  onTriggerEasterEgg?: () => void;
}

const ZONES: {
  id: AceZoneId;
  shortTitle: string;
  title: string;
  subtitle: string;
  badge: string;
}[] = [
  {
    id: 'A',
    shortTitle: 'A 區（右）',
    title: '2F 集氣 A 區',
    subtitle: '觀眾右手邊看台 · 1–24 號（A24 接 B1）',
    badge: '集氣 A 區',
  },
  {
    id: 'B',
    shortTitle: 'B 區（中）',
    title: '2F 集氣 B 區',
    subtitle: '正中央看台 · 1–24 號（B1 接 A24 · B24 接 C1）',
    badge: '集氣 B 區',
  },
  {
    id: 'C',
    shortTitle: 'C 區（左）',
    title: '2F 集氣 C 區',
    subtitle: '觀眾左手邊看台 · 1–24 號（C1 接 B24）',
    badge: '集氣 C 區',
  },
];

const STATION_SEGMENTS: {
  slotIndex: number;
  shortTitle: string;
  coreSeat: number;
  widthPercent: string;
}[] = [
  {
    slotIndex: 0,
    shortTitle: '左位 1–8',
    coreSeat: 5,
    widthPercent: '33.33%',
  },
  {
    slotIndex: 1,
    shortTitle: '中位 9–16',
    coreSeat: 12,
    widthPercent: '33.34%',
  },
  {
    slotIndex: 2,
    shortTitle: '右位 17–24',
    coreSeat: 20,
    widthPercent: '33.33%',
  },
];

const STATION_SEGMENTS_4: {
  slotIndex: number;
  shortTitle: string;
  coreSeat: number;
  widthPercent: string;
}[] = [
  {
    slotIndex: 0,
    shortTitle: '1–6 號',
    coreSeat: 3,
    widthPercent: '25%',
  },
  {
    slotIndex: 1,
    shortTitle: '7–12 號',
    coreSeat: 9,
    widthPercent: '25%',
  },
  {
    slotIndex: 2,
    shortTitle: '13–18 號',
    coreSeat: 15,
    widthPercent: '25%',
  },
  {
    slotIndex: 3,
    shortTitle: '19–24 號',
    coreSeat: 21,
    widthPercent: '25%',
  },
];

const ALL_24_SEATS = Array.from({ length: 24 }, (_, i) => i + 1);

export const SeatFinderSection: React.FC<SeatFinderSectionProps> = ({
  favoriteIds,
  selectedGear,
  onSelectGear,
  externalSelection,
  onSeatChange,
  onOpenMemberDetail,
  onTriggerEasterEgg,
}) => {
  const { t, getMemberName, getExperienceShort } = useLanguage();
  const easterEggTarget = 'ABBABBABBAC';
  const matchedPrefixLenRef = React.useRef<number>(0);

  const handleZoneButtonClick = (zone: AceZoneId) => {
    setSelectedZone(zone);
    const curLen = matchedPrefixLenRef.current;

    if (zone === easterEggTarget[curLen]) {
      playZoneStepNote(JINGLE_BELLS_TRIGGER_NOTES[curLen]);
      const nextLen = curLen + 1;
      if (nextLen === easterEggTarget.length) {
        matchedPrefixLenRef.current = 0;
        onTriggerEasterEgg?.();
      } else {
        matchedPrefixLenRef.current = nextLen;
      }
      return;
    }

    if (zone === 'A') {
      matchedPrefixLenRef.current = 1;
      playZoneStepNote(JINGLE_BELLS_TRIGGER_NOTES[0]);
    } else {
      matchedPrefixLenRef.current = 0;
      playZoneStepNote(zone === 'B' ? 79 : 72);
    }
  };
  const [localGear, setLocalGear] = useState<CameraGearId>('iphone_18_pm');
  const activeGearId = selectedGear ?? localGear;
  const handleGearChange = (gearId: CameraGearId) => {
    setLocalGear(gearId);
    onSelectGear?.(gearId);
  };
  const activeGearProfile = getCameraGearProfile(activeGearId);
  const greenThreshold = activeGearProfile.greenMaxSeats;
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    CLOSEST_STATION_SCHEDULE.matchId
  );
  const [selectedZone, setSelectedZone] = useState<AceZoneId>('B');
  const [selectedSeat, setSelectedSeat] = useState<number>(12);
  const [activeSetKey, setActiveSetKey] = useState<'set1_4' | 'set2_5' | 'set3'>(
    'set1_4'
  );
  const [scorePhase, setScorePhase] = useState<'initial' | 'after10'>('initial');
  const [targetOshiId, setTargetOshiId] = useState<string>(() =>
    favoriteIds.length > 0 ? favoriteIds[0] : 'yuri'
  );
  const [isStrategyModalOpen, setIsStrategyModalOpen] =
    useState<boolean>(false);
  const [strategyModalMode, setStrategyModalMode] =
    useState<StrategyCardMode>('seat_radar');

  React.useEffect(() => {
    if (!externalSelection) return;
    setSelectedMatchId(externalSelection.matchId);
    setSelectedZone(externalSelection.zone);
    setSelectedSeat(externalSelection.seat);
    if (externalSelection.girlId) {
      setTargetOshiId(externalSelection.girlId);
    }
  }, [externalSelection]);

  React.useEffect(() => {
    onSeatChange?.({
      matchId: selectedMatchId,
      zone: selectedZone,
      seat: selectedSeat,
    });
  }, [selectedMatchId, selectedZone, selectedSeat, onSeatChange]);

  const memberMap = useMemo(() => {
    const map = new Map<string, AceVivaMember>();
    for (const m of MEMBERS) {
      map.set(m.id, m);
    }
    return map;
  }, []);

  const currentMatchSchedule = useMemo(
    () =>
      ACTIVE_STATION_ROTATION_SCHEDULES.find(
        (s) => s.matchId === selectedMatchId
      ) ?? CLOSEST_STATION_SCHEDULE,
    [selectedMatchId]
  );

  // All rotating cheerleaders for the selected match day
  const rotatingMemberIds = useMemo(() => {
    const s1 = currentMatchSchedule.sets[0].initial;
    return [...s1.A, ...s1.B, ...s1.C];
  }, [currentMatchSchedule]);

  // Sync radar targetOshiId whenever favoriteIds is updated (added or removed)
  const prevFavoriteIdsRef = React.useRef<string[]>(favoriteIds);
  React.useEffect(() => {
    const prev = prevFavoriteIdsRef.current;
    prevFavoriteIdsRef.current = favoriteIds;
    if (prev === favoriteIds) return;

    const addedIds = favoriteIds.filter((id) => !prev.includes(id));
    const currentOnDutyFav = favoriteIds.find((id) =>
      rotatingMemberIds.includes(id)
    );

    const addedOnDuty = addedIds.find((id) => rotatingMemberIds.includes(id));
    if (addedOnDuty) {
      setTargetOshiId(addedOnDuty);
      return;
    }

    if (
      prev.includes(targetOshiId) &&
      !favoriteIds.includes(targetOshiId)
    ) {
      setTargetOshiId(
        currentOnDutyFav ?? favoriteIds[0] ?? rotatingMemberIds[0] ?? 'yuri'
      );
    }
  }, [favoriteIds, rotatingMemberIds, targetOshiId]);

  // Sort rotating members so user's favorites come first
  const sortedRotatingMembers = useMemo(() => {
    const list = rotatingMemberIds
      .map((id) => memberMap.get(id))
      .filter((m): m is AceVivaMember => Boolean(m));
    return [...list].sort((a, b) => {
      const aFav = favoriteIds.includes(a.id) ? 0 : 1;
      const bFav = favoriteIds.includes(b.id) ? 0 : 1;
      return aFav - bFav;
    });
  }, [rotatingMemberIds, memberMap, favoriteIds]);

  // Active Target Oshi
  const activeOshiId = useMemo(() => {
    if (rotatingMemberIds.includes(targetOshiId)) return targetOshiId;
    const favOnDuty = favoriteIds.find((id) => rotatingMemberIds.includes(id));
    return favOnDuty ?? rotatingMemberIds[0];
  }, [targetOshiId, rotatingMemberIds, favoriteIds]);

  const activeOshi = memberMap.get(activeOshiId) ?? sortedRotatingMembers[0];

  const multiFavTopSeats = useMemo(
    () =>
      getMultiFavoriteTopSeats(
        currentMatchSchedule,
        favoriteIds,
        3,
        greenThreshold
      ),
    [currentMatchSchedule, favoriteIds, greenThreshold]
  );

  const currentSetArrangement = useMemo(
    () =>
      currentMatchSchedule.sets.find((s) => s.setKey === activeSetKey) ??
      currentMatchSchedule.sets[0],
    [currentMatchSchedule, activeSetKey]
  );

  const seatMapping = useMemo(
    () => getSeatPositionMapping(selectedSeat),
    [selectedSeat]
  );

  const currentZoneGirlIds =
    scorePhase === 'initial'
      ? currentSetArrangement.initial[selectedZone]
      : currentSetArrangement.after10Points[selectedZone];

  const activeSlotIndex = getZoneSlotIndexForSeat(
    selectedSeat,
    currentZoneGirlIds.length
  );

  const directFrontMember = memberMap.get(
    currentZoneGirlIds[activeSlotIndex]
  );

  const oshiDistanceSummary = useMemo(
    () =>
      getFullMatchGirlDistanceSummary(
        currentMatchSchedule,
        selectedZone,
        selectedSeat,
        activeOshi.id,
        greenThreshold
      ),
    [
      currentMatchSchedule,
      selectedZone,
      selectedSeat,
      activeOshi.id,
      greenThreshold,
    ]
  );

  const currentSetOshiDistance = useMemo(
    () =>
      oshiDistanceSummary.find((d) => d.setKey === activeSetKey) ??
      oshiDistanceSummary[0],
    [oshiDistanceSummary, activeSetKey]
  );

  const activePhaseOshiDistance: PhaseDistanceDetail | undefined =
    currentSetOshiDistance
      ? scorePhase === 'initial'
        ? currentSetOshiDistance.initial
        : currentSetOshiDistance.after10
      : undefined;

  const otherPhaseOshiDistance: PhaseDistanceDetail | undefined =
    currentSetOshiDistance
      ? scorePhase === 'initial'
        ? currentSetOshiDistance.after10
        : currentSetOshiDistance.initial
      : undefined;

  const allMatchZoneVisitors = useMemo(() => {
    const directSeatIds = new Set<string>();
    const adjacentZoneIds = new Set<string>();

    // Determine which adjacent zone border slots connect to selectedZone
    const adjacentSpecs: {
      zone: AceZoneId;
      edge: 'small' | 'large';
      label: string;
    }[] =
      selectedZone === 'A'
        ? [{ zone: 'B', edge: 'small', label: '◀ 左鄰 B 區 8–1 號（緊鄰 A24）' }]
        : selectedZone === 'C'
          ? [{ zone: 'B', edge: 'large', label: '右鄰 B 區 24–17 號（緊鄰 C1） ▶' }]
          : selectedSeat >= 17
            ? [
                { zone: 'C', edge: 'small', label: '◀ 左鄰 C 區 8–1 號（緊鄰 B24）' },
                { zone: 'A', edge: 'large', label: '右鄰 A 區 24–17 號（緊鄰 B1） ▶' },
              ]
            : [
                { zone: 'A', edge: 'large', label: '右鄰 A 區 24–17 號（緊鄰 B1） ▶' },
                { zone: 'C', edge: 'small', label: '◀ 左鄰 C 區 8–1 號（緊鄰 B24）' },
              ];

    // Primary closest adjacent border spec based on user's seat
    const primaryAdjacentSpecs =
      selectedZone === 'B'
        ? selectedSeat >= 15
          ? [adjacentSpecs[0]]
          : selectedSeat <= 9
            ? [adjacentSpecs[0]]
            : adjacentSpecs
        : adjacentSpecs;

    for (const s of currentMatchSchedule.sets) {
      const initTrio = s.initial[selectedZone];
      const after10Trio = s.after10Points[selectedZone];
      directSeatIds.add(
        initTrio[getZoneSlotIndexForSeat(selectedSeat, initTrio.length)]
      );
      directSeatIds.add(
        after10Trio[getZoneSlotIndexForSeat(selectedSeat, after10Trio.length)]
      );

      for (const adj of primaryAdjacentSpecs) {
        const adjInit = s.initial[adj.zone];
        const adjAfter10 = s.after10Points[adj.zone];
        adjacentZoneIds.add(
          adjInit[adj.edge === 'small' ? 0 : adjInit.length - 1]
        );
        adjacentZoneIds.add(
          adjAfter10[adj.edge === 'small' ? 0 : adjAfter10.length - 1]
        );
      }
    }

    return {
      directSeatMembers: Array.from(directSeatIds)
        .map((id) => memberMap.get(id))
        .filter((m): m is AceVivaMember => Boolean(m)),
      adjacentZoneMembers: Array.from(adjacentZoneIds)
        .map((id) => memberMap.get(id))
        .filter((m): m is AceVivaMember => Boolean(m)),
      adjacentZoneLabel: primaryAdjacentSpecs.map((a) => a.label).join(' ＆ '),
    };
  }, [
    currentMatchSchedule,
    selectedZone,
    selectedSeat,
    memberMap,
  ]);

  // Build Audience Left-to-Right Front Horizon: Top 5 Closest Cheerleaders across Contiguous C | B | A Zones (with 1.2-seat stair gap)
  const front5HorizonStations = useMemo(() => {
    const phaseMap =
      scorePhase === 'initial'
        ? currentSetArrangement.initial
        : currentSetArrangement.after10Points;

    const userCoord = toPhysicalSeatCoord(selectedZone, selectedSeat);
    const phaseBonds = getPhaseAdjacentBonds(phaseMap, memberMap);

    const allCandidates = (['C', 'B', 'A'] as AceZoneId[]).flatMap((zone) => {
      const arr = phaseMap[zone];
      return arr
        .map((girlId, slotIndex) => {
          const member = memberMap.get(girlId);
          if (!member) return null;

          const dist = computePhaseDistance(
            selectedZone,
            selectedSeat,
            zone,
            slotIndex,
            arr.length,
            greenThreshold
          );
          const physicalCoord = toPhysicalSeatCoord(zone, dist.girlCoreSeat);
          const rawDistance = Math.abs(userCoord - physicalCoord);
          const isAdjacentZone = zone !== selectedZone;
          const isDirectFront = dist.isDirectFront;
          const isWithin12Seats = rawDistance <= greenThreshold;
          const seatsDiff = dist.seatsToCoreCenter;
          const signedOffset = dist.signedSeatOffset;
          const [rStart, rEnd] = dist.girlSeatRange;

          const relativeBadge = isDirectFront
            ? `★ 正對你 (${selectedZone}${selectedSeat})`
            : signedOffset < 0
              ? `◀ 左前 ${seatsDiff} 席${isWithin12Seats ? '·好拍' : ''}`
              : `右前 ${seatsDiff} 席${isWithin12Seats ? '·好拍' : ''} ▶`;

          const sharedExperienceBonds =
            phaseBonds.byPositionKey.get(`${zone}-${slotIndex}`) ?? [];

          return {
            zone,
            slotIndex,
            coreSeat: dist.girlCoreSeat,
            seatsLabel: `${zone} 區 ${rEnd}–${rStart} 號`,
            shortLabel: isAdjacentZone
              ? `↔ 鄰區 ${zone} 區 ${rEnd}–${rStart} 號`
              : `${zone} 區 ${rEnd}–${rStart} 號`,
            fullLabel: `${zone} 區 ${rEnd}–${rStart} 號`,
            isAdjacentZone,
            boundaryTag: isAdjacentZone ? `↔ 跨區 ${zone} 區` : undefined,
            member,
            physicalCoord,
            rawDistance,
            signedOffset,
            seatsDiff,
            isWithin12Seats,
            isDirectFront,
            isSameZoneAdjacent: !isAdjacentZone && !isDirectFront,
            relativeBadge,
            sharedExperienceBonds,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    });

    // Pick the 5 physically closest cheerleaders across all 3 zones, then order Left (C24) -> Right (A1)
    return [...allCandidates]
      .sort((a, b) => a.rawDistance - b.rawDistance)
      .slice(0, 5)
      .sort((a, b) => b.physicalCoord - a.physicalCoord);
  }, [
    scorePhase,
    currentSetArrangement,
    selectedZone,
    selectedSeat,
    memberMap,
    greenThreshold,
  ]);

  const frontHorizonStations = useMemo(() => {
    return [...front5HorizonStations]
      .sort((a, b) => a.rawDistance - b.rawDistance)
      .slice(0, 3)
      .sort((a, b) => b.physicalCoord - a.physicalCoord);
  }, [front5HorizonStations]);

  const sliderFillPercent = ((selectedSeat - 1) / 23) * 100;

  return (
    <section
      id="seat-finder-section"
      className="relative mx-auto max-w-[1440px] px-3 py-14 sm:px-6 sm:py-24 lg:px-10"
    >
      {/* Section Heading */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#212047]/10 pb-6 lg:flex-row lg:items-end lg:pb-8">
        <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
          <img
            src="./images/icons/radar-emblem.png"
            alt=""
            className="mt-0.5 h-11 w-11 shrink-0 object-contain drop-shadow-[0_6px_12px_rgba(33,32,71,0.14)] sm:h-14 sm:w-14"
          />
          <div className="min-w-0">
            <h2 className="text-2xl font-black tracking-tight text-[#212047] sm:text-4xl lg:text-5xl">
              {t('2F 集氣區 24 席座位與面前女孩雷達', '2F 응원 구역 24석 시야 및 앞자리 레이더')}
            </h2>
            <p className="mt-1.5 font-mono-num text-xs font-bold text-[#3F8E67] sm:text-sm">
              {t('◀ 左 C 區 (24→1) · ▲ 中 B 區 (24→1) · 右 A 區 (24→1) ▶', '◀ 좌 C구역 (24→1) · ▲ 중 B구역 (24→1) · 우 A구역 (24→1) ▶')}
            </p>
          </div>
        </div>

        {/* Dynamic Match Day Switcher + 1-Click Strategy Image Button */}
        <div className="flex flex-wrap items-center gap-2 lg:self-end">
          <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#D5EFE9] p-1.5 ring-1 ring-[#5BAE84]/35 sm:rounded-full">
            {ACTIVE_STATION_ROTATION_SCHEDULES.map((sched, idx) => {
              const isActive = sched.matchId === currentMatchSchedule.matchId;
              return (
                <button
                  key={sched.matchId}
                  type="button"
                  onClick={() => setSelectedMatchId(sched.matchId)}
                  className={`rounded-xl px-3 py-2 text-center text-xs font-extrabold transition-[background-color,color,box-shadow] duration-200 ease-out sm:rounded-full sm:px-4 lg:px-5 lg:py-2.5 lg:text-sm ${
                    isActive
                      ? 'bg-[#212047] text-white shadow-sm'
                      : 'text-[#212047]/75 hover:bg-white/60 hover:text-[#212047]'
                  }`}
                >
                  {idx === 0 ? '★ 最接近班表 · ' : ''}
                  {sched.dateLabel.split(' ')[0]} 對戰 {sched.opponent}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setStrategyModalMode('seat_radar');
              setIsStrategyModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#212047] px-4 py-2.5 text-xs font-extrabold text-[#7ADAD0] shadow-sm ring-1 ring-[#5BAE84] transition-all hover:bg-[#2E2C5E] active:scale-95 lg:px-5 lg:py-3 lg:text-sm"
          >
            <span>生成「{selectedZone}{selectedSeat} 座位雷達圖卡」</span>
            <span>↓</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStrategyModalMode('zone_hopping');
              setIsStrategyModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#5BAE84] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-[#3F8E67] active:scale-95 lg:px-5 lg:py-3 lg:text-sm"
          >
            <span>生成「{activeOshi.name} 最佳換位＆跨區卡」</span>
            <span>↓</span>
          </button>
        </div>
      </div>

      {/* Main Console Container */}
      <div className="mt-6 rounded-[1.5rem] bg-[#D5EFE9] p-1.5 ring-1 ring-[#5BAE84]/35 sm:mt-10 sm:rounded-[2rem] sm:p-2">
        <div className="rounded-[calc(1.5rem-0.375rem)] bg-white p-3.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)] sm:rounded-[calc(2rem-0.375rem)] sm:p-7 lg:p-10">
          {/* Oshi Radar Target Selector */}
          <div className="mb-5 rounded-2xl bg-[#F4FAF8] p-3 ring-1 ring-[#5BAE84]/30 sm:mb-7 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#212047] px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[#7ADAD0] lg:px-3 lg:py-1 lg:text-xs">
                  雷達定位主推
                </span>
                <span className="text-xs font-extrabold text-[#212047] lg:text-base">
                  點選要在雷達上計算相對席次的主推：
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setStrategyModalMode('seat_radar');
                    setIsStrategyModalOpen(true);
                  }}
                  className="rounded-full bg-[#212047] px-3 py-1 font-mono-num text-[11px] font-black text-[#5ECBC0] shadow-2xs ring-1 ring-[#5BAE84] transition-colors hover:bg-[#2E2C5E] lg:text-xs"
                >
                  生出 {selectedZone}{selectedSeat} 座位雷達圖卡 ↓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStrategyModalMode('zone_hopping');
                    setIsStrategyModalOpen(true);
                  }}
                  className="rounded-full bg-[#5BAE84] px-3 py-1 font-mono-num text-[11px] font-black text-white shadow-2xs transition-colors hover:bg-[#3F8E67] lg:text-xs"
                >
                  生出 {activeOshi.name} 最佳換位＆跨區卡 ↓
                </button>
              </div>
            </div>

            <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 lg:mt-3 lg:gap-2.5">
              {sortedRotatingMembers.map((m) => {
                const isTarget = m.id === activeOshi.id;
                const isFav = favoriteIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTargetOshiId(m.id)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-xs font-bold transition-all active:scale-95 lg:py-1.5 lg:pr-4 lg:pl-1.5 lg:text-sm ${
                      isTarget
                        ? 'bg-[#212047] text-white shadow-xs ring-2 ring-[#5BAE84]'
                        : isFav
                          ? 'bg-[#E6F5F1] text-[#212047] ring-1 ring-[#5BAE84]/50 hover:bg-[#D5EFE9]'
                          : 'bg-white text-[#212047]/75 ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                    }`}
                  >
                    <MemberPortrait
                      member={m}
                      variant="avatar"
                      className="h-6 w-6 shrink-0 rounded-full lg:h-8 lg:w-8"
                    />
                    {isFav && (
                      <span className="text-[10px] text-[#4FA87D] lg:text-xs">
                        ★
                      </span>
                    )}
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 01: Select Zone (A / B / C) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-mono-num text-[11px] font-extrabold tracking-[0.12em] text-[#212047] sm:text-xs lg:text-base">
                步驟一 · 選擇「2F 集氣區」區域（A / B / C 區）
              </span>
              <span className="text-[11px] font-medium text-[#212047]/65 lg:text-sm">
                看台連續相接：A24 ↔ B1 · B24 ↔ C1
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:gap-3.5 lg:mt-4 lg:gap-5">
              {ZONES.map((z) => {
                const isSelected = selectedZone === z.id;
                const trioIds =
                  scorePhase === 'initial'
                    ? currentSetArrangement.initial[z.id]
                    : currentSetArrangement.after10Points[z.id];
                const trioMembers = trioIds
                  .map((id) => memberMap.get(id))
                  .filter((m): m is AceVivaMember => Boolean(m));
                const isOshiInThisZone = trioIds.includes(activeOshi.id);

                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => handleZoneButtonClick(z.id)}
                    className={`group relative flex min-w-0 flex-col justify-between rounded-2xl p-2.5 text-left transition-all duration-300 active:scale-[0.98] sm:p-4 lg:p-5 ${
                      isSelected
                        ? 'bg-[#212047] text-white shadow-[0_14px_30px_-10px_rgba(33,32,71,0.4)] ring-2 ring-[#5BAE84]'
                        : 'bg-[#F4FAF8] text-[#212047] ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono-num text-[9px] font-bold tracking-wider sm:text-[10px] lg:px-2.5 lg:text-xs ${
                          isSelected
                            ? 'bg-[#5BAE84] text-white'
                            : 'bg-[#212047]/10 text-[#212047]/70'
                        }`}
                      >
                        {z.badge}
                      </span>
                      {isOshiInThisZone && (
                        <span className="truncate rounded-full bg-[#5BAE84] px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold text-white sm:px-2 lg:text-xs">
                          ★ {activeOshi.name}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 sm:mt-3">
                      <div className="text-xs font-black sm:hidden">
                        {z.shortTitle}
                      </div>
                      <div className="hidden text-lg font-black sm:block lg:text-2xl">
                        {z.title}
                      </div>
                      <div
                        className={`mt-0.5 hidden text-xs sm:block lg:text-sm ${
                          isSelected ? 'text-white/75' : 'text-[#212047]/65'
                        }`}
                      >
                        {z.subtitle}
                      </div>
                    </div>

                    <div
                      className={`mt-2 flex flex-col gap-1 border-t pt-2 sm:mt-3 sm:flex-row sm:items-center sm:justify-between sm:pt-2.5 ${
                        isSelected ? 'border-white/15' : 'border-[#212047]/10'
                      }`}
                    >
                      <div className="flex -space-x-1.5 overflow-hidden">
                        {trioMembers.map((m) => (
                          <MemberPortrait
                            key={m.id}
                            member={m}
                            variant="avatar"
                            className="h-5 w-5 rounded-full ring-1 ring-white sm:h-7 sm:w-7 lg:h-9 lg:w-9"
                          />
                        ))}
                      </div>
                      <div
                        className={`truncate text-[10px] font-bold sm:text-xs lg:text-sm ${
                          isSelected ? 'text-[#7ADAD0]' : 'text-[#3F8E67]'
                        }`}
                      >
                        {trioMembers.map((m) => m.name).join('·')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 02: True Single-Line Interactive 1–23 Seat Bar (真正一直線直覺選位尺規) */}
          <div className="mt-6 border-t border-[#212047]/10 pt-5 sm:mt-8 sm:pt-7">
            {/* Single-Row Top Header: Selected Seat Pill on Left + -1/+1 Stepper on Right */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-[11px] font-extrabold tracking-[0.1em] text-[#212047] sm:text-xs lg:text-base">
                  步驟二 · 直線選擇座位（1–24 號）
                </span>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#212047] px-3 py-1 text-white shadow-xs">
                  <span className="font-mono-num text-xs font-extrabold text-[#5ECBC0] sm:text-sm lg:text-base">
                    {selectedZone} 區 {selectedSeat} 號
                  </span>
                  <span className="text-white/30">｜</span>
                  <span className="text-[11px] font-bold text-white sm:text-xs lg:text-sm">
                    正對{seatMapping.slotName.slice(0, 2)}{' '}
                    {directFrontMember?.name}
                  </span>
                </div>
              </div>

              {/* Compact Horizontal Stepper */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedSeat((prev) => Math.max(1, prev - 1))}
                  disabled={selectedSeat <= 1}
                  className="rounded-full bg-[#F4FAF8] px-3 py-1 font-mono-num text-xs font-extrabold text-[#212047] ring-1 ring-[#212047]/15 transition-colors hover:bg-[#D5EFE9] active:scale-95 disabled:opacity-35 lg:px-4 lg:py-1.5 lg:text-sm"
                >
                  ← -1 號
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSeat((prev) => Math.min(24, prev + 1))}
                  disabled={selectedSeat >= 24}
                  className="rounded-full bg-[#F4FAF8] px-3 py-1 font-mono-num text-xs font-extrabold text-[#212047] ring-1 ring-[#212047]/15 transition-colors hover:bg-[#D5EFE9] active:scale-95 disabled:opacity-35 lg:px-4 lg:py-1.5 lg:text-sm"
                >
                  +1 號 →
                </button>
              </div>
            </div>

            {/* Unified Single-Axis Linear Bar Container */}
            <div className="mt-3 rounded-2xl bg-[#F4FAF8] p-2.5 ring-1 ring-[#5BAE84]/35 sm:p-4 lg:p-5">
              {/* Row A: 3 or 4 Proportional Station Segments Aligned in One Line */}
              <div className="flex w-full gap-1">
                {(currentZoneGirlIds.length === 4
                  ? STATION_SEGMENTS_4
                  : STATION_SEGMENTS
                ).map((seg) => {
                  const isActiveSeg = activeSlotIndex === seg.slotIndex;
                  const segGirlId = currentZoneGirlIds[seg.slotIndex];
                  const segGirl = memberMap.get(segGirlId);
                  const isOshiHere = segGirl?.id === activeOshi.id;

                  return (
                    <button
                      key={seg.slotIndex}
                      type="button"
                      onClick={() => setSelectedSeat(seg.coreSeat)}
                      style={{ width: seg.widthPercent }}
                      className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-all sm:justify-between sm:px-2.5 sm:py-2 ${
                        isActiveSeg
                          ? 'bg-[#212047] text-white shadow-2xs ring-1 ring-[#5BAE84]'
                          : isOshiHere
                            ? 'bg-[#E6F5F1] text-[#212047] ring-1 ring-[#212047]'
                            : 'bg-white text-[#212047]/75 ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                      }`}
                    >
                      <span className="truncate font-mono-num text-[9px] font-bold sm:text-xs lg:text-sm">
                        {seg.shortTitle}
                      </span>
                      {segGirl && (
                        <span className="flex min-w-0 items-center gap-1">
                          <MemberPortrait
                            member={segGirl}
                            variant="avatar"
                            className="h-4 w-4 shrink-0 rounded-full ring-1 ring-white sm:h-6 sm:w-6"
                          />
                          <span className="truncate text-[10px] font-black sm:text-xs lg:text-sm">
                            {isOshiHere ? `★${segGirl.name}` : segGirl.name}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Row B: Continuous Draggable Slider Track (1..23) */}
              <div className="relative mt-3 px-1">
                <div
                  className="pointer-events-none absolute top-1/2 right-1 left-1 h-3 -translate-y-1/2 rounded-full ring-1 ring-[#212047]/15"
                  style={{
                    background: `linear-gradient(to right, #5BAE84 0%, #5ECBC0 ${sliderFillPercent}%, #DCEEE9 ${sliderFillPercent}%, #DCEEE9 100%)`,
                  }}
                />
                {/* Station Divider Ticks */}
                {currentZoneGirlIds.length === 4 ? (
                  <>
                    <div
                      style={{ left: '25%' }}
                      className="pointer-events-none absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#212047]/40"
                    />
                    <div
                      style={{ left: '50%' }}
                      className="pointer-events-none absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#212047]/40"
                    />
                    <div
                      style={{ left: '75%' }}
                      className="pointer-events-none absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#212047]/40"
                    />
                  </>
                ) : (
                  <>
                    <div
                      style={{ left: '33.33%' }}
                      className="pointer-events-none absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#212047]/40"
                    />
                    <div
                      style={{ left: '66.67%' }}
                      className="pointer-events-none absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#212047]/40"
                    />
                  </>
                )}

                <input
                  type="range"
                  min={1}
                  max={24}
                  step={1}
                  value={selectedSeat}
                  onChange={(e) => setSelectedSeat(Number(e.target.value))}
                  aria-label={`拉動選擇 ${selectedZone} 區 1 至 24 號座位`}
                  className="seat-range-slider relative z-10"
                />
              </div>

              {/* Row C: Strictly Single-Line 1–24 Number Ruler (grid-cols-24, NEVER wraps!) */}
              <div className="mt-1.5 grid grid-cols-24 gap-px select-none">
                {ALL_24_SEATS.map((num) => {
                  const isSelected = selectedSeat === num;
                  const isCore = num === 5 || num === 12 || num === 20;
                  const isInActiveSlot =
                    (seatMapping.slotIndex === 0 && num <= 8) ||
                    (seatMapping.slotIndex === 1 && num >= 9 && num <= 16) ||
                    (seatMapping.slotIndex === 2 && num >= 17);

                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setSelectedSeat(num)}
                      className={`flex flex-col items-center justify-center rounded-md py-1 font-mono-num transition-all ${
                        isSelected
                          ? 'z-10 scale-110 bg-[#212047] font-black text-[#5ECBC0] shadow-xs ring-1 ring-[#5BAE84]'
                          : isCore
                            ? 'bg-[#D5EFE9] font-extrabold text-[#212047] hover:bg-[#5BAE84] hover:text-white'
                            : isInActiveSlot
                              ? 'bg-white font-bold text-[#212047] hover:bg-[#E6F5F1]'
                              : 'bg-transparent font-medium text-[#212047]/45 hover:bg-white'
                      }`}
                    >
                      <span className="text-[9px] leading-none tracking-tighter sm:text-[11px] lg:text-xs">
                        {num}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Unified First-Person Audience Seat Radar & Current Zone 3-Girl Stage Section */}
          <div className="mt-5 border-t border-[#212047]/10 pt-4 lg:mt-8 lg:pt-8">
            <div className="rounded-3xl bg-[#212047] p-3 text-white shadow-xl ring-1 ring-[#5ECBC0]/35 sm:p-6 lg:p-8">
              {/* 1. Unified Top Bar: Compact Title + Concise Set & Phase Quick Switchers */}
              <div className="flex flex-col gap-2 border-b border-white/15 pb-2.5 lg:flex-row lg:items-center lg:justify-between lg:pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-start sm:gap-2">
                  <span className="rounded-full bg-[#5BAE84] px-2.5 py-0.5 font-mono-num text-[10px] font-extrabold tracking-wider text-white lg:text-xs">
                    {t('視角雷達', '시야 레이더')}
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-[#7ADAD0] lg:text-sm">
                    {currentMatchSchedule.dateLabel.split(' ')[0]} · {selectedZone}
                    {selectedSeat}
                  </span>
                  <span className="hidden rounded-full bg-white/10 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-white/75 sm:inline-block">
                    {t('◀ 左 C24 · ▲ 往前看 · 右 A1 ▶', '◀ 좌 C24 · ▲ 정면 · 우 A1 ▶')}
                  </span>
                  {multiFavTopSeats.length > 0 && (
                    <div className="flex items-center gap-1">
                      {multiFavTopSeats.map((item) => {
                        const isCurrentTop =
                          selectedZone === item.zone &&
                          selectedSeat === item.seat;
                        return (
                          <button
                            key={`radar-top-${item.rank}-${item.zone}-${item.seat}`}
                            type="button"
                            onClick={() => {
                              setSelectedZone(item.zone);
                              setSelectedSeat(item.seat);
                            }}
                            title={t(
                              `多主推綜合 #${item.rank}：${item.zone} 區 ${item.seat} 號（涵蓋 ${item.uniqueFavsCovered} 位主推）`,
                              `다중 최애 #${item.rank}: ${item.zone}${item.seat} (${item.uniqueFavsCovered}명)`
                            )}
                            className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-black whitespace-nowrap transition-all ${
                              isCurrentTop
                                ? 'bg-[#5ECBC0] text-[#212047] ring-1 ring-white'
                                : 'bg-white/12 text-[#7ADAD0] hover:bg-[#5BAE84] hover:text-white'
                            }`}
                          >
                            {item.rank === 1 ? '🏆' : `#${item.rank}`} {item.zone}
                            {item.seat}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Set & 10-Point Phase Switcher Controls (Single-line concise labels) */}
                <div className="grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
                  {/* Set Quick Buttons (3 cols on mobile) */}
                  <div className="col-span-3 grid grid-cols-3 gap-1 rounded-full bg-[#181736] p-1 ring-1 ring-white/15 sm:flex">
                    {currentMatchSchedule.sets.map((s) => {
                      const isActive = s.setKey === activeSetKey;
                      const shortSetLabel =
                        s.setKey === 'set1_4'
                          ? t('1、4局', '1·4세트')
                          : s.setKey === 'set2_5'
                            ? t('2、5局', '2·5세트')
                            : t('3局', '3세트');
                      return (
                        <button
                          key={s.setKey}
                          type="button"
                          onClick={() => setActiveSetKey(s.setKey)}
                          className={`rounded-full px-1.5 py-1 text-center font-mono-num text-[11px] font-extrabold whitespace-nowrap transition-all sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 lg:text-sm ${
                            isActive
                              ? 'bg-[#5BAE84] text-white shadow-sm ring-1 ring-[#7ADAD0]'
                              : 'text-white/75 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span className="sm:hidden">{shortSetLabel}</span>
                          <span className="hidden sm:inline">{s.setLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 0-10 pts vs >10 pts Quick Switch (2 cols on mobile) */}
                  <div className="col-span-2 grid grid-cols-2 gap-1 rounded-full bg-[#181736] p-1 ring-1 ring-[#5ECBC0]/35 sm:flex">
                    <button
                      type="button"
                      onClick={() => setScorePhase('initial')}
                      className={`rounded-full px-1.5 py-1 text-center font-mono-num text-[10px] font-extrabold whitespace-nowrap transition-all sm:px-3 sm:py-1.5 sm:text-xs lg:px-4 lg:py-2 lg:text-sm ${
                        scorePhase === 'initial'
                          ? 'bg-[#5ECBC0] text-[#212047] shadow-xs'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      <span className="sm:hidden">{t('0–10', '0–10')}</span>
                      <span className="hidden sm:inline">{t('開局（0–10 分）', '초반 (0–10점)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setScorePhase('after10')}
                      className={`rounded-full px-1.5 py-1 text-center font-mono-num text-[10px] font-extrabold whitespace-nowrap transition-all sm:px-3 sm:py-1.5 sm:text-xs lg:px-4 lg:py-2 lg:text-sm ${
                        scorePhase === 'after10'
                          ? 'bg-[#5ECBC0] text-[#212047] shadow-xs'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      <span className="sm:hidden">{t('破10分', '10점+')}</span>
                      <span className="hidden sm:inline">{t('破 10 分換位後', '10점 이후 교체')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Audience First-Person Visual Radar (Left = C23..C1, Center = B23..B1, Right = A23..A1; Bottom = You looking UP ▲) */}
              {activePhaseOshiDistance && otherPhaseOshiDistance && (() => {
                const isNear = activePhaseOshiDistance.isWithin12Seats;
                const offset = activePhaseOshiDistance.signedSeatOffset;
                const seatsDiff = activePhaseOshiDistance.seatsToCoreCenter;
                const slotShort =
                  activePhaseOshiDistance.girlSlotLabel.slice(0, 2);

                // Physical seat coordinate (1..74.4 with 1.2-seat stair gap between A/B and B/C)
                const userGlobal = toPhysicalSeatCoord(selectedZone, selectedSeat);
                const oshiGlobal = toPhysicalSeatCoord(
                  activePhaseOshiDistance.girlZone,
                  activePhaseOshiDistance.girlCoreSeat
                );

                // Audience first-person X mapping:
                // Facing the court, Leftmost (7%) is C24 (74.4), Rightmost (93%) is A1 (1.0)
                const toAudienceX = (gSeat: number) =>
                  Math.max(
                    10,
                    Math.min(
                      90,
                      7 +
                        ((MAX_PHYSICAL_SEAT_COORD - gSeat) /
                          (MAX_PHYSICAL_SEAT_COORD - 1)) *
                          86
                    )
                  );

                const userX = toAudienceX(userGlobal);
                const oshiX = toAudienceX(oshiGlobal);
                // Green (golden) & Yellow (oblique safe) FOV cones for the selected camera gear
                const greenLeftX = toAudienceX(
                  Math.min(
                    MAX_PHYSICAL_SEAT_COORD,
                    userGlobal + activeGearProfile.greenMaxSeats
                  )
                );
                const greenRightX = toAudienceX(
                  Math.max(1, userGlobal - activeGearProfile.greenMaxSeats)
                );
                const yellowLeftX = toAudienceX(
                  Math.min(
                    MAX_PHYSICAL_SEAT_COORD,
                    userGlobal + activeGearProfile.yellowMaxSeats
                  )
                );
                const yellowRightX = toAudienceX(
                  Math.max(1, userGlobal - activeGearProfile.yellowMaxSeats)
                );
                const activeGearEval = evaluateGearTrafficLight(
                  seatsDiff,
                  activeGearId
                );

                // Concise relative seat count badge in Audience First-Person perspective
                // offset < 0 means oshi is toward C/larger seat numbers = Audience's LEFT hand (左前方)
                // offset > 0 means oshi is toward A/smaller seat numbers = Audience's RIGHT hand (右前方)
                const relativeBadge =
                  offset === 0
                    ? '▲ 正前方 0 席'
                    : offset < 0
                      ? `◀ 左前 ${Math.abs(offset)} 席（往左手邊）`
                      : `右前 ${offset} 席（往右手邊） ▶`;

                const shortRelativeBadge =
                  offset === 0
                    ? '▲ 正前方 0 席'
                    : offset < 0
                      ? `◀ 左前 ${Math.abs(offset)} 席`
                      : `右前 ${offset} 席 ▶`;

                // Plot Front 3 Nearest Girls + ALL Favorites in current phase
                const activePhaseRecord =
                  scorePhase === 'initial'
                    ? currentSetArrangement.initial
                    : currentSetArrangement.after10Points;
                const front3IdSet = new Set(
                  frontHorizonStations.map((c) => c.member.id)
                );
                const radarIds = Array.from(
                  new Set([
                    ...frontHorizonStations.map((c) => c.member.id),
                    activeOshi.id,
                    ...favoriteIds,
                  ])
                );
                const rawRadarPins = radarIds
                  .map((id) => {
                    const m = memberMap.get(id);
                    const dist = findGirlPhaseDistance(
                      activePhaseRecord,
                      selectedZone,
                      selectedSeat,
                      id,
                      greenThreshold
                    );
                    if (!m || !dist) return null;
                    const gSeat = toPhysicalSeatCoord(
                      dist.girlZone,
                      dist.girlCoreSeat
                    );
                    const pinX = toAudienceX(gSeat);
                    return {
                      member: m,
                      dist,
                      pinX,
                      isActiveTarget: m.id === activeOshi.id,
                      isFavorite: favoriteIds.includes(m.id),
                      isFront3: front3IdSet.has(m.id),
                    };
                  })
                  .filter((p): p is NonNullable<typeof p> => Boolean(p))
                  .sort((a, b) => a.pinX - b.pinX);

                // Collision-free vertical tier assignment (0, 1, 2) checking last X in each tier
                const lastXByTier: [number, number, number] = [-100, -100, -100];
                const radarPins = rawRadarPins.map((pin) => {
                  const clampedX = Math.max(11, Math.min(89, pin.pinX));
                  let chosenTier: 0 | 1 | 2 = 0;
                  for (const tier of [0, 1, 2] as const) {
                    if (clampedX - lastXByTier[tier] >= 15) {
                      chosenTier = tier;
                      break;
                    }
                    if (tier === 2) {
                      // Fallback: pick tier with farthest previous pin
                      chosenTier =
                        lastXByTier[0] <= lastXByTier[1]
                          ? lastXByTier[0] <= lastXByTier[2]
                            ? 0
                            : 2
                          : lastXByTier[1] <= lastXByTier[2]
                            ? 1
                            : 2;
                    }
                  }
                  lastXByTier[chosenTier] = clampedX;
                  return { ...pin, pinX: clampedX, rowTier: chosenTier };
                });

                const nearFavCount = radarPins.filter(
                  (p) => p.dist.isWithin12Seats
                ).length;

                return (
                  <div className="mt-2.5 rounded-2xl border border-[#5ECBC0]/40 bg-[#181736] p-2.5 shadow-inner sm:mt-4 sm:p-5">
                    {/* Top Status Strip: Single compact line with Favorite Avatar Switcher */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono-num text-[11px] font-black text-white sm:text-sm lg:text-base">
                        {t('你', '내')}{' '}
                        ({selectedZone}
                        {selectedSeat}) → ★{getMemberName(activeOshi)} (
                        {activePhaseOshiDistance.girlZone}
                        {activePhaseOshiDistance.girlSeatRange[0]}–
                        {activePhaseOshiDistance.girlSeatRange[1]})
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono-num text-[10px] font-black sm:px-3 sm:text-xs lg:text-sm ${
                          isNear
                            ? 'bg-[#5BAE84] text-white'
                            : 'bg-amber-400 text-[#212047]'
                        }`}
                      >
                        {shortRelativeBadge}
                      </span>
                    </div>

                    {/* All Favorites Avatar Switcher Strip (1 compact row with avatars instead of multi-line text) */}
                    {radarPins.length > 1 && (
                      <div className="no-scrollbar mt-2 flex items-center gap-2 overflow-x-auto rounded-xl bg-white/[0.06] px-2.5 py-1.5 ring-1 ring-white/10">
                        <span className="shrink-0 font-mono-num text-[10px] font-bold text-[#7ADAD0] lg:text-xs">
                          {t(
                            `主推(${nearFavCount}/${radarPins.length})`,
                            `최애(${nearFavCount}/${radarPins.length})`
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          {[...radarPins]
                            .sort(
                              (a, b) =>
                                a.dist.seatsToCoreCenter - b.dist.seatsToCoreCenter
                            )
                            .map((p) => {
                              const pNear = p.dist.isWithin12Seats;
                              const diff = p.dist.seatsToCoreCenter;
                              return (
                                <button
                                  key={`fav-strip-${p.member.id}`}
                                  type="button"
                                  onClick={() => setTargetOshiId(p.member.id)}
                                  title={`${getMemberName(p.member)} · ${p.dist.girlZone}${p.dist.girlCoreSeat} (${diff}席)`}
                                  className={`group flex shrink-0 items-center gap-1.5 rounded-full py-0.5 pr-2 pl-0.5 font-mono-num text-[10px] font-extrabold transition-all ${
                                    p.isActiveTarget
                                      ? 'bg-[#5BAE84] text-white ring-1 ring-white'
                                      : pNear
                                        ? 'bg-[#5ECBC0]/20 text-[#7ADAD0] ring-1 ring-[#5ECBC0]/60 hover:bg-[#5BAE84] hover:text-white'
                                        : 'bg-white/10 text-white/75 hover:bg-white/20'
                                  }`}
                                >
                                  <MemberPortrait
                                    member={p.member}
                                    variant="avatar"
                                    className="h-6 w-6 rounded-full ring-1 ring-white/40 sm:h-7 sm:w-7"
                                  />
                                  <span>
                                    {p.dist.girlZone}
                                    {p.dist.girlCoreSeat}
                                  </span>
                                  <span
                                    className={
                                      pNear ? 'text-[#A7F3D0]' : 'text-amber-300'
                                    }
                                  >
                                    {diff === 0 ? '0' : `${diff}${t('席', '석')}`}
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* Audience Left-to-Right Zone Header: Left = C 區 (23→1) | Center = B 區 (23→1) | Right = A 區 (23→1) */}
                    <div className="mt-3 grid grid-cols-3 gap-1.5 text-center font-mono-num text-[10px] font-bold sm:text-xs">
                      {(
                        [
                          {
                            id: 'C' as AceZoneId,
                            label: '◀ 左手邊：2F C 區 (24→1號)',
                            mobileLabel: '◀ C區 24→1',
                          },
                          {
                            id: 'B' as AceZoneId,
                            label: '正中央：2F B 區 (24→1號)',
                            mobileLabel: 'B區 24→1',
                          },
                          {
                            id: 'A' as AceZoneId,
                            label: '右手邊：2F A 區 (24→1號) ▶',
                            mobileLabel: 'A區 24→1 ▶',
                          },
                        ] as const
                      ).map((zItem) => (
                        <button
                          key={zItem.id}
                          type="button"
                          onClick={() => handleZoneButtonClick(zItem.id)}
                          className={`rounded-lg px-1 py-1.5 whitespace-nowrap transition-all ${
                            selectedZone === zItem.id
                              ? 'bg-[#5BAE84]/35 text-[#7ADAD0] ring-1 ring-[#5ECBC0]'
                              : 'bg-white/[0.06] text-white/60 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span className="sm:hidden">{zItem.mobileLabel}</span>
                          <span className="hidden sm:inline">{zItem.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Visual Radar Canvas (Top = 1F Court & Cheerleader Stage ▼, Bottom = Your Seat looking UP ▲) */}
                    <div className="relative mt-2 h-48 w-full overflow-hidden rounded-xl bg-[#212047]/95 ring-1 ring-white/15 sm:h-54">
                      {/* TOP STRIP: 1F Court in front of the Audience (Single line to avoid covering avatars) */}
                      <div className="absolute inset-x-2 top-1.5 z-10 flex items-center justify-center rounded-md bg-[#5BAE84]/25 px-2 py-0.5 text-center font-mono-num text-[10px] font-bold text-[#7ADAD0] ring-1 ring-[#5BAE84]/40 lg:text-xs">
                        <span className="truncate sm:hidden">
                          {t('▲ 1F 球場（觀眾往上視角）▲', '▲ 1F 코트 (위쪽 시야) ▲')}
                        </span>
                        <span className="hidden truncate sm:inline">
                          {t('▲ 前方 1F 球員席 ＆ 中央比賽球場（觀眾視線往上看 ▲）▲', '▲ 앞쪽 1F 선수석 & 중앙 경기 코트 (관중 시야 위쪽 ▲) ▲')}
                        </span>
                      </div>

                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      >
                        <defs>
                          <linearGradient
                            id="gearYellowFov"
                            x1="0"
                            y1="1"
                            x2="0"
                            y2="0"
                          >
                            <stop
                              offset="0%"
                              stopColor="#FBBF24"
                              stopOpacity="0.22"
                            />
                            <stop
                              offset="100%"
                              stopColor="#FBBF24"
                              stopOpacity="0.06"
                            />
                          </linearGradient>
                          <linearGradient
                            id="gearGreenFov"
                            x1="0"
                            y1="1"
                            x2="0"
                            y2="0"
                          >
                            <stop
                              offset="0%"
                              stopColor="#34D399"
                              stopOpacity="0.38"
                            />
                            <stop
                              offset="100%"
                              stopColor="#34D399"
                              stopOpacity="0.1"
                            />
                          </linearGradient>
                        </defs>

                        {/* Zone Dividers (C | B at 33.33%, B | A at 66.67%) */}
                        <line
                          x1="33.33"
                          y1="16"
                          x2="33.33"
                          y2="92"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="0.6"
                          strokeDasharray="2 2"
                        />
                        <line
                          x1="66.67"
                          y1="16"
                          x2="66.67"
                          y2="92"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="0.6"
                          strokeDasharray="2 2"
                        />

                        {/* Red Outer Stage Danger Baseline (beyond yellow threshold) */}
                        <line
                          x1="4"
                          y1="28"
                          x2="96"
                          y2="28"
                          stroke="rgba(244,63,94,0.45)"
                          strokeWidth="2.4"
                        />
                        {/* Yellow Oblique-Safe Stage Band */}
                        <line
                          x1={yellowLeftX}
                          y1="28"
                          x2={yellowRightX}
                          y2="28"
                          stroke="rgba(251,191,36,0.85)"
                          strokeWidth="3"
                        />
                        {/* Green Golden Stage Band */}
                        <line
                          x1={greenLeftX}
                          y1="28"
                          x2={greenRightX}
                          y2="28"
                          stroke="rgba(52,211,153,0.95)"
                          strokeWidth="3.6"
                        />
                        <line
                          x1="4"
                          y1="82"
                          x2="96"
                          y2="82"
                          stroke="rgba(255,255,255,0.22)"
                          strokeWidth="0.8"
                        />

                        {/* Yellow Oblique-Safe Cone */}
                        <polygon
                          points={`${userX},82 ${yellowLeftX},28 ${yellowRightX},28`}
                          fill="url(#gearYellowFov)"
                        />
                        {/* Green Golden Camera Cone */}
                        <polygon
                          points={`${userX},82 ${greenLeftX},28 ${greenRightX},28`}
                          fill="url(#gearGreenFov)"
                        />

                        {/* Sightlines from User (y=82) UP to ALL Favorites */}
                        {radarPins.map((pin) => {
                          const pinEval = evaluateGearTrafficLight(
                            pin.dist.seatsToCoreCenter,
                            activeGearId
                          );
                          const targetY =
                            pin.rowTier === 0
                              ? '24'
                              : pin.rowTier === 1
                                ? '39'
                                : '53';
                          const strokeColor =
                            pinEval.status === 'green'
                              ? pin.isActiveTarget
                                ? '#34D399'
                                : 'rgba(52,211,153,0.75)'
                              : pinEval.status === 'yellow'
                                ? pin.isActiveTarget
                                  ? '#FBBF24'
                                  : 'rgba(251,191,36,0.65)'
                                : pin.isActiveTarget
                                  ? '#FB7185'
                                  : 'rgba(251,113,133,0.55)';
                          return (
                            <line
                              key={`sight-${pin.member.id}`}
                              x1={userX}
                              y1="82"
                              x2={pin.pinX}
                              y2={targetY}
                              stroke={strokeColor}
                              strokeWidth={pin.isActiveTarget ? '1.9' : '1.25'}
                              strokeDasharray={
                                pinEval.status === 'green' && pin.isActiveTarget
                                  ? undefined
                                  : '3 2.5'
                              }
                            />
                          );
                        })}
                      </svg>

                      {/* Side Orientation Watermarks */}
                      <div className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 font-mono-num text-[9px] font-bold text-white/30 sm:text-[10px]">
                        ◀ 左手邊 (C24)
                      </div>
                      <div className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-mono-num text-[9px] font-bold text-white/30 sm:text-[10px]">
                        右手邊 (A1) ▶
                      </div>

                      {/* TOP PINS: All Favorites on Front Stage (Facing down toward Audience ▼) */}
                      {radarPins.map((pin) => {
                        const pNear = pin.dist.isWithin12Seats;
                        const diff = pin.dist.seatsToCoreCenter;
                        const topClass =
                          pin.rowTier === 0
                            ? 'top-[13%]'
                            : pin.rowTier === 1
                              ? 'top-[30%]'
                              : 'top-[47%]';
                        return (
                          <button
                            key={`radar-pin-${pin.member.id}`}
                            type="button"
                            onClick={() => {
                              if (pin.isActiveTarget) {
                                onOpenMemberDetail(pin.member);
                              } else {
                                setTargetOshiId(pin.member.id);
                              }
                            }}
                            style={{
                              left: `${pin.pinX}%`,
                            }}
                            className={`absolute ${topClass} flex -translate-x-1/2 flex-col items-center transition-all duration-300 ${
                              pin.isActiveTarget ? 'z-30 scale-105' : 'z-20 opacity-95 hover:z-30 hover:scale-105'
                            }`}
                          >
                            <div className="relative">
                              <MemberPortrait
                                member={pin.member}
                                variant="avatar"
                                className={`h-7 w-7 rounded-full ring-2 sm:h-10 sm:w-10 ${
                                  pNear
                                    ? 'ring-[#5ECBC0] shadow-[0_0_12px_rgba(94,203,192,0.6)]'
                                    : 'ring-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.4)]'
                                }`}
                              />
                              <span className="absolute -top-1 -right-2 rounded-full bg-[#212047] px-1 font-mono-num text-[8px] font-black text-[#7ADAD0] ring-1 ring-[#5ECBC0]">
                                {pin.dist.girlZone}
                                {pin.dist.girlCoreSeat}
                              </span>
                            </div>
                            <span
                              className={`mt-0.5 rounded-full px-1.5 py-0.2 font-mono-num text-[8px] font-extrabold whitespace-nowrap sm:text-[10px] ${
                                pin.isActiveTarget
                                  ? pNear
                                    ? 'bg-[#5BAE84] text-white ring-1 ring-white'
                                    : 'bg-amber-400 text-[#212047] ring-1 ring-white'
                                  : pNear
                                    ? 'bg-[#212047]/95 text-[#7ADAD0] ring-1 ring-[#5ECBC0]'
                                    : 'bg-[#212047]/85 text-amber-300 ring-1 ring-amber-400/60'
                              }`}
                            >
                              <span className="sm:hidden">
                                {pin.isFavorite ? '★' : ''}
                                {getMemberName(pin.member)}·{diff === 0 ? '正對' : `${diff}席`}
                              </span>
                              <span className="hidden sm:inline">
                                {pin.isFavorite ? '★ ' : pin.isFront3 ? '▲ ' : ''}
                                {getMemberName(pin.member)} · {diff === 0 ? '正對0席' : `${diff}席`}
                              </span>
                            </span>
                          </button>
                        );
                      })}

                      {/* CENTER BADGE: Relative Seat Count & Selected Gear Traffic-Light Status */}
                      <div className="pointer-events-none absolute top-[66%] left-1/2 z-20 -translate-x-1/2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-num text-[10px] font-black whitespace-nowrap shadow-md ring-1 lg:text-xs ${
                            activeGearEval.status === 'green'
                              ? 'bg-[#181736]/95 text-emerald-300 ring-emerald-400/70'
                              : activeGearEval.status === 'yellow'
                                ? 'bg-[#181736]/95 text-amber-300 ring-amber-400/70'
                                : 'bg-[#181736]/95 text-rose-300 ring-rose-400/70'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              activeGearEval.status === 'green'
                                ? 'bg-emerald-400'
                                : activeGearEval.status === 'yellow'
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500'
                            }`}
                          />
                          <span>{shortRelativeBadge}</span>
                          <span>·</span>
                          <span>
                            {activeGearProfile.shortLabel} {activeGearEval.statusLabel}
                          </span>
                        </span>
                      </div>

                      {/* BOTTOM PIN: Your Seat in the Stands (Facing UP toward Stage & Court ▲) */}
                      <div
                        style={{
                          left: `${Math.max(16, Math.min(84, userX))}%`,
                        }}
                        className="absolute bottom-2 z-20 flex -translate-x-1/2 flex-col items-center transition-all duration-300"
                      >
                        <div className="rounded-full bg-white px-2.5 py-0.5 font-mono-num text-[10px] font-black text-[#212047] whitespace-nowrap shadow-md ring-2 ring-[#5ECBC0] lg:text-xs">
                          ▲ 你：{selectedZone}
                          {selectedSeat}（往前看）
                        </div>
                      </div>
                    </div>

                    {/* Mobile-Only Single-Row Nearest 5 Girls Relative Avatars */}
                    <div className="mt-2.5 rounded-xl bg-white/[0.06] p-2 ring-1 ring-white/10 sm:hidden">
                      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-[#7ADAD0]">
                        <span>▲ 面前最近 5 位相對位置（左 C24 → 右 A1）</span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {front5HorizonStations.map((item) => {
                          const isFav = favoriteIds.includes(item.member.id);
                          const posShort = item.isDirectFront
                            ? '正對'
                            : item.signedOffset < 0
                              ? `◀${item.seatsDiff}`
                              : `${item.seatsDiff}▶`;
                          return (
                            <button
                              key={`m5-${item.member.id}`}
                              type="button"
                              onClick={() => onOpenMemberDetail(item.member)}
                              className="flex flex-col items-center rounded-lg py-1 transition-colors active:bg-white/10"
                            >
                              <div className="relative">
                                <MemberPortrait
                                  member={item.member}
                                  variant="avatar"
                                  className={`h-10 w-10 rounded-full ring-2 ${
                                    item.isDirectFront
                                      ? 'ring-[#5ECBC0]'
                                      : isFav
                                        ? 'ring-amber-400'
                                        : 'ring-white/35'
                                  }`}
                                />
                                {isFav && (
                                  <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-black text-[#212047]">
                                    ★
                                  </span>
                                )}
                              </div>
                              <span className="mt-1 font-mono-num text-[9px] font-black text-white/90">
                                {posShort}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Concise 1-Line Bottom Bar */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      {activeGearEval.status === 'green' ? (
                        <span className="text-xs font-bold text-emerald-300 lg:text-sm">
                          ● 綠燈黃金區 · 相距 {seatsDiff} 席（{activeGearProfile.label} 0–{activeGearProfile.greenMaxSeats} 席）
                        </span>
                      ) : activeGearEval.status === 'yellow' ? (
                        <span className="text-xs font-bold text-amber-300 lg:text-sm">
                          ● 黃燈可拍區 · 相距 {seatsDiff} 席（{activeGearProfile.label} {activeGearProfile.greenMaxSeats + 1}–{activeGearProfile.yellowMaxSeats} 席）
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-rose-300 lg:text-sm">
                          ● 紅燈偏遠區 · 相距 {seatsDiff} 席（逾 {activeGearProfile.yellowMaxSeats} 席）
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setScorePhase((p) =>
                            p === 'initial' ? 'after10' : 'initial'
                          )
                        }
                        className="rounded-full bg-white/10 px-3 py-1 font-mono-num text-[11px] font-bold text-white/85 ring-1 ring-white/15 transition-colors hover:bg-white/20 lg:text-xs"
                      >
                        {scorePhase === 'initial'
                          ? '切換看破 10 分後'
                          : '切換看 0–10 分時'}
                        ：差 {otherPhaseOshiDistance.seatsToCoreCenter} 席 ⇄
                      </button>
                    </div>

                    {/* Compact 2.5D Icon-Based 4-Gear Traffic-Light Switcher */}
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5 sm:gap-2">
                      {CAMERA_GEARS.map((gear) => {
                        const evalRes = evaluateGearTrafficLight(
                          seatsDiff,
                          gear.id
                        );
                        const isCurrent = gear.id === activeGearId;
                        const styleMap = {
                          green: {
                            card: 'bg-emerald-500/15 ring-emerald-400/50 text-emerald-200',
                            dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]',
                            text: 'text-emerald-300',
                          },
                          yellow: {
                            card: 'bg-amber-500/15 ring-amber-400/50 text-amber-200',
                            dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]',
                            text: 'text-amber-300',
                          },
                          red: {
                            card: 'bg-rose-500/15 ring-rose-400/50 text-rose-200',
                            dot: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]',
                            text: 'text-rose-300',
                          },
                        }[evalRes.status];

                        return (
                          <button
                            key={`cmp-${gear.id}`}
                            type="button"
                            onClick={() => handleGearChange(gear.id)}
                            title={`${gear.label}：${evalRes.statusLabel}（綠 0–${gear.greenMaxSeats} 席 / 黃 ${gear.greenMaxSeats + 1}–${gear.yellowMaxSeats} 席）`}
                            className={`flex flex-col items-center rounded-xl p-1.5 text-center ring-1 transition-[background-color,box-shadow] duration-150 sm:p-2 ${styleMap.card} ${
                              isCurrent ? 'ring-2 ring-white/95' : 'opacity-85 hover:opacity-100'
                            }`}
                          >
                            <div className="relative">
                              <img
                                src={gear.iconPath}
                                alt={gear.label}
                                className="h-9 w-9 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)] sm:h-11 sm:w-11"
                              />
                              <span
                                className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-1 ring-[#212047] ${styleMap.dot}`}
                              />
                            </div>
                            <span className="mt-1 text-[10px] font-black text-white sm:text-xs">
                              {gear.shortLabel}
                            </span>
                            <span className={`font-mono-num text-[9px] font-bold sm:text-[10px] ${styleMap.text}`}>
                              0–{gear.greenMaxSeats}/{gear.yellowMaxSeats}席
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* 3. Front-View Nearest 3 Cheerleaders across Contiguous C | B | A Zones (1.2-seat stair gap) */}
              <div className="mt-4 rounded-2xl bg-[#F4FAF8] p-3 text-[#212047] ring-1 ring-[#5ECBC0]/40 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#212047]/10 pb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#212047] px-2.5 py-0.5 font-mono-num text-[10px] font-extrabold text-[#7ADAD0] lg:text-xs">
                      {t('前方最近 3 位女孩視角', '가장 가까운 3명 시야')}
                    </span>
                    <span className="text-xs font-extrabold text-[#3F8E67] lg:text-sm">
                      {currentSetArrangement.setLabel} ·{' '}
                      {scorePhase === 'initial' ? '0–10 分' : '破 10 分後'}
                    </span>
                  </div>
                  <span className="rounded-full bg-[#E6F5F1] px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[#3F8E67] lg:text-xs">
                    {t('區間間隔 1.2 席樓梯 · ◀ 左 C24 ↔ 右 A1 ▶', '구역 간 1.2석 계단 · ◀ C24 ↔ A1 ▶')}
                  </span>
                </div>

                {/* Desktop (lg+): Nearest 3 Cheerleaders Ordered Left-to-Right */}
                <div className="mt-3 hidden gap-3 lg:grid lg:grid-cols-3">
                  {frontHorizonStations.map((st) => {
                    const m = st.member;
                    const isTargetOshi = m.id === activeOshi.id;

                    return (
                      <div
                        key={`lg-${st.zone}-${st.slotIndex}-${m.id}`}
                        className={`group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-3 transition-all duration-300 ${
                          st.isDirectFront
                            ? 'bg-[#212047] text-white shadow-[0_16px_34px_-10px_rgba(33,32,71,0.5)] ring-2 ring-[#5BAE84]'
                            : st.isAdjacentZone
                              ? st.isWithin12Seats
                                ? 'bg-[#E6F5F1]/90 text-[#212047] ring-2 ring-[#5BAE84] border border-dashed border-[#212047]/25'
                                : 'bg-[#E6F5F1]/55 text-[#212047] ring-1 ring-[#5BAE84]/50 border border-dashed border-[#212047]/20'
                              : st.isSameZoneAdjacent
                                ? 'bg-white text-[#212047] ring-2 ring-[#5ECBC0]'
                                : 'bg-white/90 text-[#212047] ring-1 ring-[#212047]/10'
                        }`}
                      >
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-1">
                            <span
                              className={`truncate rounded-full px-2 py-0.5 font-mono-num text-[10px] font-extrabold ${
                                st.isDirectFront
                                  ? 'bg-[#5BAE84] text-white'
                                  : st.isAdjacentZone
                                    ? 'bg-[#212047] text-[#7ADAD0]'
                                    : 'bg-[#E6F5F1] text-[#3F8E67]'
                              }`}
                            >
                              {st.isAdjacentZone
                                ? st.boundaryTag
                                : st.isDirectFront
                                  ? `★ 正對 (${selectedZone}${selectedSeat})`
                                  : st.seatsLabel}
                            </span>
                            <span className="font-mono-num text-[10px] font-bold opacity-75">
                              #{m.number}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenMemberDetail(m)}
                            className="relative block w-full overflow-hidden rounded-xl"
                          >
                            <MemberPortrait
                              member={m}
                              variant="card"
                              className="aspect-[3/4] w-full"
                            />
                            <span
                              className={`absolute top-1.5 left-1.5 rounded-full px-2 py-0.5 font-mono-num text-[10px] font-black shadow-xs ${
                                st.isDirectFront
                                  ? 'bg-[#5BAE84] text-white'
                                  : st.isWithin12Seats
                                    ? 'bg-[#212047]/90 text-[#5ECBC0] ring-1 ring-[#5ECBC0]'
                                    : 'bg-[#212047]/80 text-white/90'
                              }`}
                            >
                              {st.relativeBadge}
                            </span>
                            {isTargetOshi && (
                              <span className="absolute right-1.5 bottom-1.5 rounded-full bg-[#212047]/90 px-2 py-0.5 font-mono-num text-[9px] font-black text-[#5ECBC0] ring-1 ring-[#5ECBC0]">
                                ★ 雷達主推
                              </span>
                            )}
                          </button>
                        </div>

                        <div className="mt-2 text-center">
                          <div className="truncate text-lg font-black">
                            {m.name}
                          </div>
                          <div
                            className={`mt-0.5 truncate text-xs font-semibold ${
                              st.isDirectFront
                                ? 'text-[#7ADAD0]'
                                : st.isAdjacentZone
                                  ? 'text-[#3F8E67]'
                                  : 'text-[#212047]/65'
                            }`}
                          >
                            {st.shortLabel}
                          </div>

                          {st.sharedExperienceBonds.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap justify-center gap-1">
                              {st.sharedExperienceBonds.map((bond) => (
                                <span
                                  key={`hz-bond-${st.zone}-${st.slotIndex}-${bond.partner.id}`}
                                  title={`與鄰近的 ${bond.partner.name} 曾同屬 ${bond.sharedTags.map((t) => t.label).join('、')}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 font-mono-num text-[10px] font-extrabold text-amber-700 ring-1 ring-amber-400/60 dark:text-amber-300"
                                >
                                  <span>
                                    {t('鄰近 ', '인접 ')}
                                    {getMemberName(bond.partner)} ·{' '}
                                    {getExperienceShort(
                                      bond.sharedTags[0].id,
                                      bond.sharedTags[0].shortLabel
                                    )}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="mt-2 flex flex-wrap items-center justify-center gap-1">
                            <a
                              href={m.instagramUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-full bg-[#5BAE84] px-2.5 py-1 font-mono-num text-xs font-black text-white transition-colors hover:bg-[#3F8E67]"
                            >
                              IG ↗
                            </a>
                            <button
                              type="button"
                              onClick={() => onOpenMemberDetail(m)}
                              className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${
                                st.isDirectFront
                                  ? 'bg-white/15 text-white hover:bg-[#5BAE84]'
                                  : 'bg-white text-[#212047] ring-1 ring-[#212047]/10 hover:bg-[#D5EFE9]'
                              }`}
                            >
                              檔案
                            </button>
                            {!st.isDirectFront && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedZone(st.zone);
                                  setSelectedSeat(st.coreSeat);
                                }}
                                className="rounded-full bg-[#212047] px-2.5 py-1 font-mono-num text-xs font-bold text-[#7ADAD0] hover:bg-[#5BAE84] hover:text-white"
                              >
                                {st.isAdjacentZone
                                  ? `跨區 ${st.zone}${st.coreSeat}`
                                  : `坐 ${st.coreSeat} 號`}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mobile & Tablet (< lg): Nearest 3 Cheerleaders Across Contiguous C | B | A Zones */}
                <div className="mt-3 lg:hidden">
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    {frontHorizonStations.map((st) => {
                      const m = st.member;
                      const isTargetOshi = m.id === activeOshi.id;

                      return (
                        <div
                          key={`mob-cur-${st.zone}-${st.slotIndex}-${m.id}`}
                          className={`group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-2 transition-all duration-300 sm:p-2.5 ${
                            st.isDirectFront
                              ? 'bg-[#212047] text-white shadow-[0_14px_28px_-10px_rgba(33,32,71,0.5)] ring-2 ring-[#5BAE84]'
                              : st.isAdjacentZone
                                ? 'bg-[#E6F5F1] text-[#212047] ring-2 ring-[#5BAE84] border border-dashed border-[#212047]/25'
                                : st.isWithin12Seats
                                  ? 'bg-white text-[#212047] ring-2 ring-[#5ECBC0]'
                                  : 'bg-white/85 text-[#212047] ring-1 ring-[#212047]/10'
                          }`}
                        >
                          <div>
                            <div className="mb-1 flex items-center justify-center">
                              <span
                                className={`max-w-full truncate rounded-full px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold whitespace-nowrap ${
                                  st.isDirectFront
                                    ? 'bg-[#5BAE84] text-white'
                                    : st.isWithin12Seats
                                      ? 'bg-[#212047] text-[#5ECBC0]'
                                      : 'bg-[#E6F5F1] text-[#3F8E67]'
                                }`}
                              >
                                {st.isDirectFront
                                  ? t('★ 正對你', '★ 정면')
                                  : st.signedOffset < 0
                                    ? `◀ ${t('左', '좌')}${st.seatsDiff}${t('席', '석')}`
                                    : `${t('右', '우')}${st.seatsDiff}${t('席', '석')} ▶`}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => onOpenMemberDetail(m)}
                              className="relative block w-full overflow-hidden rounded-xl"
                            >
                              <MemberPortrait
                                member={m}
                                variant="avatar"
                                className="aspect-square w-full sm:hidden"
                              />
                              <MemberPortrait
                                member={m}
                                variant="card"
                                className="hidden aspect-[3/4] w-full sm:block"
                              />
                              {isTargetOshi && (
                                <span className="absolute right-1 bottom-1 rounded-full bg-[#212047]/90 px-1.5 py-0.5 font-mono-num text-[8px] font-black text-[#5ECBC0] ring-1 ring-[#5ECBC0]">
                                  ★ {t('主推', '최애')}
                                </span>
                              )}
                              {st.isAdjacentZone && (
                                <span className="absolute top-1 left-1 rounded-full bg-[#212047]/90 px-1.5 py-0.2 font-mono-num text-[8px] font-black text-[#7ADAD0]">
                                  ↔{st.zone}區
                                </span>
                              )}
                            </button>
                          </div>

                          <div className="mt-1.5 text-center">
                            <div className="truncate text-xs font-black sm:text-sm">
                              {getMemberName(m)}
                            </div>
                            <div
                              className={`truncate font-mono-num text-[9px] font-bold ${
                                st.isDirectFront
                                  ? 'text-[#7ADAD0]'
                                  : 'text-[#212047]/65'
                              }`}
                            >
                              {st.isAdjacentZone
                                ? st.seatsLabel.replace(/\s*區\s*/, '區 ')
                                : st.seatsLabel.replace(/^[ABC]\s*區\s*/, '')}
                            </div>

                            <div className="mt-1.5 flex items-center justify-center gap-1">
                              <a
                                href={m.instagramUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0 rounded-full bg-[#5BAE84] px-2 py-0.5 font-mono-num text-[9px] font-black whitespace-nowrap text-white transition-colors hover:bg-[#3F8E67]"
                              >
                                IG↗
                              </a>
                              {!st.isDirectFront && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedZone(st.zone);
                                    setSelectedSeat(st.coreSeat);
                                  }}
                                  className="shrink-0 rounded-full bg-[#E6F5F1] px-2 py-0.5 font-mono-num text-[9px] font-bold whitespace-nowrap text-[#3F8E67] hover:bg-[#5BAE84] hover:text-white"
                                >
                                  {st.isAdjacentZone
                                    ? `${st.zone}${st.coreSeat}`
                                    : t(`坐${st.coreSeat}`, `${st.coreSeat}석`)}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 4. Compact Visual Avatar Strip: All Girls Visiting This Seat + Adjacent Zone Across All 5 Sets */}
              <div className="mt-3.5 flex flex-col gap-2.5 border-t border-white/15 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-num text-[10px] font-bold text-[#7ADAD0] lg:text-xs">
                    ▲ {selectedZone}
                    {selectedSeat} 正對 5 局輪換：
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {allMatchZoneVisitors.directSeatMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onOpenMemberDetail(m)}
                        className="flex items-center gap-1 rounded-full bg-white/10 py-0.5 pr-2 pl-0.5 text-[11px] font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-[#5BAE84] lg:text-xs"
                      >
                        <MemberPortrait
                          member={m}
                          variant="avatar"
                          className="h-5 w-5 shrink-0 rounded-full"
                        />
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <span className="font-mono-num text-[10px] font-bold text-[#5ECBC0] lg:text-xs">
                    ↔ {allMatchZoneVisitors.adjacentZoneLabel}：
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {allMatchZoneVisitors.adjacentZoneMembers.map((m) => (
                      <button
                        key={`adj-vis-${m.id}`}
                        type="button"
                        onClick={() => onOpenMemberDetail(m)}
                        className="flex items-center gap-1 rounded-full bg-[#5BAE84]/25 py-0.5 pr-2 pl-0.5 text-[11px] font-bold text-[#7ADAD0] ring-1 ring-[#5ECBC0]/40 transition-colors hover:bg-[#5BAE84] hover:text-white lg:text-xs"
                      >
                        <MemberPortrait
                          member={m}
                          variant="avatar"
                          className="h-5 w-5 shrink-0 rounded-full"
                        />
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Complete 5-Set Timeline Matrix for the Selected Zone & Seat (Including Adjacent Zone Border Girls) */}
          <div className="mt-6 border-t border-[#212047]/10 pt-5 sm:mt-8 sm:pt-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num text-xs font-extrabold tracking-[0.1em] text-[#212047] lg:text-base">
                2F 集氣 {selectedZone} 區 · 第 {selectedSeat} 號席與鄰區五局班表
              </span>
              <span className="rounded-full bg-[#E6F5F1] px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[#3F8E67] lg:text-xs">
                ◀ 左 24–17 號 → ▲ 中 16–9 號 → 右 8–1 號 ▶
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
              {currentMatchSchedule.sets.map((s) => {
                const adjacentNeighborsForPhase = (
                  phaseRecord: Record<AceZoneId, string[]>
                ) => {
                  if (selectedZone === 'A') {
                    const m = memberMap.get(phaseRecord.B[0]);
                    return m
                      ? [{ sideLabel: '◀ 左鄰 B 區小號側', zone: 'B' as AceZoneId, coreSeat: 5, member: m }]
                      : [];
                  }
                  if (selectedZone === 'C') {
                    const m = memberMap.get(phaseRecord.B[phaseRecord.B.length - 1]);
                    return m
                      ? [{ sideLabel: '右鄰 B 區大號側 ▶', zone: 'B' as AceZoneId, coreSeat: 19, member: m }]
                      : [];
                  }
                  const leftM = memberMap.get(phaseRecord.C[0]);
                  const rightM = memberMap.get(phaseRecord.A[phaseRecord.A.length - 1]);
                  return [
                    ...(leftM
                      ? [{ sideLabel: '◀ 左鄰 C 區小號側', zone: 'C' as AceZoneId, coreSeat: 5, member: leftM }]
                      : []),
                    ...(rightM
                      ? [{ sideLabel: '右鄰 A 區大號側 ▶', zone: 'A' as AceZoneId, coreSeat: 19, member: rightM }]
                      : []),
                  ];
                };

                const initAdj = adjacentNeighborsForPhase(s.initial);
                const after10Adj = adjacentNeighborsForPhase(s.after10Points);
                const initBonds = getPhaseAdjacentBonds(s.initial, memberMap);
                const after10Bonds = getPhaseAdjacentBonds(
                  s.after10Points,
                  memberMap
                );

                return (
                  <div
                    key={s.setKey}
                    className="rounded-2xl bg-[#F4FAF8] p-3.5 ring-1 ring-[#5BAE84]/30 sm:p-4 lg:p-5"
                  >
                    <div className="flex items-center justify-between border-b border-[#212047]/10 pb-2.5">
                      <span className="text-sm font-black text-[#212047] lg:text-lg">
                        {s.setLabel}
                      </span>
                      <span className="rounded-full bg-[#212047] px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[#7ADAD0] lg:text-xs">
                        {selectedZone} 區＋緊鄰區班表
                      </span>
                    </div>

                    {/* Phase 1: 0-10 points (Ordered descending for Audience View!) */}
                    {(() => {
                      const initArr = s.initial[selectedZone];
                      const initSlots = [...Array(initArr.length).keys()].reverse();
                      const initMineSlot = getZoneSlotIndexForSeat(selectedSeat, initArr.length);
                      const isFour = initArr.length === 4;
                      const slotLabel = (slotIdx: number) => {
                        if (isFour) {
                          return slotIdx === 3
                            ? '24–19號'
                            : slotIdx === 2
                              ? '18–13號'
                              : slotIdx === 1
                                ? '12–7號'
                                : '6–1號';
                        }
                        return slotIdx === 2
                          ? '◀ 左 24–17號'
                          : slotIdx === 1
                            ? '▲ 中 16–9號'
                            : '右 8–1號 ▶';
                      };
                      return (
                        <div className="mt-3">
                          <div className="font-mono-num text-[10px] font-bold text-[#212047]/65 lg:text-xs">
                            {isFour
                              ? '【開局 0–10 分（4 人站位）】◀ 24–19 → 18–13 → 12–7 → 6–1 ▶'
                              : '【開局 0–10 分】◀ 左側 24–17 號 → 中央 16–9 號 → 右側 8–1 號 ▶'}
                          </div>
                          <div className={`mt-1.5 grid gap-1.5 lg:gap-2 ${isFour ? 'grid-cols-4' : 'grid-cols-3'}`}>
                            {initSlots.map((slotIdx) => {
                              const g = memberMap.get(initArr[slotIdx]);
                              if (!g) return null;
                              const isMine = slotIdx === initMineSlot;
                              const slotBonds =
                                initBonds.byPositionKey.get(
                                  `${selectedZone}-${slotIdx}`
                                ) ?? [];
                              return (
                                <button
                                  key={`init-${slotIdx}-${g.id}`}
                                  type="button"
                                  onClick={() => onOpenMemberDetail(g)}
                                  className={`flex min-w-0 flex-col items-center rounded-xl p-2 text-center transition-colors lg:p-2.5 ${
                                    isMine
                                      ? 'bg-[#5BAE84] text-white shadow-xs ring-2 ring-[#212047]'
                                      : slotBonds.length > 0
                                        ? 'bg-amber-50 text-[#212047] ring-2 ring-amber-400 hover:bg-amber-100/70'
                                        : 'bg-white text-[#212047] ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                                  }`}
                                >
                                  <span className="truncate font-mono-num text-[9px] opacity-75 lg:text-xs">
                                    {slotLabel(slotIdx)}
                                  </span>
                                  <MemberPortrait
                                    member={g}
                                    variant="avatar"
                                    className="mt-1.5 h-10 w-10 rounded-full ring-1 ring-white/50 lg:h-12 lg:w-12"
                                  />
                                  <span className="mt-1 truncate text-xs font-extrabold lg:text-sm">
                                    {isMine ? `★ ${g.name}` : g.name}
                                  </span>
                                  {slotBonds.length > 0 && (
                                    <span
                                      className={`mt-1 max-w-full truncate rounded-full px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold ${
                                        isMine
                                          ? 'bg-[#212047] text-amber-300'
                                          : 'bg-amber-400/25 text-amber-900'
                                      }`}
                                    >
                                      鄰 {slotBonds[0].partner.name} ·{' '}
                                      {slotBonds[0].sharedTags[0].shortLabel}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                      {/* Adjacent Zone Border Girls for 0-10 pts */}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 rounded-xl border border-dashed border-[#5BAE84]/50 bg-[#E6F5F1]/70 px-2.5 py-1.5">
                        <span className="font-mono-num text-[10px] font-bold text-[#3F8E67]">
                          ↔ 隔壁緊鄰區：
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {initAdj.map((adj) => (
                            <button
                              key={`init-adj-${adj.zone}-${adj.member.id}`}
                              type="button"
                              onClick={() => onOpenMemberDetail(adj.member)}
                              className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#212047] ring-1 ring-[#5BAE84]/40 transition-colors hover:bg-[#5BAE84] hover:text-white"
                            >
                              <MemberPortrait
                                member={adj.member}
                                variant="avatar"
                                className="h-4 w-4 rounded-full"
                              />
                              <span>
                                {adj.sideLabel}：{adj.member.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                        );
                      })()}

                    {/* Phase 2: >10 points (Ordered descending for Audience View!) */}
                    {(() => {
                      const afterArr = s.after10Points[selectedZone];
                      const afterSlots = [...Array(afterArr.length).keys()].reverse();
                      const afterMineSlot = getZoneSlotIndexForSeat(selectedSeat, afterArr.length);
                      const isFour = afterArr.length === 4;
                      const slotLabel = (slotIdx: number) => {
                        if (isFour) {
                          return slotIdx === 3
                            ? '24–19號'
                            : slotIdx === 2
                              ? '18–13號'
                              : slotIdx === 1
                                ? '12–7號'
                                : '6–1號';
                        }
                        return slotIdx === 2
                          ? '◀ 左 24–17號'
                          : slotIdx === 1
                            ? '▲ 中 16–9號'
                            : '右 8–1號 ▶';
                      };
                      return (
                        <div className="mt-3">
                          <div className="font-mono-num text-[10px] font-bold text-[#3F8E67] lg:text-xs">
                            {isFour
                              ? '【連莊破 10 分換位後（4 人站位）】◀ 24–19 → 18–13 → 12–7 → 6–1 ▶'
                              : '【連莊破 10 分換位後】◀ 左側 24–17 號 → 中央 16–9 號 → 右側 8–1 號 ▶'}
                          </div>
                          <div className={`mt-1.5 grid gap-1.5 lg:gap-2 ${isFour ? 'grid-cols-4' : 'grid-cols-3'}`}>
                            {afterSlots.map((slotIdx) => {
                              const g = memberMap.get(afterArr[slotIdx]);
                              if (!g) return null;
                              const isMine = slotIdx === afterMineSlot;
                              const slotBonds =
                                after10Bonds.byPositionKey.get(
                                  `${selectedZone}-${slotIdx}`
                                ) ?? [];
                              return (
                                <button
                                  key={`after10-${slotIdx}-${g.id}`}
                                  type="button"
                                  onClick={() => onOpenMemberDetail(g)}
                                  className={`flex min-w-0 flex-col items-center rounded-xl p-2 text-center transition-colors lg:p-2.5 ${
                                    isMine
                                      ? 'bg-[#212047] text-[#7ADAD0] shadow-xs ring-2 ring-[#5BAE84]'
                                      : slotBonds.length > 0
                                        ? 'bg-amber-50 text-[#212047] ring-2 ring-amber-400 hover:bg-amber-100/70'
                                        : 'bg-white text-[#212047] ring-1 ring-[#212047]/10 hover:bg-[#E6F5F1]'
                                  }`}
                                >
                                  <span className="truncate font-mono-num text-[9px] opacity-75 lg:text-xs">
                                    {slotLabel(slotIdx)}
                                  </span>
                                  <MemberPortrait
                                    member={g}
                                    variant="avatar"
                                    className="mt-1.5 h-10 w-10 rounded-full ring-1 ring-white/40 lg:h-12 lg:w-12"
                                  />
                                  <span className="mt-1 truncate text-xs font-extrabold lg:text-sm">
                                    {isMine ? `★ ${g.name}` : g.name}
                                  </span>
                                  {slotBonds.length > 0 && (
                                    <span
                                      className={`mt-1 max-w-full truncate rounded-full px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold ${
                                        isMine
                                          ? 'bg-amber-400/25 text-amber-300'
                                          : 'bg-amber-400/25 text-amber-900'
                                      }`}
                                    >
                                      鄰 {slotBonds[0].partner.name} ·{' '}
                                      {slotBonds[0].sharedTags[0].shortLabel}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                      {/* Adjacent Zone Border Girls for >10 pts */}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 rounded-xl border border-dashed border-[#212047]/25 bg-[#212047]/[0.05] px-2.5 py-1.5">
                        <span className="font-mono-num text-[10px] font-bold text-[#212047]">
                          ↔ 隔壁緊鄰區：
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {after10Adj.map((adj) => (
                            <button
                              key={`after10-adj-${adj.zone}-${adj.member.id}`}
                              type="button"
                              onClick={() => onOpenMemberDetail(adj.member)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#212047] px-2 py-0.5 text-[10px] font-extrabold text-[#7ADAD0] transition-colors hover:bg-[#5BAE84] hover:text-white"
                            >
                              <MemberPortrait
                                member={adj.member}
                                variant="avatar"
                                className="h-4 w-4 rounded-full"
                              />
                              <span>
                                {adj.sideLabel}：{adj.member.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                        );
                      })()}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Oshi Strategy Card PNG Generator Modal */}
      <OshiStrategyCardModal
        isOpen={isStrategyModalOpen}
        initialGirlId={activeOshi.id}
        favoriteIds={favoriteIds}
        selectedGear={activeGearId}
        initialMatchId={selectedMatchId}
        initialMode={strategyModalMode}
        initialZone={selectedZone}
        initialSeat={selectedSeat}
        onClose={() => setIsStrategyModalOpen(false)}
      />
    </section>
  );
};
