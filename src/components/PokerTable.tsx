'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, CheckCircle2, Clock, Coins, Flame, Play, RotateCcw, Sparkles, X, Zap } from 'lucide-react';
import type { HandTransitionInfo, Player, RoomState } from '@shared/types';
import { SeatPod } from './SeatPod';
import { RollingNumber } from './RollingNumber';
import { PokerChipIcon } from './PokerChipIcon';

interface ShockwaveRing {
  key: string;
  variant: 'gold' | 'crimson';
  maxScale: number;
  delay: number;
}

interface PotSpark {
  key: string;
  dx: number;
  dy: number;
  delay: number;
  variant: 'gold' | 'crimson';
}

interface BetCallout {
  id: string;
  tier: 'medium' | 'big' | 'allin';
  headline: string;
  playerName: string;
  amount: number;
}
interface PokerTableProps {
  room: RoomState;
  myPlayerId: string | null;
  onSelectSeat: (player: Player) => void;
  onCollectBets: () => void;
  onPostBlinds: () => void;
  onResetBlinds: () => void;
  onAwardWinner: (winnerId: string) => void;
  onCancelPayout: () => void;
}

interface FlyingChip {
  key: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  delay: number;
  duration: number;
  size: number;
  spin: number;
  variant: 'gold' | 'emerald' | 'crimson';
}

function getSeatPosition(
  index: number,
  total: number,
  isWideScreen: boolean
): { x: number; y: number; betDir: 'up' | 'down' | 'left' | 'right' } {
  if (total <= 1) {
    return { x: 50, y: 86, betDir: 'up' };
  }
  const angle = Math.PI / 2 + (index / total) * Math.PI * 2;
  const rx = isWideScreen ? 40 : 34;
  const ry = isWideScreen ? 38 : 40;
  const x = 50 + rx * Math.cos(angle);
  const y = 50 + ry * Math.sin(angle);

  let betDir: 'up' | 'down' | 'left' | 'right' = 'up';
  if (y >= 70) betDir = 'up';
  else if (y <= 30) betDir = 'down';
  else if (x < 50) betDir = 'right';
  else betDir = 'left';

  return { x, y, betDir };
}

