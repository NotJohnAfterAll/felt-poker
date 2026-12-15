'use client';

import { Crown, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Player } from '@shared/types';
import { RollingNumber } from './RollingNumber';
import { PokerChipIcon } from './PokerChipIcon';

interface SeatPodProps {
  player: Player;
  isMe: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  isWaitingOn: boolean;
  isPayoutMode: boolean;
  isPayoutEligible: boolean;
  isPotHighlighted: boolean;
  isPotDimmed: boolean;
  isRecentWinner: boolean;
  actionHighlightTier: 'medium' | 'big' | 'allin' | null;
  betOffsetDirection: 'up' | 'down' | 'left' | 'right';
  onSelect: () => void;
}

export function SeatPod({
  player,
  isMe,
  isDealer,
  isSmallBlind,
  isBigBlind,
  isWaitingOn,
  isPayoutMode,
  isPayoutEligible,
  isPotHighlighted,
  isPotDimmed,
  isRecentWinner,
  actionHighlightTier,
  betOffsetDirection,
  onSelect,
}: SeatPodProps) {
  const isFolded = player.status === 'folded';
  const isAllIn = player.status === 'all-in';
  const isChecked = player.status === 'checked';

  const statusPill = (() => {
    if (isFolded) {
      return { text: 'Folded', cls: 'bg-[#1A0D10]/90 text-amber-100/40 border-amber-200/10' };
    }
    if (isAllIn) {
      return { text: 'All-In', cls: 'bg-[#FF3D6E]/25 text-[#FFD1DD] border-[#FF3D6E]/55' };
    }
    if (isChecked) {
      return { text: 'Checked', cls: 'bg-[#2EC4B6]/20 text-[#B8F7F0] border-[#2EC4B6]/45' };
    }
    return { text: 'In', cls: 'bg-amber-200/10 text-amber-100/80 border-amber-300/20' };
  })();

  const betPositionClass =
    betOffsetDirection === 'up'
      ? '-top-7 left-1/2 -translate-x-1/2'
      : betOffsetDirection === 'down'
        ? '-bottom-7 left-1/2 -translate-x-1/2'
        : betOffsetDirection === 'left'
          ? 'top-1/2 -left-2 -translate-x-full -translate-y-1/2'
          : 'top-1/2 -right-2 translate-x-full -translate-y-1/2';

  const clickableForPayout = isPayoutMode && isPayoutEligible;
  const chipStackCount = player.streetBet >= 200 ? 3 : player.streetBet >= 50 ? 2 : 1;

  return (
    <div className="relative flex flex-col items-center">
      {/* Stacked Clay Chip Bet Badge */}
      {player.streetBet > 0 && (
        <motion.div
          key={`bet-${player.id}-${player.streetBet}`}
          initial={{ scale: 0.85, opacity: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.2 }}
          className={`pointer-events-none absolute z-20 flex h-5 items-center justify-center gap-1 rounded-full border border-[#E0AD52]/60 bg-[#1B0A0E]/95 px-2 shadow-[0_4px_12px_rgba(0,0,0,0.75)] ${betPositionClass}`}
        >
          <span className="relative flex shrink-0 items-center">
            {Array.from({ length: chipStackCount }).map((_, idx) => (
              <PokerChipIcon
                key={idx}
                variant={idx === 1 ? 'crimson' : 'gold'}
                size={12}
                className={idx > 0 ? '-ml-1.5' : ''}
              />
            ))}
          </span>
          <span className="font-casino-display text-[11px] font-bold leading-none text-[#FDF4E3]">
            {player.streetBet.toLocaleString('en-US')}
          </span>
        </motion.div>
      )}

      {/* Vintage Casino Dealer / Blind Lammers */}
      {(isDealer || isSmallBlind || isBigBlind) && (
        <div className="pointer-events-none absolute -top-2.5 left-1 z-20 flex items-center gap-0.5">
          {isDealer && (
            <span
              title="Dealer"
              className="flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#C92A42] bg-[#FDF4E3] px-1 text-[9px] font-black leading-none text-[#0E3022] ring-1 ring-[#FF9F1C]/80 shadow"
            >
              D
            </span>
          )}
          {isSmallBlind && (
            <span
              title="Low Blind (SB)"
              className="flex h-4 items-center justify-center rounded-full border border-teal-200/50 bg-[#2EC4B6] px-1.5 text-[8.5px] font-black leading-none text-[#0B1C1A] shadow"
            >
              SB
            </span>
          )}
          {isBigBlind && (
            <span
              title="High Blind (BB)"
              className="flex h-4 items-center justify-center rounded-full border border-amber-200/60 bg-[#FF9F1C] px-1.5 text-[8.5px] font-black leading-none text-[#1A0B05] shadow"
            >
              BB
            </span>
          )}
        </div>
      )}

      {/* Physical Casino Seat Plaque */}
      <motion.button
        type="button"
        onClick={onSelect}
        whileTap={{ scale: 0.95 }}
        animate={
          clickableForPayout
            ? {
                boxShadow: [
                  '0 0 0 2px rgba(255, 159, 28, 0.9), 0 0 18px rgba(255, 159, 28, 0.45)',
                  '0 0 0 3px rgba(255, 159, 28, 1), 0 0 28px rgba(255, 61, 110, 0.55)',
                  '0 0 0 2px rgba(255, 159, 28, 0.9), 0 0 18px rgba(255, 159, 28, 0.45)',
                ],
              }
            : undefined
        }
        transition={
          clickableForPayout
            ? { repeat: Infinity, duration: 1.4, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        className={[
          'group relative flex min-w-[84px] max-w-[108px] touch-manipulation flex-col items-center rounded-xl border px-2 py-1.5 text-center transition-all sm:min-w-[106px] sm:max-w-[128px] sm:px-3 sm:py-2',
          clickableForPayout
            ? 'cursor-pointer border-[#FF9F1C] bg-[#291016]/95'
            : isPayoutMode && !isPayoutEligible
              ? 'border-[#E0AD52]/10 bg-[#180A0E]/65 opacity-35'
              : isPotHighlighted
                ? 'border-[#2EC4B6] bg-[#102624]/95 ring-2 ring-[#2EC4B6]/60 shadow-[0_0_20px_rgba(46,196,182,0.35)]'
                : isPotDimmed
                  ? 'border-[#E0AD52]/10 bg-[#180A0E]/65 opacity-35'
                  : isFolded
                    ? 'border-[#E0AD52]/15 bg-[#16090C]/80 opacity-55'
                    : isMe
                      ? 'border-[#E0AD52]/75 bg-gradient-to-b from-[#2B1218] to-[#19090D] shadow-[0_8px_22px_rgba(0,0,0,0.7)]'
                      : isWaitingOn
                        ? 'border-[#FF9F1C]/50 bg-gradient-to-b from-[#251016] to-[#17090C] shadow-[0_6px_18px_rgba(0,0,0,0.65)]'
                        : 'border-[#E0AD52]/30 bg-gradient-to-b from-[#210D12] to-[#15080B] shadow-[0_6px_18px_rgba(0,0,0,0.65)]',
          isRecentWinner ? 'winner-shimmer border-[#FF9F1C]' : '',
        ].join(' ')}
      >
        {/* Special Callout Seat Highlight with Extended Smooth Fade-Out */}
        <AnimatePresence>
          {actionHighlightTier && (
            <motion.span
              key={`hl-${actionHighlightTier}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{
                opacity: 0,
                scale: 1.06,
                transition: {
                  duration:
                    actionHighlightTier === 'allin'
                      ? 1.2
                      : actionHighlightTier === 'big'
                        ? 1.0
                        : 0.8,
                  ease: 'easeOut',
                },
              }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className={[
                'pointer-events-none absolute -inset-[3px] z-10 rounded-[14px] border-2',
                actionHighlightTier === 'allin'
                  ? 'border-[#FF3D6E] shadow-[0_0_30px_rgba(255,61,110,0.85),inset_0_0_14px_rgba(255,61,110,0.3)]'
                  : actionHighlightTier === 'big'
                    ? 'border-[#FF9F1C] shadow-[0_0_26px_rgba(255,159,28,0.75),inset_0_0_12px_rgba(255,159,28,0.25)]'
                    : 'border-[#FF9F1C]/80 shadow-[0_0_18px_rgba(255,159,28,0.45)]',
              ].join(' ')}
            />
          )}
        </AnimatePresence>
        {/* Top Row: Name + Crown + Connection */}
        <div className="flex w-full items-center justify-center gap-1">
          {player.isHost && (
            <Crown className="h-3 w-3 shrink-0 text-[#FF9F1C]" aria-label="Table Host" />
          )}
          <span
            className={`min-w-0 truncate text-[11px] font-bold tracking-tight ${
              isMe ? 'text-[#FFE2A8]' : 'text-[#FDF4E3]'
            }`}
          >
            {player.name}
          </span>
          {isMe && <span className="shrink-0 text-[10px] text-[#FF9F1C]">★</span>}
          {!player.isConnected && (
            <WifiOff
              className="h-2.5 w-2.5 shrink-0 text-amber-200/40"
              aria-label="Temporarily disconnected"
            />
          )}
        </div>

        {/* Chip Stack — Vintage Slab-Serif Display */}
        <div className="mt-0.5 font-casino-display text-sm font-bold leading-tight tracking-tight text-[#FDF4E3] sm:text-base">
          <RollingNumber value={player.stack} />
        </div>

        {/* Status + Rebuy Tag */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
          <span
            className={`rounded-full border px-1.5 py-[1px] text-[8.5px] font-bold uppercase tracking-wider ${statusPill.cls}`}
          >
            {statusPill.text}
          </span>
          {player.rebuyTotal > 0 && (
            <span
              className="rounded-full border border-[#2EC4B6]/40 bg-[#2EC4B6]/15 px-1.5 py-[1px] text-[8.5px] font-bold text-[#9DF3EB]"
              title={`Rebought ${player.rebuyTotal.toLocaleString('en-US')} chips (${player.rebuyCount}x)`}
            >
              +Rebuy
            </span>
          )}
        </div>

        {clickableForPayout && (
          <span className="mt-1 text-[9px] font-extrabold uppercase tracking-wider text-[#FF9F1C]">
            Tap Winner
          </span>
        )}
      </motion.button>
    </div>
  );
}
