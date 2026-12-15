'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Crown, PlusCircle, UserX, X } from 'lucide-react';
import type { Player, RoomState } from '@shared/types';

interface SeatMenuModalProps {
  player: Player | null;
  room: RoomState;
  isMeHost: boolean;
  myPlayerId: string | null;
  onClose: () => void;
  onRebuy: (targetPlayerId: string, amount: number) => void;
  onKick: (targetPlayerId: string) => void;
}

export function SeatMenuModal({
  player,
  room,
  isMeHost,
  myPlayerId,
  onClose,
  onRebuy,
  onKick,
}: SeatMenuModalProps) {
  const [customAmount, setCustomAmount] = useState(() => String(room.startingStack));

  if (!player) return null;

  const isMe = player.id === myPlayerId;
  const canManageRebuy = (isMeHost || isMe) && player.stack < 10;
  const isUnactedBlind =
    room.streetNumber === 1 &&
    !player.hasActedThisStreet &&
    (player.id === room.sbPlayerId || player.id === room.bbPlayerId);
  const rebuyAllowedNow =
    (room.totalPot === 0 ||
      player.totalHandContribution === 0 ||
      player.status === 'folded' ||
      isUnactedBlind) &&
    !room.payoutState?.isActive;
  const canKick = isMeHost && !isMe && player.totalHandContribution === 0;

  const presets = Array.from(
    new Set([
      Math.max(100, Math.round(room.startingStack * 0.5)),
      room.startingStack,
    ])
  ).sort((a, b) => a - b);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4"
      >
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-t-3xl border border-[#E0AD52]/35 bg-gradient-to-b from-[#230E13] to-[#15080B] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-[#E0AD52]/20 pb-3.5">
            <div>
              <div className="flex items-center gap-1.5">
                {player.isHost && <Crown className="h-4 w-4 text-[#FF9F1C]" />}
                <h3 className="font-casino-display text-lg font-black text-[#FDF4E3]">
                  {player.name}
                  {isMe ? ' (You)' : ''}
                </h3>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#FFE2A8]/70">
                  Stack:{' '}
                  <strong className="font-casino-display text-[#FDF4E3]">
                    {player.stack.toLocaleString('en-US')}
                  </strong>
                </span>
                {player.rebuyTotal > 0 && (
                  <span className="rounded-full border border-[#2EC4B6]/35 bg-[#102C29] px-2 py-0.5 text-[10px] font-bold text-[#9DF3EB]">
                    Rebought +{player.rebuyTotal.toLocaleString('en-US')} ({player.rebuyCount}×)
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0AD52]/25 bg-[#12070A] text-[#FFE2A8]/75 transition hover:text-[#FDF4E3] active:scale-95"
              aria-label="Close seat menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {canManageRebuy && (
            <div className="mt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                Top-Up / Rebuy
              </p>
              {!rebuyAllowedNow ? (
                <p className="mt-2 rounded-xl border border-[#E0AD52]/20 bg-[#100608] px-3 py-2.5 text-xs text-[#FFE2A8]/70">
                  Top-ups open between hands, before acting on blinds, or while folded.
                </p>
              ) : (
                <div className="mt-2.5 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    {presets.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          onRebuy(player.id, amt);
                          onClose();
                        }}
                        className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#2EC4B6]/40 bg-[#102C29] font-casino-display text-xs font-bold text-[#B8F7F0] transition hover:border-[#2EC4B6] active:scale-95"
                      >
                        <PlusCircle className="h-3.5 w-3.5 text-[#2EC4B6]" />
                        <span>+{amt.toLocaleString('en-US')}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1000000}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder="Custom chips"
                      aria-label="Custom rebuy amount"
                      className="h-12 flex-1 rounded-xl border border-[#E0AD52]/30 bg-[#100608] px-3 text-center font-casino-display text-base font-bold text-[#FDF4E3] placeholder-[#FFE2A8]/30 outline-none transition focus:border-[#FF9F1C]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const amt = Math.floor(Number(customAmount));
                        if (Number.isFinite(amt) && amt > 0) {
                          onRebuy(player.id, amt);
                          onClose();
                        }
                      }}
                      className="h-12 min-w-[84px] rounded-xl border border-[#2EC4B6]/55 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#198278] to-[#115E56] px-5 text-sm font-black text-[#E8FFFC] transition active:translate-y-[2px] active:border-b-2"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isMeHost && !isMe && (
            <div className="mt-4 border-t border-[#E0AD52]/20 pt-4">
              <button
                type="button"
                disabled={!canKick}
                onClick={() => {
                  onKick(player.id);
                  onClose();
                }}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#FF3D6E]/40 border-b-4 border-b-[#691328] bg-gradient-to-b from-[#4B1221] to-[#320B15] text-xs font-extrabold text-[#FFD6E0] transition active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <UserX className="h-4 w-4" />
                <span>
                  {canKick
                    ? 'Remove Player from Table'
                    : 'Cannot remove while chips are in pot'}
                </span>
              </button>
            </div>
          )}

          {!canManageRebuy && !(isMeHost && !isMe) && (
            <p className="mt-4 rounded-xl border border-[#E0AD52]/20 bg-[#100608] px-3 py-2.5 text-center text-xs text-[#FFE2A8]/65">
              Rebuy unlocks only when stack drops below 10 chips.
            </p>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