export function PokerTable({
  room,
  myPlayerId,
  onSelectSeat,
  onCollectBets,
  onPostBlinds,
  onResetBlinds,
  onAwardWinner,
  onCancelPayout,
}: PokerTableProps) {
  const [isWideScreen, setIsWideScreen] = useState(false);
  const [flyingChips, setFlyingChips] = useState<FlyingChip[]>([]);
  const [shockwaves, setShockwaves] = useState<ShockwaveRing[]>([]);
  const [potSparks, setPotSparks] = useState<PotSpark[]>([]);
  const [betCallout, setBetCallout] = useState<BetCallout | null>(null);
  const [actionHighlight, setActionHighlight] = useState<{
    id: string;
    playerId: string;
    tier: 'medium' | 'big' | 'allin';
  } | null>(null);
  const [tableShake, setTableShake] = useState<'none' | 'big' | 'allin'>('none');
  const [recentWinnerId, setRecentWinnerId] = useState<string | null>(null);
  const [potBurst, setPotBurst] = useState<'none' | 'big' | 'allin'>('none');
  const [inspectedPotId, setInspectedPotId] = useState<string | null>(null);
  const [transitionBanner, setTransitionBanner] = useState<{
    mode: 'splash' | 'blinds';
    data: HandTransitionInfo;
  } | null>(null);
  const lastSeenActionIdRef = useRef<string | null>(null);
  const lastSeenTransitionIdRef = useRef<string | null>(null);
  const lastTransitionRef = useRef<HandTransitionInfo | null>(null);
  lastTransitionRef.current = room.handTransition;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsWideScreen(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (room.pots.length <= 1 || room.payoutState?.isActive) {
      setInspectedPotId(null);
    }
  }, [room.pots.length, room.payoutState?.isActive]);

  const orderedPlayers = useMemo(() => {
    const sorted = [...room.players].sort((a, b) => a.seatIndex - b.seatIndex);
    if (!myPlayerId) return sorted;
    const myIdx = sorted.findIndex((p) => p.id === myPlayerId);
    if (myIdx <= 0) return sorted;
    return [...sorted.slice(myIdx), ...sorted.slice(0, myIdx)];
  }, [room.players, myPlayerId]);

  const playerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of room.players) map.set(p.id, p.name);
    return map;
  }, [room.players]);

  const seatCoordMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number; betDir: 'up' | 'down' | 'left' | 'right' }>();
    orderedPlayers.forEach((p, idx) => {
      map.set(p.id, getSeatPosition(idx, orderedPlayers.length, isWideScreen));
    });
    return map;
  }, [orderedPlayers, isWideScreen]);

  useEffect(() => {
    const action = room.lastAction;
    if (!action || action.id === lastSeenActionIdRef.current) return;
    lastSeenActionIdRef.current = action.id;

    if (
      action.type === 'bet' ||
      action.type === 'raise' ||
      action.type === 'call' ||
      action.type === 'all-in'
    ) {
      const origin = seatCoordMap.get(action.playerId);
      if (origin) {
        const amt = action.amount ?? 0;
        const bb = Math.max(1, room.lowBlind * 2);
        const potBefore = Math.max(1, room.totalPot - amt);
        const ratio = amt / potBefore;
        const bbMult = amt / bb;
        const actor = room.players.find((p) => p.id === action.playerId);
        const stackBefore = actor ? actor.stack + amt : 0;
        const stackRatio = stackBefore > 0 ? amt / stackBefore : 0;

        const tier: 'small' | 'medium' | 'big' | 'allin' =
          action.type === 'all-in'
            ? 'allin'
            : bbMult >= 10 || ratio >= 0.85 || stackRatio >= 0.35
              ? 'big'
              : bbMult >= 3 || ratio >= 0.35
                ? 'medium'
                : 'small';

        const count =
          tier === 'allin' ? 18 : tier === 'big' ? 12 : tier === 'medium' ? 6 : 2;
        const size =
          tier === 'allin' ? 27 : tier === 'big' ? 25 : tier === 'medium' ? 21 : 18;
        const duration =
          tier === 'allin' ? 0.44 : tier === 'big' ? 0.38 : tier === 'medium' ? 0.32 : 0.27;
        const spread =
          tier === 'allin' ? 5.2 : tier === 'big' ? 3.8 : tier === 'medium' ? 2.4 : 1.4;

        const chips: FlyingChip[] = Array.from({ length: count }).map((_, i) => {
          const offsetAngle = (i / Math.max(1, count)) * Math.PI * 2;
          const waveDelay = tier === 'allin' || tier === 'big' ? (i >= count / 2 ? 0.08 : 0) : 0;
          return {
            key: `${action.id}-c${i}`,
            fromX: origin.x + Math.cos(offsetAngle) * (spread * 0.45),
            fromY: origin.y + Math.sin(offsetAngle) * (spread * 0.45),
            toX: 50 + Math.cos(offsetAngle) * (spread * 0.7),
            toY: 47 + Math.sin(offsetAngle) * (spread * 0.6),
            delay: waveDelay + (i % Math.ceil(count / 2)) * 0.022,
            duration,
            size,
            spin: tier === 'allin' ? 420 : tier === 'big' ? 260 : tier === 'medium' ? 140 : 0,
            variant:
              tier === 'allin'
                ? i % 3 === 0
                  ? 'crimson'
                  : i % 3 === 1
                    ? 'gold'
                    : 'emerald'
                : i % 2 === 1
                  ? 'crimson'
                  : 'gold',
          };
        });

        setFlyingChips((prev) => [...prev, ...chips]);

        if (tier !== 'small') {
          const headline =
            tier === 'allin'
              ? 'ALL-IN!'
              : tier === 'big'
                ? action.type === 'raise'
                  ? 'BIG RAISE!'
                  : action.type === 'call'
                    ? 'MONSTER CALL!'
                    : 'BIG BET!'
                : action.type === 'raise'
                  ? 'SOLID RAISE'
                  : action.type === 'call'
                    ? 'SOLID CALL'
                    : 'HEAVY BET';

          const calloutDuration = tier === 'allin' ? 1400 : tier === 'big' ? 1150 : 850;
          const highlightHoldMs = tier === 'allin' ? 1700 : tier === 'big' ? 1350 : 950;
          setBetCallout({
            id: action.id,
            tier,
            headline,
            playerName: action.playerName,
            amount: amt,
          });
          setActionHighlight({
            id: action.id,
            playerId: action.playerId,
            tier,
          });
          setTimeout(() => {
            setBetCallout((curr) => (curr?.id === action.id ? null : curr));
          }, calloutDuration);
          setTimeout(() => {
            setActionHighlight((curr) => (curr?.id === action.id ? null : curr));
          }, highlightHoldMs);
        }

        if (tier === 'allin' || tier === 'big') {
          setPotBurst(tier === 'allin' ? 'allin' : 'big');
          setTimeout(() => setPotBurst('none'), 700);

          // Micro felt table shake right as chips land
          setTimeout(() => {
            setTableShake(tier === 'allin' ? 'allin' : 'big');
            setTimeout(() => setTableShake('none'), 240);
          }, 140);

          // Expanding shockwave rings
          const rings: ShockwaveRing[] =
            tier === 'allin'
              ? [
                  { key: `${action.id}-r1`, variant: 'crimson', maxScale: 2.9, delay: 0.14 },
                  { key: `${action.id}-r2`, variant: 'gold', maxScale: 2.4, delay: 0.24 },
                ]
              : [{ key: `${action.id}-r1`, variant: 'gold', maxScale: 2.35, delay: 0.15 }];

          setShockwaves((prev) => [...prev, ...rings]);
          setTimeout(() => {
            setShockwaves((prev) => prev.filter((r) => !r.key.startsWith(action.id)));
          }, 900);

          // Radial star sparks
          const sparkCount = tier === 'allin' ? 12 : 7;
          const sparks: PotSpark[] = Array.from({ length: sparkCount }).map((_, i) => {
            const a = (i / sparkCount) * Math.PI * 2;
            const dist = tier === 'allin' ? 74 : 52;
            return {
              key: `${action.id}-s${i}`,
              dx: Math.cos(a) * dist,
              dy: Math.sin(a) * dist,
              delay: 0.14 + (i % 3) * 0.03,
              variant: tier === 'allin' && i % 2 === 0 ? 'crimson' : 'gold',
            };
          });
          setPotSparks((prev) => [...prev, ...sparks]);
          setTimeout(() => {
            setPotSparks((prev) => prev.filter((s) => !s.key.startsWith(action.id)));
          }, 800);
        }

        setTimeout(() => {
          setFlyingChips((prev) => prev.filter((c) => !c.key.startsWith(action.id)));
        }, 950);
      }
    } else if (action.type === 'blinds') {
      // Animate chips from SB and BB seats when delayed auto-blinds fire
      const blindChips: FlyingChip[] = [];
      if (room.sbPlayerId) {
        const sbPos = seatCoordMap.get(room.sbPlayerId);
        if (sbPos) {
          blindChips.push({
            key: `${action.id}-sb`,
            fromX: sbPos.x,
            fromY: sbPos.y,
            toX: 50 - 1.5,
            toY: 47,
            delay: 0,
            duration: 0.34,
            size: 18,
            spin: 90,
            variant: 'emerald',
          });
        }
      }
      if (room.bbPlayerId) {
        const bbPos = seatCoordMap.get(room.bbPlayerId);
        if (bbPos) {
          blindChips.push(
            ...[0, 1].map((i) => ({
              key: `${action.id}-bb${i}`,
              fromX: bbPos.x,
              fromY: bbPos.y,
              toX: 50 + 1.5,
              toY: 47 + i * 0.8,
              delay: 0.05 + i * 0.04,
              duration: 0.34,
              size: 19,
              spin: 120,
              variant: 'gold' as const,
            }))
          );
        }
      }
      if (blindChips.length > 0) {
        setFlyingChips((prev) => [...prev, ...blindChips]);
        setTimeout(() => {
          setFlyingChips((prev) => prev.filter((c) => !c.key.startsWith(action.id)));
        }, 700);
      }
      if (lastTransitionRef.current) {
        const ht = lastTransitionRef.current;
        setTransitionBanner({ mode: 'blinds', data: ht });
        setTimeout(() => {
          setTransitionBanner((curr) =>
            curr?.data.id === ht.id && curr.mode === 'blinds' ? null : curr
          );
        }, 2800);
      }
    } else if (action.type === 'award' && action.targetPlayerId) {
      const target = seatCoordMap.get(action.targetPlayerId);
      if (target) {
        const chips: FlyingChip[] = Array.from({ length: 10 }).map((_, i) => ({
          key: `${action.id}-w${i}`,
          fromX: 50 + ((i % 3) - 1) * 2.2,
          fromY: 47 + ((i % 2) - 0.5) * 2,
          toX: target.x + ((i % 3) - 1) * 1.5,
          toY: target.y + ((i % 2) - 0.5) * 1.5,
          delay: i * 0.025,
          duration: 0.35,
          size: 22,
          spin: 240,
          variant: i % 3 === 0 ? 'emerald' : 'gold',
        }));
        setFlyingChips((prev) => [...prev, ...chips]);
        setRecentWinnerId(action.targetPlayerId);
        setTimeout(() => {
          setFlyingChips((prev) => prev.filter((c) => !c.key.startsWith(action.id)));
        }, 700);
        setTimeout(() => {
          setRecentWinnerId((curr) => (curr === action.targetPlayerId ? null : curr));
        }, 1250);
      }
    }
  }, [room.lastAction, room.lowBlind, room.totalPot, room.sbPlayerId, room.bbPlayerId, seatCoordMap]);

  // 4-second fullscreen Payout Splash (server posts auto-blinds right after at ~4.3s)
  useEffect(() => {
    const ht = room.handTransition;
    if (!ht || ht.id === lastSeenTransitionIdRef.current) return;
    lastSeenTransitionIdRef.current = ht.id;

    if (Date.now() - ht.timestamp > 8000) return;

    setTransitionBanner({ mode: 'splash', data: ht });

    const timer = setTimeout(() => {
      setTransitionBanner((curr) =>
        curr?.data.id === ht.id && curr.mode === 'splash' ? null : curr
      );
    }, 4000);

    return () => clearTimeout(timer);
  }, [room.handTransition]);

  const dismissSplashEarly = () => {
    setTransitionBanner((curr) => (curr?.mode === 'splash' ? null : curr));
  };

  const waitingNames = useMemo(() => {
    const waitingSet = new Set(room.waitingOnPlayerIds);
    return room.players.filter((p) => waitingSet.has(p.id)).map((p) => p.name);
  }, [room.players, room.waitingOnPlayerIds]);

  const hasStreetBetsOnTable = room.players.some((p) => p.streetBet > 0);
  const nonFoldedCount = room.players.filter((p) => p.status !== 'folded').length;
  const activePotForPayout = room.payoutState?.isActive ? room.payoutState.remainingPots[0] : null;
  const mainPot = room.pots[0] ?? null;
  const sidePots = room.pots.slice(1);
  const myPlayer = room.players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(myPlayer?.isHost);

  const inspectedPot = inspectedPotId
    ? (room.pots.find((p) => p.id === inspectedPotId) ?? null)
    : null;

  const canPostInitialBlinds =
    isHost &&
    !room.blindsPosted &&
    !room.autoBlindsPending &&
    room.totalPot === 0 &&
    room.lowBlind > 0 &&
    room.players.filter((p) => p.stack > 0).length >= 2;

  const waitingForDelayedBlinds =
    room.autoBlindsPending &&
    !room.blindsPosted &&
    room.totalPot === 0 &&
    room.lowBlind > 0 &&
    room.players.filter((p) => p.stack > 0).length >= 2;

  const hasRebuyWaitingPreAction =
    isHost &&
    room.blindsPosted &&
    !room.payoutState?.isActive &&
    room.streetNumber === 1 &&
    room.committedPot === 0 &&
    !room.players.some((p) => p.hasActedThisStreet) &&
    room.players.some((p) => p.status === 'folded' && p.stack > 0);

  const formatEligibleNames = (ids: string[]) => {
    return ids.map((id) => playerNameMap.get(id) ?? '?').join(', ');
  };

  return (
    <div className="relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 items-center justify-center px-1 py-1.5 sm:px-4">
      <motion.div
        animate={
          tableShake === 'allin'
            ? { x: [0, -5, 5, -3, 3, 0], y: [0, 3, -3, 2, 0] }
            : tableShake === 'big'
              ? { x: [0, -3, 3, -2, 0], y: [0, 2, -2, 0] }
              : { x: 0, y: 0 }
        }
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="relative h-full min-h-[320px] max-h-[540px] w-full"
      >
        {/* Outer 70s Walnut Wood-Grain Rail + Holiday String Lights */}
        <div
          className={[
            'walnut-rail relative left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 p-[10px] transition-all sm:p-[13px]',
            isWideScreen
              ? 'h-[74%] w-[80%] max-w-[660px] rounded-[180px]'
              : 'h-[76%] w-[78%] max-w-[330px] rounded-[150px]',
          ].join(' ')}
        >
          {/* Twinkling Warm Holiday Bulbs along the Walnut Rail */}
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {[
              { pos: 'left-[34%] top-[3px]', color: 'bg-[#FF9F1C] shadow-[0_0_8px_#FF9F1C]', delay: '0s' },
              { pos: 'left-[50%] top-[3px] -translate-x-1/2', color: 'bg-[#FDF4E3] shadow-[0_0_8px_#FDF4E3]', delay: '0.5s' },
              { pos: 'right-[34%] top-[3px]', color: 'bg-[#FF3D6E] shadow-[0_0_8px_#FF3D6E]', delay: '1.1s' },
              { pos: 'left-[34%] bottom-[3px]', color: 'bg-[#FF3D6E] shadow-[0_0_8px_#FF3D6E]', delay: '0.3s' },
              { pos: 'left-[50%] bottom-[3px] -translate-x-1/2', color: 'bg-[#FDF4E3] shadow-[0_0_8px_#FDF4E3]', delay: '0.9s' },
              { pos: 'right-[34%] bottom-[3px]', color: 'bg-[#FF9F1C] shadow-[0_0_8px_#FF9F1C]', delay: '1.5s' },
              { pos: 'left-[3px] top-[34%]', color: 'bg-[#2EC4B6] shadow-[0_0_8px_#2EC4B6]', delay: '0.4s' },
              { pos: 'left-[3px] top-[50%] -translate-y-1/2', color: 'bg-[#FF9F1C] shadow-[0_0_8px_#FF9F1C]', delay: '1.2s' },
              { pos: 'left-[3px] bottom-[34%]', color: 'bg-[#FF3D6E] shadow-[0_0_8px_#FF3D6E]', delay: '0.8s' },
              { pos: 'right-[3px] top-[34%]', color: 'bg-[#FF3D6E] shadow-[0_0_8px_#FF3D6E]', delay: '0.7s' },
              { pos: 'right-[3px] top-[50%] -translate-y-1/2', color: 'bg-[#FDF4E3] shadow-[0_0_8px_#FDF4E3]', delay: '1.4s' },
              { pos: 'right-[3px] bottom-[34%]', color: 'bg-[#2EC4B6] shadow-[0_0_8px_#2EC4B6]', delay: '0.2s' },
            ].map((bulb, i) => (
              <span
                key={i}
                style={{ animationDelay: bulb.delay }}
                className={`holiday-bulb absolute h-1.5 w-1.5 rounded-full ${bulb.pos} ${bulb.color}`}
              />
            ))}
          </div>

          {/* Pine Evergreen Velvet Felt Surface */}
          <div className="felt-surface relative flex h-full w-full flex-col items-center justify-center rounded-[inherit] border-2 border-[#C9973E]/50 shadow-[inset_0_8px_28px_rgba(0,0,0,0.85)]">
            {/* Vintage Vegas Gold Betting Line */}
            <div className="pointer-events-none absolute inset-3 rounded-[inherit] border border-[#E0AD52]/25" />

            {/* Subtle Holiday + Suit Watermarks */}
            <div className="pointer-events-none absolute inset-x-0 top-5 flex justify-center gap-3 text-[11px] text-[#E0AD52]/20">
              <span>❄</span>
              <span>♠</span>
              <span>♥</span>
              <span>♣</span>
              <span>♦</span>
              <span>❄</span>
            </div>

            {/* Center Marquee Pot & Status Stack */}
            <div className="relative z-10 flex max-w-[90%] flex-col items-center gap-1.5 px-2 text-center">
              <span className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#FFE2A8]/65">
                Hand #{room.handNumber} · {room.lowBlind}/{room.lowBlind * 2}
                {room.pendingLowBlind !== null
                  ? ` → ${room.pendingLowBlind}/${room.pendingLowBlind * 2}`
                  : ''}
              </span>

              {/* Vintage Vegas Marquee Pot Sign */}
              <motion.button
                type="button"
                disabled={sidePots.length === 0}
                onClick={() => {
                  if (!mainPot || sidePots.length === 0) return;
                  setInspectedPotId((curr) => (curr === mainPot.id ? null : mainPot.id));
                }}
                key={`pot-${room.totalPot}`}
                initial={{ scale: potBurst === 'allin' ? 0.84 : potBurst === 'big' ? 0.88 : 0.94 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                className={[
                  'marquee-box relative flex items-center gap-2 rounded-2xl px-4 py-1.5 transition',
                  inspectedPotId === mainPot?.id ? 'ring-2 ring-[#2EC4B6]' : '',
                  potBurst === 'allin'
                    ? 'ring-2 ring-[#FF3D6E] shadow-[0_0_32px_rgba(255,61,110,0.65)]'
                    : potBurst === 'big'
                      ? 'ring-2 ring-[#FF9F1C] shadow-[0_0_26px_rgba(255,159,28,0.55)]'
                      : '',
                  sidePots.length > 0 ? 'cursor-pointer active:scale-95' : 'cursor-default',
                ].join(' ')}
              >
                <PokerChipIcon variant="gold" size={20} />
                <div className="flex flex-col items-start leading-none">
                  <span className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-[#FF9F1C]">
                    {sidePots.length > 0 ? 'Main Pot' : 'Total Pot'}
                  </span>
                  <span className="font-casino-display text-xl font-bold tracking-tight text-[#FDF4E3] sm:text-2xl">
                    <RollingNumber value={mainPot ? mainPot.amount : room.totalPot} />
                  </span>
                </div>
                {sidePots.length > 0 && (
                  <div className="ml-1 border-l border-[#E0AD52]/25 pl-2 text-left">
                    <span className="block text-[8.5px] uppercase tracking-wider text-amber-200/60">
                      Total
                    </span>
                    <span className="font-casino-display text-xs font-bold text-[#FDF4E3]">
                      {room.totalPot.toLocaleString('en-US')}
                    </span>
                  </div>
                )}
              </motion.button>

              {/* Side Pot Pills with Eligible Player Names */}
              {sidePots.length > 0 && (
                <div className="flex max-w-full flex-col items-center gap-1">
                  {mainPot && (
                    <span className="max-w-[210px] truncate text-[9.5px] font-semibold text-[#FFE2A8]/80">
                      Main: {formatEligibleNames(mainPot.eligiblePlayerIds)}
                    </span>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    {sidePots.map((sp) => {
                      const active = inspectedPotId === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() =>
                            setInspectedPotId((curr) => (curr === sp.id ? null : sp.id))
                          }
                          className={[
                            'flex max-w-[215px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] shadow transition active:scale-95',
                            active
                              ? 'border-[#2EC4B6] bg-[#102E2B] text-[#B8F7F0] ring-1 ring-[#2EC4B6]/60'
                              : 'border-[#E0AD52]/40 bg-[#1B090E]/90 text-[#FDF4E3]',
                          ].join(' ')}
                        >
                          <span className="shrink-0 font-bold text-[#FF9F1C]">
                            {sp.label.replace('Side Pot ', 'Side ')}:
                          </span>
                          <span className="shrink-0 font-casino-display font-bold text-[#FDF4E3]">
                            {sp.amount.toLocaleString('en-US')}
                          </span>
                          <span className="truncate text-amber-100/75">
                            · {formatEligibleNames(sp.eligiblePlayerIds)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[8.5px] text-amber-100/55">
                    {inspectedPot
                      ? `Highlighting ${inspectedPot.label} (tap to clear)`
                      : 'Tap a pot to highlight seats'}
                  </span>
                </div>
              )}

              {/* Non-Blocking Center Status Pill */}
              {activePotForPayout ? (
                <div className="mt-0.5 flex flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5 rounded-full border border-[#FF9F1C]/65 bg-[#2A1108]/90 px-3 py-1 text-[10.5px] font-bold text-[#FFE2A8] shadow-lg">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
                    <span>
                      {isHost
                        ? `Tap winner: ${activePotForPayout.label} (${activePotForPayout.amount.toLocaleString('en-US')})`
                        : `Host awarding ${activePotForPayout.label}…`}
                    </span>
                  </div>
                  {isHost && room.payoutState?.awardedPots.length === 0 && (
                    <button
                      type="button"
                      onClick={onCancelPayout}
                      className="flex h-7 items-center gap-1 rounded-full border border-amber-200/20 bg-black/50 px-3 text-[10px] font-semibold text-amber-100 transition active:scale-95"
                    >
                      <X className="h-3 w-3" /> Cancel
                    </button>
                  )}
                </div>
              ) : canPostInitialBlinds ? (
                <button
                  type="button"
                  onClick={onPostBlinds}
                  className="mt-0.5 flex h-9 items-center gap-1.5 rounded-full border border-[#2EC4B6]/60 bg-[#103834] px-3.5 text-[11px] font-bold text-[#B8F7F0] shadow-lg transition active:scale-95"
                >
                  <Play className="h-3.5 w-3.5 fill-current text-[#2EC4B6]" />
                  <span>
                    Post Blinds ({room.lowBlind}/{room.lowBlind * 2})
                  </span>
                </button>
              ) : waitingForDelayedBlinds ? (
                <div className="mt-0.5 flex items-center gap-1.5 rounded-full border border-[#2EC4B6]/45 bg-[#0E2C29]/90 px-3 py-1 text-[10.5px] font-bold text-[#B8F7F0]">
                  <Coins className="h-3.5 w-3.5 text-[#2EC4B6]" />
                  <span>
                    Auto-Blinds ({room.lowBlind}/{room.lowBlind * 2}) incoming…
                  </span>
                </div>
              ) : room.players.length < 2 ? (
                <div className="mt-0.5 flex items-center gap-1.5 rounded-full border border-amber-200/15 bg-black/40 px-3 py-1 text-[11px] font-medium text-amber-100/75">
                  <Clock className="h-3.5 w-3.5 text-[#E0AD52]" />
                  <span>Waiting for players…</span>
                </div>
              ) : nonFoldedCount <= 1 && room.totalPot > 0 ? (
                <div className="mt-0.5 flex items-center gap-1.5 rounded-full border border-[#2EC4B6]/50 bg-[#0F2C29]/90 px-3 py-1 text-[10.5px] font-bold text-[#B8F7F0]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2EC4B6]" />
                  <span>Hand Settled — Award Pot</span>
                </div>
              ) : room.streetSettled ? (
                <div className="mt-0.5 flex flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5 rounded-full border border-[#2EC4B6]/55 bg-[#0E2C29]/90 px-3 py-1 text-[10.5px] font-bold text-[#B8F7F0] shadow-[0_0_20px_rgba(46,196,182,0.25)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2EC4B6]" />
                    <span>All Matched — Next Street</span>
                  </div>
                  {hasStreetBetsOnTable && (
                    <button
                      type="button"
                      onClick={onCollectBets}
                      className="flex h-7 items-center gap-1 rounded-full border border-[#E0AD52]/40 bg-[#1F0B10]/90 px-3 text-[10px] font-bold text-[#FFE2A8] transition active:scale-95"
                    >
                      <Coins className="h-3 w-3 text-[#FF9F1C]" />
                      Collect Bets
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-0.5 flex flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5 rounded-full border border-[#E0AD52]/30 bg-[#1B090E]/85 px-3 py-1 text-[10.5px] font-medium text-[#FFE2A8]">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
                    <span className="max-w-[165px] truncate sm:max-w-[260px]">
                      Waiting on: {waitingNames.join(', ')}
                    </span>
                  </div>
                  {hasRebuyWaitingPreAction && (
                    <button
                      type="button"
                      onClick={onResetBlinds}
                      className="flex h-7 items-center gap-1 rounded-full border border-[#2EC4B6]/55 bg-[#0E2C29] px-3 text-[10px] font-bold text-[#B8F7F0] shadow-md transition active:scale-95"
                    >
                      <RotateCcw className="h-3 w-3 text-[#2EC4B6]" />
                      <span>Return Blinds &amp; Add Rebuy</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Player Seat Plaques */}
        {orderedPlayers.map((player) => {
          const pos = seatCoordMap.get(player.id) ?? { x: 50, y: 86, betDir: 'up' as const };
          const isMe = player.id === myPlayerId;
          const isWaitingOn = room.waitingOnPlayerIds.includes(player.id);
          const isPayoutMode = Boolean(activePotForPayout);
          const isPayoutEligible = Boolean(
            activePotForPayout?.eligiblePlayerIds.includes(player.id)
          );
          const isPotHighlighted = Boolean(
            inspectedPot && inspectedPot.eligiblePlayerIds.includes(player.id)
          );
          const isPotDimmed = Boolean(
            inspectedPot && !inspectedPot.eligiblePlayerIds.includes(player.id)
          );

          return (
            <div
              key={player.id}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-300"
            >
              <SeatPod
                player={player}
                isMe={isMe}
                isDealer={room.dealerPlayerId === player.id}
                isSmallBlind={room.sbPlayerId === player.id}
                isBigBlind={room.bbPlayerId === player.id}
                isWaitingOn={isWaitingOn}
                isPayoutMode={isPayoutMode}
                isPayoutEligible={isPayoutEligible}
                isPotHighlighted={isPotHighlighted}
                isPotDimmed={isPotDimmed}
                isRecentWinner={recentWinnerId === player.id}
                actionHighlightTier={
                  actionHighlight?.playerId === player.id ? actionHighlight.tier : null
                }
                betOffsetDirection={pos.betDir}
                onSelect={() => {
                  if (isPayoutMode && isHost && isPayoutEligible) {
                    onAwardWinner(player.id);
                  } else if (!isPayoutMode) {
                    onSelectSeat(player);
                  }
                }}
              />
            </div>
          );
        })}

        {/* 2-Second Fullscreen Payout Splash (after all pots awarded) + Auto-Blinds Notice */}
        <AnimatePresence>
          {transitionBanner?.mode === 'splash' && (
            <motion.div
              key={`splash-${transitionBanner.data.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={dismissSplashEarly}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0407]/90 p-5"
            >
              <motion.div
                initial={{ scale: 0.9, y: 14, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.94, y: -10, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                className="marquee-box relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#FF9F1C]/60 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.9)]"
              >
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#FF9F1C]/50 bg-[#0E3022] shadow-[0_0_20px_rgba(255,159,28,0.25)]">
                  <Award className="h-6 w-6 text-[#FF9F1C]" />
                </div>

                <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#FF9F1C]">
                  ❄ Payout Delivered ❄
                </p>

                {transitionBanner.data.awards.length === 1 ? (
                  <div className="mt-3">
                    <p className="font-casino-display text-3xl font-black text-[#FDF4E3]">
                      {transitionBanner.data.awards[0].winnerName}
                    </p>
                    <div className="mt-2 inline-flex items-center justify-center gap-2 rounded-full border border-[#E0AD52]/40 bg-[#100608] px-4 py-1.5">
                      <PokerChipIcon variant="gold" size={18} />
                      <span className="font-casino-display text-xl font-black leading-none text-[#FF9F1C]">
                        +{transitionBanner.data.awards[0].amount.toLocaleString('en-US')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3.5 space-y-2 text-left">
                    {[...transitionBanner.data.awards]
                      .reverse()
                      .map((award) => (
                        <div
                          key={award.potId}
                          className="flex items-center justify-between rounded-2xl border border-[#E0AD52]/25 bg-[#100608]/90 px-3.5 py-2.5"
                        >
                          <div className="min-w-0 pr-2">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#FF9F1C]">
                              {award.label}
                            </span>
                            <span className="block truncate text-sm font-extrabold text-[#FDF4E3]">
                              {award.winnerName}
                            </span>
                          </div>
                          <span className="shrink-0 font-casino-display text-base font-black leading-none text-[#2EC4B6]">
                            +{award.amount.toLocaleString('en-US')}
                          </span>
                        </div>
                      ))}
                  </div>
                )}

                <p className="mt-4 text-[10.5px] font-semibold uppercase tracking-wider text-[#FFE2A8]/55">
                  Starting Hand #{transitionBanner.data.handNumber} · Tap to continue
                </p>

                {/* 4-second countdown bar */}
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: 4.0, ease: 'linear' }}
                  className="absolute bottom-0 left-0 right-0 h-1 origin-left bg-gradient-to-r from-[#FF9F1C] to-[#FF3D6E]"
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Post-Splash Auto-Blinds Notice */}
        <AnimatePresence>
          {transitionBanner?.mode === 'blinds' && (
            <motion.div
              key={`blinds-${transitionBanner.data.id}`}
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none absolute left-1/2 top-1 z-40 flex max-w-[92%] -translate-x-1/2 items-center gap-2 rounded-full border border-[#2EC4B6]/65 bg-[#0E2C29] px-3.5 py-1.5 text-center text-[#B8F7F0] shadow-2xl"
            >
              <Coins className="h-3.5 w-3.5 shrink-0 text-[#2EC4B6]" />
              <span className="truncate text-[11px] font-extrabold leading-none">
                Hand #{transitionBanner.data.handNumber} Blinds: {transitionBanner.data.sbName} (
                {transitionBanner.data.sbAmount}) · {transitionBanner.data.bbName} (
                {transitionBanner.data.bbAmount})
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Reactive Big-Bet & All-In Vegas Callout Stamp (non-blocking) */}
        <AnimatePresence>
          {betCallout && (
            <div className="pointer-events-none absolute left-1/2 top-[24%] z-40 -translate-x-1/2 -translate-y-1/2">
              <motion.div
                key={`callout-${betCallout.id}`}
                initial={
                  betCallout.tier === 'medium'
                    ? { opacity: 0, y: 8, scale: 0.9 }
                    : { opacity: 0, scale: 1.45, rotate: -4, y: -6 }
                }
                animate={
                  betCallout.tier === 'medium'
                    ? { opacity: 1, y: 0, scale: 1 }
                    : { opacity: 1, scale: 1, rotate: -2, y: 0 }
                }
                exit={{ opacity: 0, scale: 0.9, y: -10 }}
                transition={{ type: 'spring', stiffness: 460, damping: 24 }}
              >
                {betCallout.tier === 'medium' ? (
                  <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FF9F1C]/65 bg-[#2A1109] px-3.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.8)]">
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-[#FF9F1C]">
                      {betCallout.headline}
                    </span>
                    <span className="font-casino-display text-xs font-extrabold leading-none text-[#FDF4E3]">
                      +{betCallout.amount.toLocaleString('en-US')}
                    </span>
                  </div>
                ) : (
                  <div
                    className={[
                      'flex flex-col items-center whitespace-nowrap rounded-2xl border-2 px-4 py-2 text-center shadow-[0_14px_40px_rgba(0,0,0,0.9)]',
                      betCallout.tier === 'allin'
                        ? 'border-[#FF3D6E] bg-gradient-to-b from-[#4B0E1B] to-[#22050B] shadow-[0_0_32px_rgba(255,61,110,0.65)]'
                        : 'border-[#FF9F1C] bg-gradient-to-b from-[#3B1B09] to-[#1C0B05] shadow-[0_0_28px_rgba(255,159,28,0.55)]',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-1.5">
                      {betCallout.tier === 'allin' ? (
                        <Zap className="h-4 w-4 fill-current text-[#FF9F1C]" />
                      ) : (
                        <Flame className="h-4 w-4 fill-current text-[#FF9F1C]" />
                      )}
                      <span
                        className={[
                          'font-casino-display text-lg font-black uppercase leading-none tracking-wider sm:text-xl',
                          betCallout.tier === 'allin' ? 'text-[#FFE2A8]' : 'text-[#FF9F1C]',
                        ].join(' ')}
                      >
                        {betCallout.headline}
                      </span>
                    </div>
                    <span className="mt-1 text-[11px] font-extrabold leading-none text-[#FDF4E3]">
                      {betCallout.playerName} ·{' '}
                      <span className="font-casino-display text-[#FF9F1C]">
                        +{betCallout.amount.toLocaleString('en-US')}
                      </span>
                    </span>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Shockwave Rings & Radial Sparks Layer */}
        <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          <AnimatePresence>
            {shockwaves.map((ring) => (
              <div
                key={ring.key}
                style={{ left: '50%', top: '47%' }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <motion.div
                  initial={{ scale: 0.4, opacity: 0.9 }}
                  animate={{ scale: ring.maxScale, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.58, delay: ring.delay, ease: 'easeOut' }}
                  className={[
                    'h-20 w-20 rounded-full border-2',
                    ring.variant === 'crimson'
                      ? 'border-[#FF3D6E] shadow-[0_0_20px_rgba(255,61,110,0.7)]'
                      : 'border-[#FF9F1C] shadow-[0_0_18px_rgba(255,159,28,0.7)]',
                  ].join(' ')}
                />
              </div>
            ))}
            {potSparks.map((spark) => (
              <div
                key={spark.key}
                style={{ left: '50%', top: '47%' }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <motion.span
                  initial={{ x: 0, y: 0, scale: 1.2, opacity: 1 }}
                  animate={{ x: spark.dx, y: spark.dy, scale: 0.3, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45, delay: spark.delay, ease: 'easeOut' }}
                  className={[
                    'block h-2 w-2 rounded-full',
                    spark.variant === 'crimson'
                      ? 'bg-[#FF3D6E] shadow-[0_0_8px_#FF3D6E]'
                      : 'bg-[#FF9F1C] shadow-[0_0_8px_#FF9F1C]',
                  ].join(' ')}
                />
              </div>
            ))}
          </AnimatePresence>
        </div>

        {/* Flying Chip Animation Layer */}
        <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          <AnimatePresence>
            {flyingChips.map((chip) => (
              <motion.div
                key={chip.key}
                initial={{
                  left: `${chip.fromX}%`,
                  top: `${chip.fromY}%`,
                  scale: 0.7,
                  rotate: 0,
                  opacity: 0.95,
                }}
                animate={{
                  left: `${chip.toX}%`,
                  top: `${chip.toY}%`,
                  scale: [0.95, 1.25, 0.85],
                  rotate: chip.spin,
                  opacity: [0.95, 1, 0],
                }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: chip.duration,
                  delay: chip.delay,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <PokerChipIcon variant={chip.variant} size={chip.size} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
