'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Plus, Sparkles, Users } from 'lucide-react';
import { getSocket } from '@/lib/socket';
import {
  getLastRoomCode,
  getRoomToken,
  getSavedDisplayName,
  saveDisplayName,
  saveRoomSession,
} from '@/lib/storage';
import { PokerChipIcon } from '@/components/PokerChipIcon';
import { HolidaySnow } from '@/components/HolidaySnow';

const STACK_PRESETS = [500, 1000, 2500, 5000] as const;

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [displayName, setDisplayName] = useState('');
  const [stackPreset, setStackPreset] = useState<number | 'custom'>(1000);
  const [customStack, setCustomStack] = useState('1500');
  const [roomCode, setRoomCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentRoom, setRecentRoom] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(getSavedDisplayName());
    setRecentRoom(getLastRoomCode());
  }, []);

  const warmSocket = () => {
    getSocket();
  };

  const effectiveStartingStack =
    stackPreset === 'custom' ? Math.floor(Number(customStack)) : stackPreset;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('Enter your display name.');
      return;
    }
    if (!Number.isFinite(effectiveStartingStack) || effectiveStartingStack < 10) {
      setError('Starting stack must be at least 10.');
      return;
    }

    setSubmitting(true);
    saveDisplayName(trimmed);
    const socket = getSocket();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setSubmitting(false);
      setError('Server connection timed out. Make sure the FeltPoker server is running.');
    }, 6000);

    socket.emit(
      'room:create',
      { displayName: trimmed, startingStack: effectiveStartingStack },
      (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setSubmitting(false);
        if (!res.ok || !res.roomCode || !res.playerToken) {
          setError(res.error ?? 'Unable to create table.');
          return;
        }
        saveRoomSession(res.roomCode, res.playerToken, trimmed);
        router.push(`/room/${res.roomCode}`);
      }
    );
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const trimmedName = displayName.trim();
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 4) {
      setError('Enter the 4-character room code.');
      return;
    }
    if (!trimmedName) {
      setError('Enter your display name.');
      return;
    }

    setSubmitting(true);
    saveDisplayName(trimmedName);
    const socket = getSocket();
    const existingToken = getRoomToken(code) ?? undefined;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setSubmitting(false);
      setError('Server connection timed out. Make sure the FeltPoker server is running.');
    }, 6000);

    socket.emit(
      'room:join',
      { roomCode: code, displayName: trimmedName, playerToken: existingToken },
      (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setSubmitting(false);
        if (!res.ok || !res.roomCode || !res.playerToken) {
          setError(res.error ?? 'Unable to join table.');
          return;
        }
        saveRoomSession(res.roomCode, res.playerToken, trimmedName);
        router.push(`/room/${res.roomCode}`);
      }
    );
  };

  return (
    <main className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-4 py-8">
      {/* Warm Holiday Vegas Lounge Lamp & Pine Glows (pure CSS radial-gradient, no expensive blur filter) */}
      <HolidaySnow />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
        style={{
          background:
            'radial-gradient(ellipse 70% 60% at 50% 0%, rgba(20, 89, 62, 0.35) 0%, transparent 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[280px]"
        style={{
          background:
            'radial-gradient(ellipse 65% 60% at 50% 100%, rgba(201, 42, 66, 0.22) 0%, transparent 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-7 text-center">
          <div className="marquee-box mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl">
            <PokerChipIcon variant="crimson" size={30} />
          </div>
          <h1
            className="font-casino-display text-4xl font-black tracking-wide text-[#FDF4E3]"
            style={{ textShadow: '0 2px 12px rgba(255, 159, 28, 0.35)' }}
          >
            STARDUST
          </h1>
          <p className="mt-1 text-xs font-bold uppercase tracking-[0.22em] text-[#FF9F1C]">
            ❄ Holiday Poker Lounge ❄
          </p>
        </div>

        {/* Rejoin Banner */}
        {recentRoom && (
          <button
            type="button"
            onClick={() => router.push(`/room/${recentRoom}`)}
            className="mb-4 flex w-full items-center justify-between rounded-2xl border border-[#2EC4B6]/45 bg-gradient-to-r from-[#102E2B] to-[#0B1F1D] px-4 py-3 text-left shadow-lg transition active:scale-[0.99]"
          >
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#2EC4B6]">
                Active Seat Found
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-[#FDF4E3]">
                Rejoin Table{' '}
                <span className="font-casino-display tracking-wider text-[#FFE2A8]">
                  {recentRoom}
                </span>
              </p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-[#2EC4B6]" />
          </button>
        )}

        {/* Main Velvet & Walnut Card */}
        <div
          onPointerDown={warmSocket}
          className="rounded-3xl border border-[#E0AD52]/30 bg-gradient-to-b from-[#210D12] to-[#15080B] p-5 shadow-2xl sm:p-6"
        >
          {/* Action Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E0AD52]/20 bg-[#100608] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
              }}
              className={[
                'flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition',
                mode === 'create'
                  ? 'bg-[#460D19] text-[#FFE2A8] shadow-inner ring-1 ring-[#FF9F1C]/45'
                  : 'text-amber-100/50 hover:text-amber-100',
              ].join(' ')}
            >
              <Plus className="h-3.5 w-3.5" />
              Create Table
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={[
                'flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition',
                mode === 'join'
                  ? 'bg-[#460D19] text-[#FFE2A8] shadow-inner ring-1 ring-[#FF9F1C]/45'
                  : 'text-amber-100/50 hover:text-amber-100',
              ].join(' ')}
            >
              <Users className="h-3.5 w-3.5" />
              Join Table
            </button>
          </div>

          {mode === 'create' ? (
            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Alex"
                  autoComplete="nickname"
                  className="h-12 w-full rounded-2xl border border-[#E0AD52]/30 bg-[#100608] px-4 text-base font-semibold text-[#FDF4E3] placeholder-[#FFE2A8]/30 outline-none transition focus:border-[#FF9F1C]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                  Starting Stack
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {STACK_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setStackPreset(amt)}
                      className={[
                        'flex h-11 items-center justify-center rounded-xl border px-1 font-casino-display text-[11px] font-bold leading-none transition active:scale-95 sm:text-xs',
                        stackPreset === amt
                          ? 'border-[#FF9F1C] bg-[#461A0E] text-[#FFE2A8] ring-1 ring-[#FF9F1C]/45'
                          : 'border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3]/80 hover:border-[#E0AD52]/50',
                      ].join(' ')}
                    >
                      {amt.toLocaleString('en-US')}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setStackPreset('custom')}
                    className={[
                      'flex h-11 items-center justify-center rounded-xl border px-1 text-[11px] font-bold leading-none transition active:scale-95 sm:text-xs',
                      stackPreset === 'custom'
                        ? 'border-[#FF9F1C] bg-[#461A0E] text-[#FFE2A8] ring-1 ring-[#FF9F1C]/45'
                        : 'border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3]/80 hover:border-[#E0AD52]/50',
                    ].join(' ')}
                  >
                    Custom
                  </button>
                </div>

                {stackPreset === 'custom' && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min={10}
                    max={1000000}
                    value={customStack}
                    onChange={(e) => setCustomStack(e.target.value)}
                    placeholder="Enter stack size"
                    className="mt-2 h-12 w-full rounded-xl border border-[#E0AD52]/30 bg-[#100608] px-4 text-center font-casino-display text-base font-bold text-[#FDF4E3] placeholder-[#FFE2A8]/30 outline-none focus:border-[#FF9F1C]"
                  />
                )}
              </div>

              {error && (
                <p className="rounded-xl border border-[#FF3D6E]/45 bg-[#320B15] px-3 py-2 text-xs font-semibold text-[#FFD6E0]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[#FFE2A8]/40 border-b-4 border-b-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] text-sm font-black text-[#1A0904] shadow-lg transition active:translate-y-[2px] active:border-b-2 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                <span>{submitting ? 'Creating Table…' : 'Open Table'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                  Room Code
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="ABCD"
                  autoCapitalize="characters"
                  className="h-12 w-full rounded-2xl border border-[#E0AD52]/30 bg-[#100608] pl-[calc(1rem+0.35em)] pr-4 text-center font-casino-display text-lg font-black uppercase tracking-[0.35em] text-[#FFE2A8] placeholder-[#FFE2A8]/25 outline-none transition focus:border-[#FF9F1C]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#FFE2A8]/70">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Sam"
                  autoComplete="nickname"
                  className="h-12 w-full rounded-2xl border border-[#E0AD52]/30 bg-[#100608] px-4 text-base font-semibold text-[#FDF4E3] placeholder-[#FFE2A8]/30 outline-none transition focus:border-[#FF9F1C]"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-[#FF3D6E]/45 bg-[#320B15] px-3 py-2 text-xs font-semibold text-[#FFD6E0]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[#2EC4B6]/55 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#198278] to-[#115E56] text-sm font-black text-[#E8FFFC] shadow-lg transition active:translate-y-[2px] active:border-b-2 disabled:opacity-50"
              >
                <span>{submitting ? 'Joining…' : 'Join Table'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
