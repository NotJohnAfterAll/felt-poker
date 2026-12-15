'use client';

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, Crown, RotateCcw, X } from 'lucide-react';
import type { RoomState } from '@shared/types';

interface TableSettingsModalProps {
  open: boolean;
  room: RoomState;
  isHost: boolean;
  onClose: () => void;
  onSaveSettings: (settings: {
    orderedPlayerIds?: string[];
    dealerPlayerId?: string;
    lowBlind?: number;
  }) => void;
  onResetBlinds: () => void;
}

const BLIND_PRESETS = [5, 10, 25, 50, 100];

export function TableSettingsModal({
  open,
  room,
  isHost,
  onClose,
  onSaveSettings,
  onResetBlinds,
}: TableSettingsModalProps) {
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [dealerId, setDealerId] = useState<string | null>(null);
  const [lowBlindInput, setLowBlindInput] = useState<string>('10');

  useEffect(() => {
    if (!open) return;
    const sorted = [...room.players].sort((a, b) => a.seatIndex - b.seatIndex);
    setOrderedIds(sorted.map((p) => p.id));
    setDealerId(room.dealerPlayerId ?? sorted[0]?.id ?? null);
    setLowBlindInput(String(room.pendingLowBlind ?? room.lowBlind));
  }, [open, room.players, room.dealerPlayerId, room.lowBlind, room.pendingLowBlind]);

  const playerMap = useMemo(() => {
    return new Map(room.players.map((p) => [p.id, p]));
  }, [room.players]);

  const previewRoles = useMemo(() => {
    const eligibleIds = orderedIds.filter((id) => {
      const p = playerMap.get(id);
      return p && (p.stack > 0 || p.totalHandContribution > 0);
    });
    if (eligibleIds.length < 2) {
      return { sbId: null, bbId: null };
    }
    let dIdx = dealerId ? eligibleIds.indexOf(dealerId) : 0;
    if (dIdx === -1) dIdx = 0;
    if (eligibleIds.length === 2) {
      return { sbId: eligibleIds[dIdx], bbId: eligibleIds[(dIdx + 1) % 2] };
    }
    return {
      sbId: eligibleIds[(dIdx + 1) % eligibleIds.length],
      bbId: eligibleIds[(dIdx + 2) % eligibleIds.length],
    };
  }, [orderedIds, dealerId, playerMap]);

  if (!open) return null;

  const parsedLowBlind = Math.max(0, Math.floor(Number(lowBlindInput) || 0));
  const preHand = room.totalPot === 0 && !room.blindsPosted && !room.payoutState?.isActive;
  const canReturnBlinds =
    isHost &&
    room.blindsPosted &&
    !room.payoutState?.isActive &&
    room.streetNumber === 1 &&
    room.committedPot === 0 &&
    !room.players.some((p) => p.hasActedThisStreet);

  const movePlayer = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= orderedIds.length) return;
    const copy = [...orderedIds];
    const [item] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, item);
    setOrderedIds(copy);
  };

  const handleSave = () => {
    onSaveSettings({
      orderedPlayerIds: orderedIds,
      dealerPlayerId: dealerId ?? undefined,
      lowBlind: parsedLowBlind,
    });
    onClose();
  };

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
          initial={{ y: 28, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 28, opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl border border-[#E0AD52]/35 bg-gradient-to-b from-[#230E13] to-[#15080B] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-[#E0AD52]/20 pb-3">
            <div>
              <h2 className="font-casino-display text-lg font-black tracking-wide text-[#FDF4E3]">
                Seats &amp; Blinds
              </h2>
              <p className="mt-0.5 text-xs text-[#FFE2A8]/65">
                {isHost
                  ? 'Set clockwise table order, Dealer, and Low Blind.'
                  : 'Current clockwise seating and blind levels.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E0AD52]/25 bg-[#12070A] text-[#FFE2A8]/75 transition hover:text-[#FDF4E3] active:scale-95"
              aria-label="Close settings"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-0.5">
            {/* Blinds Section */}
            <div className="rounded-2xl border border-[#E0AD52]/25 bg-[#100608] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                  Blinds (Low / High)
                </span>
                <span className="font-casino-display text-sm font-extrabold text-[#FF9F1C]">
                  {parsedLowBlind.toLocaleString('en-US')} /{' '}
                  {(parsedLowBlind * 2).toLocaleString('en-US')}
                </span>
              </div>

              {isHost ? (
                <>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {BLIND_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setLowBlindInput(String(amt))}
                        className={[
                          'h-10 rounded-xl border font-casino-display text-xs font-bold transition active:scale-95',
                          parsedLowBlind === amt
                            ? 'border-[#FF9F1C] bg-[#461A0E] text-[#FFE2A8] ring-1 ring-[#FF9F1C]/45'
                            : 'border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3]/80 hover:border-[#E0AD52]/50',
                        ].join(' ')}
                      >
                        {amt}
                      </button>
                    ))}
                  </div>

                  {/* Symmetric 2-Column Low Blind Input + High Blind Readout */}
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <label className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#FFE2A8]/60">
                        Low Blind (SB)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={1000000}
                        value={lowBlindInput}
                        onChange={(e) => setLowBlindInput(e.target.value)}
                        className="h-11 w-full rounded-xl border border-[#E0AD52]/30 bg-[#1B0B0F] px-3 text-center font-casino-display text-base font-bold text-[#FDF4E3] outline-none transition focus:border-[#FF9F1C]"
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#FFE2A8]/60">
                        High Blind (2×)
                      </span>
                      <div className="flex h-11 w-full items-center justify-center rounded-xl border border-[#E0AD52]/15 bg-[#16090C] px-3 font-casino-display text-base font-bold text-[#FFE2A8]/85">
                        {(parsedLowBlind * 2).toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>

                  <p className="mt-2.5 text-[11px] leading-snug text-[#FFE2A8]/60">
                    {preHand
                      ? 'Applies immediately before blinds post.'
                      : canReturnBlinds
                        ? 'Seat/Dealer edits move active SB/BB immediately. Blind changes apply next payout.'
                        : 'Changes take effect automatically from the next payout.'}
                  </p>

                  {canReturnBlinds && (
                    <div className="mt-3 rounded-xl border border-[#2EC4B6]/35 bg-[#0D2421] p-2.5">
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold text-[#B8F7F0]">
                            Pre-Action Blinds Posted
                          </p>
                          <p className="text-[10.5px] leading-snug text-[#FFE2A8]/70">
                            Return SB/BB to stacks and add rebought players to this hand.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onResetBlinds();
                            onClose();
                          }}
                          className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#2EC4B6]/55 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#198278] to-[#115E56] px-3 text-xs font-black text-[#E8FFFC] transition active:translate-y-[2px] active:border-b-2"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Return Blinds</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-2 flex items-center justify-between text-xs text-[#FFE2A8]/75">
                  <span>
                    Active: {room.lowBlind.toLocaleString('en-US')} /{' '}
                    {(room.lowBlind * 2).toLocaleString('en-US')}
                  </span>
                  {room.pendingLowBlind !== null && (
                    <span className="font-semibold text-[#FF9F1C]">
                      Next: {room.pendingLowBlind.toLocaleString('en-US')}/
                      {(room.pendingLowBlind * 2).toLocaleString('en-US')}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Clockwise Seat Order + Dealer Selection */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                Clockwise Seat Order
              </p>
              <div className="space-y-1.5">
                {orderedIds.map((id, idx) => {
                  const p = playerMap.get(id);
                  if (!p) return null;
                  const isD = dealerId === id;
                  const isSB = previewRoles.sbId === id;
                  const isBB = previewRoles.bbId === id;

                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[#E0AD52]/25 bg-[#100608] px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="w-4 shrink-0 text-right font-casino-display text-xs font-bold text-[#E0AD52]/65">
                          {idx + 1}.
                        </span>
                        {p.isHost && (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#FDF4E3]">
                          {p.name}
                        </span>
                        {(isD || isSB || isBB) && (
                          <div className="flex shrink-0 items-center gap-1">
                            {isD && (
                              <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#C9973E] bg-[#FDF4E3] px-1 text-[9px] font-black text-[#4B0E1B]">
                                D
                              </span>
                            )}
                            {isSB && (
                              <span className="flex h-4 items-center justify-center rounded-full bg-[#2EC4B6] px-1.5 text-[8.5px] font-black text-[#0B1C1A]">
                                SB
                              </span>
                            )}
                            {isBB && (
                              <span className="flex h-4 items-center justify-center rounded-full bg-[#FF9F1C] px-1.5 text-[8.5px] font-black text-[#1A0B05]">
                                BB
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {isHost && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDealerId(id)}
                            className={[
                              'h-9 rounded-xl border px-2.5 text-[11px] font-extrabold transition active:scale-95',
                              isD
                                ? 'border-[#FFE2A8] bg-[#FF9F1C] text-[#1A0904]'
                                : 'border-[#E0AD52]/25 bg-[#241015] text-[#FFE2A8]/80 hover:border-[#FF9F1C]/60',
                            ].join(' ')}
                          >
                            Set D
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePlayer(idx, -1)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3] transition disabled:opacity-30 active:scale-95"
                            aria-label={`Move ${p.name} up`}
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedIds.length - 1}
                            onClick={() => movePlayer(idx, 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3] transition disabled:opacity-30 active:scale-95"
                            aria-label={`Move ${p.name} down`}
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {isHost && (
            <button
              type="button"
              onClick={handleSave}
              className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[#FFE2A8]/40 border-b-4 border-b-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] text-sm font-black text-[#1A0904] shadow-lg transition active:translate-y-[2px] active:border-b-2"
            >
              <Check className="h-4 w-4" />
              <span>Save Table Setup</span>
            </button>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
