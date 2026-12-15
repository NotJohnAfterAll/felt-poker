'use client';

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { Player, PlayerActionPayload, RoomState } from '@shared/types';

interface ActionDockProps {
  room: RoomState;
  myPlayer: Player | undefined;
  roomCode: string;
  playerToken: string;
  onAction: (payload: PlayerActionPayload) => void;
  onStartPayout: () => void;
  onCancelPayout: () => void;
  onUndo: () => void;
  onOpenRebuy: () => void;
}

export function ActionDock({
  room,
  myPlayer,
  roomCode,
  playerToken,
  onAction,
  onStartPayout,
  onCancelPayout,
  onUndo,
  onOpenRebuy,
}: ActionDockProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const selfUndoRemainingSec = useMemo(() => {
    if (
      !myPlayer ||
      room.selfUndoEligiblePlayerId !== myPlayer.id ||
      !room.selfUndoExpiresAt
    ) {
      return 0;
    }
    const diff = room.selfUndoExpiresAt - nowMs;
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }, [myPlayer, room.selfUndoEligiblePlayerId, room.selfUndoExpiresAt, nowMs]);

  useEffect(() => {
    if (!room.selfUndoExpiresAt || room.selfUndoEligiblePlayerId !== myPlayer?.id) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, [room.selfUndoExpiresAt, room.selfUndoEligiblePlayerId, myPlayer?.id]);

  const nonFolded = room.players.filter((p) => p.status !== 'folded');
  const activeCanBet = nonFolded.filter((p) => p.status !== 'all-in');
  const isStartingNextStreet =
    room.streetSettled && activeCanBet.length >= 2 && !room.payoutState?.isActive;

  const effectiveHighestBet = isStartingNextStreet ? 0 : room.currentHighestBet;
  const effectiveMyStreetBet = !myPlayer
    ? 0
    : isStartingNextStreet
      ? 0
      : myPlayer.streetBet;

  const stack = myPlayer?.stack ?? 0;
  const callNeeded = Math.max(0, effectiveHighestBet - effectiveMyStreetBet);
  const callActual = Math.min(callNeeded, stack);
  const maxRaise = Math.max(0, stack - callNeeded);
  const canCheck = effectiveHighestBet === effectiveMyStreetBet && stack > 0;
  const canCall = callNeeded > 0 && stack > 0;
  const canBetOrRaise =
    maxRaise >= 1 && !(room.streetSettled && activeCanBet.length <= 1);
  const canFold = nonFolded.length > 1;

  const defaultRaise = useMemo(() => {
    if (maxRaise <= 0) return 0;
    const base = room.lowBlind > 0 ? room.lowBlind : 10;
    return Math.min(maxRaise, Math.max(1, base));
  }, [maxRaise, room.lowBlind]);

  const [raiseAmount, setRaiseAmount] = useState(defaultRaise);

  useEffect(() => {
    setRaiseAmount(defaultRaise);
    if (!canBetOrRaise) {
      setDrawerOpen(false);
    }
  }, [defaultRaise, canBetOrRaise, room.handNumber, room.streetNumber]);

  if (!myPlayer) return null;

  const isHost = myPlayer.isHost;
  const isPayoutMode = Boolean(room.payoutState?.isActive);
  const isFolded = myPlayer.status === 'folded';
  const isAllIn = myPlayer.status === 'all-in';
  const showHostUndo = isHost && room.canUndo;
  const showSelfUndo = !isHost && selfUndoRemainingSec > 0 && room.canUndo;
  const isUnactedBlind =
    room.streetNumber === 1 &&
    !myPlayer.hasActedThisStreet &&
    (myPlayer.id === room.sbPlayerId || myPlayer.id === room.bbPlayerId);
  const canRebuySelf =
    stack < 10 &&
    (room.totalPot === 0 ||
      myPlayer.totalHandContribution === 0 ||
      isFolded ||
      isUnactedBlind);

  const clampRaise = (val: number) => {
    if (maxRaise <= 0) return 0;
    const rounded = Math.floor(val);
    return Math.max(1, Math.min(maxRaise, rounded));
  };

  const handleQuickAdd = (delta: number) => {
    setRaiseAmount((prev) => {
      if (prev <= 1) return clampRaise(delta);
      return clampRaise(prev + delta);
    });
  };

  const handleHalfPot = () => {
    const potBase = Math.max(2, room.totalPot + callNeeded);
    setRaiseAmount(clampRaise(Math.floor(potBase * 0.5)));
  };

  const handleFullPot = () => {
    const potBase = Math.max(1, room.totalPot + callNeeded);
    setRaiseAmount(clampRaise(potBase));
  };

  const validRaise = clampRaise(raiseAmount);
  const totalChipsOut = callNeeded + validRaise;
  const isAllInBet = totalChipsOut >= stack;
  const targetStreetBet = effectiveHighestBet + validRaise;

  const submitBet = () => {
    if (isAllInBet) {
      onAction({ roomCode, playerToken, type: 'all-in' });
    } else {
      onAction({ roomCode, playerToken, type: 'bet', targetStreetBet });
    }
    setDrawerOpen(false);
  };

  return (
    <div className="sticky bottom-0 z-40 w-full border-t border-[#E0AD52]/25 bg-gradient-to-b from-[#1A0B0F] to-[#100608] pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-3">
        {/* Compact Utility Row: Undo + Host Award Pot */}
        {(showHostUndo || showSelfUndo || (isHost && room.totalPot > 0 && !isPayoutMode)) && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {showHostUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-[#E0AD52]/30 bg-[#241015] px-3 text-xs font-bold text-[#FDF4E3] transition active:scale-95"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#FF9F1C]" />
                  <span>Undo</span>
                </button>
              )}
              {showSelfUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-[#FF9F1C]/50 bg-[#361A0D] px-3 text-xs font-bold text-[#FFE2A8] transition active:scale-95"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Undo ({selfUndoRemainingSec}s)</span>
                </button>
              )}
            </div>

            {isHost && room.totalPot > 0 && !isPayoutMode && (
              <button
                type="button"
                onClick={onStartPayout}
                className="ml-auto flex h-8 items-center gap-1.5 rounded-full border border-[#FF9F1C]/65 bg-gradient-to-r from-[#FF9F1C] to-[#E07A16] px-3.5 text-xs font-extrabold text-[#1A0904] shadow-[0_0_16px_rgba(255,159,28,0.35)] transition active:scale-95"
              >
                <Award className="h-3.5 w-3.5" />
                <span>Award Pot</span>
              </button>
            )}
          </div>
        )}

        {/* Payout Mode Bar */}
        {isPayoutMode ? (
          <div className="flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border border-[#FF9F1C]/45 bg-[#2A1109] px-4 py-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm">
              <Sparkles className="h-4 w-4 shrink-0 text-[#FF9F1C]" />
              <span className="font-bold text-[#FFE2A8]">
                {isHost
                  ? `Tap winner for ${room.payoutState?.remainingPots[0]?.label ?? 'Pot'} (${(room.payoutState?.remainingPots[0]?.amount ?? room.totalPot).toLocaleString('en-US')})`
                  : `Host awarding ${room.payoutState?.remainingPots[0]?.label ?? 'Pot'}…`}
              </span>
            </div>
            {isHost && room.payoutState?.awardedPots.length === 0 && (
              <button
                type="button"
                onClick={onCancelPayout}
                className="min-h-[40px] shrink-0 rounded-xl border border-amber-200/20 bg-black/35 px-3.5 text-xs font-bold text-[#FDF4E3] active:scale-95"
              >
                Cancel
              </button>
            )}
          </div>
        ) : isFolded || isAllIn || stack === 0 ? (
          <div className="flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border border-[#E0AD52]/20 bg-[#1E0C10] px-4 py-2">
            <span className="text-xs font-medium text-amber-100/80">
              {stack === 0 && isFolded
                ? 'Out of chips — tap Top-Up to rebuy.'
                : isAllIn
                  ? 'You are All-In this hand.'
                  : 'Folded — waiting for next hand.'}
            </span>
            {canRebuySelf && (
              <button
                type="button"
                onClick={onOpenRebuy}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#2EC4B6]/50 bg-[#113532] px-3.5 text-xs font-bold text-[#B8F7F0] transition active:scale-95"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Top-Up</span>
              </button>
            )}
          </div>
        ) : (
          /* Active Player Controls */
          <>
            <AnimatePresence>
              {drawerOpen && canBetOrRaise && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: 8 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: 8 }}
                  transition={{ duration: 0.18 }}
                  className="overflow-hidden"
                >
                  <div className="rounded-2xl border border-[#E0AD52]/35 bg-[#1F0D12] p-3 shadow-2xl">
                    {callNeeded > 0 && (
                      <div className="mb-2 flex items-center justify-between rounded-xl border border-[#2EC4B6]/30 bg-[#0F2926] px-3 py-1.5 text-[11px]">
                        <span className="text-[#B8F7F0]">
                          Auto-Call{' '}
                          <strong className="font-casino-display">
                            {callNeeded.toLocaleString('en-US')}
                          </strong>{' '}
                          + Raise{' '}
                          <strong className="font-casino-display">
                            {validRaise.toLocaleString('en-US')}
                          </strong>
                        </span>
                        <span className="font-casino-display font-bold text-[#FDF4E3]">
                          {totalChipsOut.toLocaleString('en-US')} out
                        </span>
                      </div>
                    )}

                    {/* Quick-Tap Clay Chip Presets */}
                    <div className="grid grid-cols-6 gap-1.5">
                      {[10, 25, 50].map((inc) => (
                        <button
                          key={inc}
                          type="button"
                          onClick={() => handleQuickAdd(inc)}
                          className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#E0AD52]/30 bg-[#2C1319] font-casino-display text-xs font-bold leading-none text-[#FDF4E3] transition hover:border-[#FF9F1C] active:scale-95"
                        >
                          +{inc}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleHalfPot}
                        className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#2EC4B6]/35 bg-[#102C29] text-[11px] font-bold leading-none text-[#B8F7F0] transition active:scale-95"
                      >
                        ½ Pot
                      </button>
                      <button
                        type="button"
                        onClick={handleFullPot}
                        className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#2EC4B6]/35 bg-[#102C29] text-[11px] font-bold leading-none text-[#B8F7F0] transition active:scale-95"
                      >
                        Pot
                      </button>
                      <button
                        type="button"
                        onClick={() => setRaiseAmount(maxRaise)}
                        className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#FF3D6E]/50 bg-[#3B101C] text-[11px] font-bold leading-none text-[#FFD1DD] transition active:scale-95"
                      >
                        All-In
                      </button>
                    </div>

                    {/* Slider + Aligned Exact Raise Input */}
                    <div className="mt-2.5 flex items-end gap-3">
                      <div className="flex flex-1 flex-col justify-center pb-2.5">
                        <input
                          type="range"
                          min={1}
                          max={maxRaise}
                          step={1}
                          value={validRaise}
                          onChange={(e) => setRaiseAmount(clampRaise(Number(e.target.value)))}
                          aria-label="Raise amount slider"
                          className="h-3 w-full cursor-pointer accent-[#FF9F1C]"
                        />
                      </div>
                      <div className="flex w-24 flex-col items-center">
                        <span className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-[#FFE2A8]/60">
                          {callNeeded === 0 ? 'Bet' : 'Raise By'}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={maxRaise}
                          value={raiseAmount}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              setRaiseAmount(Math.max(0, Math.min(maxRaise, Math.floor(v))));
                            }
                          }}
                          onBlur={() => setRaiseAmount(clampRaise(raiseAmount))}
                          aria-label="Raise amount input"
                          className="h-11 w-full rounded-xl border border-[#E0AD52]/35 bg-[#12070A] px-2 text-center font-casino-display text-base font-bold text-[#FDF4E3] outline-none focus:border-[#FF9F1C]"
                        />
                      </div>
                    </div>

                    {/* Confirm Bet / Raise Button */}
                    <button
                      type="button"
                      onClick={submitBet}
                      disabled={validRaise < 1}
                      className="mt-2.5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border-b-4 border-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] px-4 text-sm font-black text-[#1A0904] shadow-lg transition active:translate-y-[2px] active:border-b-2 disabled:opacity-40"
                    >
                      <span>
                        {isAllInBet
                          ? `All-In (${stack.toLocaleString('en-US')})`
                          : callNeeded === 0
                            ? `Bet ${validRaise.toLocaleString('en-US')}`
                            : `Call ${callNeeded.toLocaleString('en-US')} + Raise ${validRaise.toLocaleString('en-US')} (${totalChipsOut.toLocaleString('en-US')})`}
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Chunky Tactile Casino Push-Buttons */}
            <div className="grid grid-cols-3 gap-2">
              {/* Ruby Fold */}
              <button
                type="button"
                disabled={!canFold}
                onClick={() => onAction({ roomCode, playerToken, type: 'fold' })}
                className="flex min-h-[52px] items-center justify-center rounded-2xl border border-[#FF3D6E]/40 border-b-4 border-b-[#691328] bg-gradient-to-b from-[#4B1221] to-[#320B15] px-3 text-sm font-extrabold text-[#FFD6E0] transition active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-35"
              >
                Fold
              </button>

              {/* Vegas Teal Check or Call */}
              {canCheck ? (
                <button
                  type="button"
                  onClick={() => onAction({ roomCode, playerToken, type: 'check' })}
                  className="flex min-h-[52px] items-center justify-center rounded-2xl border border-[#2EC4B6]/50 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#17786F] to-[#115952] px-3 text-sm font-extrabold text-[#E8FFFC] transition active:translate-y-[2px] active:border-b-2"
                >
                  Check
                </button>
              ) : canCall ? (
                <button
                  type="button"
                  onClick={() => onAction({ roomCode, playerToken, type: 'call' })}
                  className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-[#2EC4B6]/55 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#198278] to-[#115E56] px-2 leading-none text-[#E8FFFC] transition active:translate-y-[2px] active:border-b-2"
                >
                  <span className="text-[10.5px] font-bold uppercase leading-none tracking-wider">
                    {callActual >= stack ? 'Call All-In' : 'Call'}
                  </span>
                  <span className="font-casino-display text-sm font-extrabold leading-none">
                    {callActual.toLocaleString('en-US')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[52px] items-center justify-center rounded-2xl border border-amber-200/10 bg-[#1B0C10] px-3 text-xs font-semibold text-amber-100/35"
                >
                  Matched
                </button>
              )}

              {/* Neon-Amber Bet / Raise */}
              {canBetOrRaise ? (
                <button
                  type="button"
                  onClick={() => setDrawerOpen((o) => !o)}
                  className={[
                    'flex min-h-[52px] items-center justify-center gap-1 rounded-2xl border border-b-4 px-3 text-sm font-black transition active:translate-y-[2px] active:border-b-2',
                    drawerOpen
                      ? 'border-[#FFE2A8] border-b-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] text-[#1A0904]'
                      : 'border-[#FF9F1C]/60 border-b-[#6E3C06] bg-gradient-to-b from-[#4F290C] to-[#361A07] text-[#FFE2A8]',
                  ].join(' ')}
                >
                  <span>{effectiveHighestBet === 0 ? 'Bet' : 'Raise'}</span>
                  {drawerOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[52px] items-center justify-center rounded-2xl border border-amber-200/10 bg-[#1B0C10] px-3 text-xs font-semibold text-amber-100/35"
                >
                  Maxed
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
