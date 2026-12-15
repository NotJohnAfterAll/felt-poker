'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  SunDim,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Player, PlayerActionPayload, RoomState } from '@shared/types';
import { getSocket } from '@/lib/socket';
import {
  clearRoomToken,
  getRoomToken,
  getSavedDisplayName,
  getSavedKeepAwake,
  getSavedMuted,
  saveDisplayName,
  saveRoomSession,
  setSavedKeepAwake,
  setSavedMuted,
} from '@/lib/storage';
import { playBigBetImpact, playCheckTap, playChipClack, playPayoutChime } from '@/lib/sound';
import { PokerTable } from '@/components/PokerTable';
import { ActionDock } from '@/components/ActionDock';
import { QrInvitePopover } from '@/components/QrInvitePopover';
import { SeatMenuModal } from '@/components/SeatMenuModal';
import { TableSettingsModal } from '@/components/TableSettingsModal';
import { PokerChipIcon } from '@/components/PokerChipIcon';
import { HolidaySnow } from '@/components/HolidaySnow';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = (params.code ?? '').toString().trim().toUpperCase();

  const [room, setRoom] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [playerToken, setPlayerToken] = useState<string | null>(null);
  const [needsJoinForm, setNeedsJoinForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joinName, setJoinName] = useState('');
  const [submittingJoin, setSubmittingJoin] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [selectedSeat, setSelectedSeat] = useState<Player | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  const [keepAwake, setKeepAwake] = useState(true);
  const [wakeSupported, setWakeSupported] = useState(false);
  const [isConnected, setIsConnected] = useState(true);

  const lastAudioActionIdRef = useRef<string | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setErrorBanner(msg);
    setTimeout(() => {
      setErrorBanner((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    setMuted(getSavedMuted());
    setKeepAwake(getSavedKeepAwake());
    setJoinName(getSavedDisplayName());
    setWakeSupported(typeof navigator !== 'undefined' && 'wakeLock' in navigator);
  }, []);

  // Screen Wake Lock: keep phone display awake while seated (re-acquires on app return)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

    const releaseWakeLock = () => {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };

    const requestWakeLock = async () => {
      if (!keepAwake || !room || document.visibilityState !== 'visible') return;
      try {
        if (wakeLockRef.current) return;
        const sentinel = await navigator.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (wakeLockRef.current === sentinel) {
            wakeLockRef.current = null;
          }
        });
      } catch {
        // Browser or low-power mode denied wake lock; non-fatal
      }
    };

    if (keepAwake && room) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    const handleVisibilityForWake = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      } else {
        wakeLockRef.current = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityForWake);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityForWake);
      releaseWakeLock();
    };
  }, [keepAwake, room]);

  const attemptReconnect = useCallback(
    (token: string, forceSocketResetOnTimeout = false) => {
      const socket = getSocket();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }

      let settled = false;
      reconnectTimerRef.current = setTimeout(() => {
        if (settled) return;
        settled = true;
        setLoading(false);
        if (forceSocketResetOnTimeout) {
          // Ghost socket detected after sleep/backgrounding — reset transport cleanly
          setIsConnected(false);
          socket.disconnect().connect();
        }
      }, 2500);

      socket.emit('room:reconnect', { roomCode, playerToken: token }, (res) => {
        if (settled) return;
        settled = true;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        setLoading(false);
        setIsConnected(true);

        if (res.ok && res.state && res.playerId && res.playerToken) {
          setRoom(res.state);
          setPlayerId(res.playerId);
          setPlayerToken(res.playerToken);
          setNeedsJoinForm(false);
          setFatalError(null);
        } else {
          // Only clear token when server explicitly confirms seat/room no longer exists
          clearRoomToken(roomCode);
          setPlayerToken(null);
          setPlayerId(null);
          setNeedsJoinForm(true);
          if (res.error && res.error.includes('no longer exists')) {
            setFatalError(res.error);
          }
        }
      });
    },
    [roomCode]
  );

  useEffect(() => {
    if (!roomCode) return;
    const socket = getSocket();

    const handleState = (nextState: RoomState) => {
      if (nextState.code !== roomCode) return;
      setRoom(nextState);

      const action = nextState.lastAction;
      if (action && action.id !== lastAudioActionIdRef.current) {
        lastAudioActionIdRef.current = action.id;
        if (
          action.type === 'bet' ||
          action.type === 'raise' ||
          action.type === 'call' ||
          action.type === 'all-in'
        ) {
          const amt = action.amount ?? 0;
          const bb = Math.max(1, nextState.lowBlind * 2);
          const potBefore = Math.max(1, nextState.totalPot - amt);
          const isBig = amt / bb >= 10 || amt / potBefore >= 0.85;
          if (action.type === 'all-in' || isBig) {
            playBigBetImpact(mutedRef.current, action.type === 'all-in');
          } else {
            playChipClack(mutedRef.current, action.type === 'raise');
          }
        } else if (action.type === 'blinds') {
          playChipClack(mutedRef.current, true);
        } else if (action.type === 'check') {
          playCheckTap(mutedRef.current);
        } else if (action.type === 'award') {
          playPayoutChime(mutedRef.current);
        }
      }
    };

    const handleKicked = (payload: { roomCode: string; reason: string }) => {
      if (payload.roomCode !== roomCode) return;
      clearRoomToken(roomCode);
      setRoom(null);
      setFatalError(payload.reason);
    };

    const handleConnect = () => {
      setIsConnected(true);
      const token = getRoomToken(roomCode);
      if (token) {
        attemptReconnect(token);
      } else {
        setLoading(false);
        setNeedsJoinForm(true);
      }
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleConnectError = () => {
      setIsConnected(false);
      setLoading(false);
    };

    // Instant wake-up sync when returning from screen lock or another app
    const syncOnResume = () => {
      if (document.visibilityState === 'hidden') return;
      const token = getRoomToken(roomCode);
      if (socket.connected) {
        if (token) {
          attemptReconnect(token, true);
        }
      } else {
        socket.connect();
      }
    };

    socket.on('room:state', handleState);
    socket.on('room:kicked', handleKicked);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    document.addEventListener('visibilitychange', syncOnResume);
    window.addEventListener('pageshow', syncOnResume);
    window.addEventListener('focus', syncOnResume);
    window.addEventListener('online', syncOnResume);

    if (socket.connected) {
      handleConnect();
    } else if (!getRoomToken(roomCode)) {
      // No saved seat token: show Take a Seat immediately instead of waiting on socket handshake
      setLoading(false);
      setNeedsJoinForm(true);
    }

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      socket.off('room:state', handleState);
      socket.off('room:kicked', handleKicked);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      document.removeEventListener('visibilitychange', syncOnResume);
      window.removeEventListener('pageshow', syncOnResume);
      window.removeEventListener('focus', syncOnResume);
      window.removeEventListener('online', syncOnResume);
    };
  }, [roomCode, attemptReconnect]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = joinName.trim();
    if (!trimmed) {
      showToast('Enter your display name.');
      return;
    }
    setSubmittingJoin(true);
    saveDisplayName(trimmed);
    const socket = getSocket();
    const existingToken = getRoomToken(roomCode) ?? undefined;
    socket.emit(
      'room:join',
      { roomCode, displayName: trimmed, playerToken: existingToken },
      (res) => {
        setSubmittingJoin(false);
        if (!res.ok || !res.state || !res.playerId || !res.playerToken) {
          showToast(res.error ?? 'Unable to join room.');
          return;
        }
        saveRoomSession(roomCode, res.playerToken, trimmed);
        setRoom(res.state);
        setPlayerId(res.playerId);
        setPlayerToken(res.playerToken);
        setNeedsJoinForm(false);
        setFatalError(null);
      }
    );
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSavedMuted(next);
    if (!next) {
      playChipClack(false, false);
    }
  };

  const toggleKeepAwake = () => {
    const next = !keepAwake;
    setKeepAwake(next);
    setSavedKeepAwake(next);
    showToast(next ? 'Screen will stay awake at table' : 'Screen auto-lock allowed');
  };

  const handleForceReconnect = () => {
    const socket = getSocket();
    const token = getRoomToken(roomCode);
    if (socket.connected && token) {
      attemptReconnect(token, true);
    } else {
      socket.disconnect().connect();
    }
  };

  const handleAction = (payload: PlayerActionPayload) => {
    getSocket().emit('game:action', payload, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleCollectBets = () => {
    if (!playerToken) return;
    getSocket().emit('game:collect', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handlePostBlinds = () => {
    if (!playerToken) return;
    getSocket().emit('game:post-blinds', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleResetBlinds = () => {
    if (!playerToken) return;
    getSocket().emit('game:reset-blinds', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleSaveSettings = (settings: {
    orderedPlayerIds?: string[];
    dealerPlayerId?: string;
    lowBlind?: number;
  }) => {
    if (!playerToken) return;
    getSocket().emit(
      'game:settings',
      { roomCode, playerToken, ...settings },
      (res) => {
        if (!res.ok && res.error) showToast(res.error);
      }
    );
  };

  const handleStartPayout = () => {
    if (!playerToken) return;
    getSocket().emit('game:payout:start', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleCancelPayout = () => {
    if (!playerToken) return;
    getSocket().emit('game:payout:cancel', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleAwardWinner = (winnerId: string) => {
    if (!playerToken) return;
    getSocket().emit('game:payout:award', { roomCode, playerToken, winnerId }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleUndo = () => {
    if (!playerToken) return;
    getSocket().emit('game:undo', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) showToast(res.error);
    });
  };

  const handleRebuy = (targetPlayerId: string, amount: number) => {
    if (!playerToken) return;
    getSocket().emit(
      'game:rebuy',
      { roomCode, playerToken, targetPlayerId, amount },
      (res) => {
        if (!res.ok && res.error) showToast(res.error);
      }
    );
  };

  const handleKick = (targetPlayerId: string) => {
    if (!playerToken) return;
    getSocket().emit(
      'game:kick',
      { roomCode, playerToken, targetPlayerId },
      (res) => {
        if (!res.ok && res.error) showToast(res.error);
      }
    );
  };

  const handleLeave = () => {
    if (!playerToken) {
      router.push('/');
      return;
    }
    getSocket().emit('room:leave', { roomCode, playerToken }, (res) => {
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      clearRoomToken(roomCode);
      router.push('/');
    });
  };

  if (fatalError) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#12080A] px-4 text-center">
        <div className="w-full max-w-sm rounded-3xl border border-[#E0AD52]/30 bg-gradient-to-b from-[#230E13] to-[#15080B] p-6 shadow-2xl">
          <p className="text-sm font-bold text-[#FFD6E0]">{fatalError}</p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-[#FFE2A8]/40 border-b-4 border-b-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] px-5 text-xs font-black text-[#1A0904]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Lobby
          </Link>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[#12080A]">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FFE2A8]/80">
          <PokerChipIcon variant="gold" size={22} className="animate-spin" />
          <span>Connecting to Table {roomCode}…</span>
        </div>
      </main>
    );
  }

  if (needsJoinForm || !room || !playerToken) {
    return (
      <main className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#12080A] px-4">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 65% 60% at 50% 0%, rgba(122, 22, 44, 0.35) 0%, transparent 100%)',
          }}
        />
        <div className="relative z-10 w-full max-w-sm rounded-3xl border border-[#E0AD52]/30 bg-gradient-to-b from-[#230E13] to-[#15080B] p-6 shadow-2xl">
          <div className="mb-4 text-center">
            <span className="inline-block rounded-full border border-[#E0AD52]/40 bg-[#100608] px-3 py-1 font-casino-display text-xs font-black tracking-widest text-[#FF9F1C]">
              ROOM {roomCode}
            </span>
            <h1 className="mt-3 font-casino-display text-2xl font-black text-[#FDF4E3]">
              Take a Seat
            </h1>
            <p className="mt-1 text-xs text-[#FFE2A8]/65">
              Enter your name to join the live table.
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="space-y-3">
            <input
              type="text"
              maxLength={20}
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              placeholder="Display Name"
              autoFocus
              className="h-12 w-full rounded-2xl border border-[#E0AD52]/30 bg-[#100608] px-4 text-base font-semibold text-[#FDF4E3] placeholder-[#FFE2A8]/30 outline-none focus:border-[#FF9F1C]"
            />
            {errorBanner && (
              <p className="rounded-xl border border-[#FF3D6E]/45 bg-[#320B15] px-3 py-2 text-xs font-semibold text-[#FFD6E0]">
                {errorBanner}
              </p>
            )}
            <button
              type="submit"
              disabled={submittingJoin}
              className="min-h-[52px] w-full rounded-2xl border border-[#2EC4B6]/55 border-b-4 border-b-[#0D4A44] bg-gradient-to-b from-[#198278] to-[#115E56] text-sm font-black text-[#E8FFFC] shadow-lg transition active:translate-y-[2px] active:border-b-2"
            >
              {submittingJoin ? 'Joining…' : 'Join Table'}
            </button>
          </form>

          <Link
            href="/"
            className="mt-4 flex items-center justify-center gap-1 text-xs font-semibold text-[#FFE2A8]/55 hover:text-[#FDF4E3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Lobby
          </Link>
        </div>
      </main>
    );
  }

  const myPlayer = room.players.find((p) => p.id === playerId);

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-[#12080A]">
      <HolidaySnow />
      {/* Top 70s Lounge Header */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[#E0AD52]/20 bg-[#160A0D] px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#E0AD52]/35 bg-[#241015] px-3">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isConnected ? 'bg-[#2EC4B6]' : 'animate-pulse bg-[#FF3D6E]'
              }`}
              title={isConnected ? 'Connected' : 'Reconnecting'}
            />
            <span className="font-casino-display text-xs font-extrabold leading-none tracking-widest text-[#FFE2A8]">
              {room.code}
            </span>
          </div>
          <span className="hidden text-xs font-medium leading-none text-amber-100/50 sm:inline">
            {room.players.length}/10 Seated
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#E0AD52]/25 bg-[#241015] px-3 text-xs font-bold leading-none text-[#FDF4E3] transition hover:border-[#FF9F1C]/60 active:scale-95"
            aria-label="Table seats and blinds"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#FF9F1C]" />
            <span className="font-casino-display leading-none">
              {room.lowBlind}/{room.lowBlind * 2}
            </span>
          </button>

          <QrInvitePopover roomCode={room.code} />

          {wakeSupported && (
            <button
              type="button"
              onClick={toggleKeepAwake}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3] transition hover:border-[#FF9F1C]/60 active:scale-95"
              aria-label={keepAwake ? 'Disable keep screen awake' : 'Keep screen awake'}
              title={keepAwake ? 'Screen kept awake (tap to allow sleep)' : 'Allow screen auto-lock'}
            >
              {keepAwake ? (
                <Sun className="h-4 w-4 text-[#FF9F1C]" />
              ) : (
                <SunDim className="h-4 w-4 text-[#FFE2A8]/45" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E0AD52]/25 bg-[#241015] text-[#FDF4E3] transition hover:border-[#FF9F1C]/60 active:scale-95"
            aria-label={muted ? 'Unmute chip sounds' : 'Mute chip sounds'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[#FFE2A8]/45" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#2EC4B6]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleLeave}
            className="flex h-9 items-center gap-1 rounded-full border border-[#E0AD52]/25 bg-[#241015] px-2.5 text-xs font-bold text-[#FFE2A8]/75 transition hover:border-[#FF3D6E]/55 hover:text-[#FFD6E0] active:scale-95"
            title="Leave Table"
            aria-label="Leave Table"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Non-blocking Reconnect Banner when Connection Drops */}
      <AnimatePresence>
        {!isConnected && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            onClick={handleForceReconnect}
            className="fixed left-1/2 top-14 z-50 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FF9F1C]/60 bg-[#2A1109] px-4 py-1.5 text-xs font-extrabold text-[#FFE2A8] shadow-xl active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#FF9F1C]" />
            <span>Connection lost · Tap to Sync</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Non-blocking Floating Error Toast */}
      <AnimatePresence>
        {errorBanner && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-full border border-[#FF3D6E]/55 bg-[#2B0E15] px-4 py-1.5 text-xs font-bold text-[#FFD6E0] shadow-xl"
          >
            {errorBanner}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Felt Table */}
      <PokerTable
        room={room}
        myPlayerId={playerId}
        onSelectSeat={(player) => setSelectedSeat(player)}
        onCollectBets={handleCollectBets}
        onPostBlinds={handlePostBlinds}
        onResetBlinds={handleResetBlinds}
        onAwardWinner={handleAwardWinner}
        onCancelPayout={handleCancelPayout}
      />

      {/* Thumb-Friendly Bottom Action Dock */}
      <ActionDock
        room={room}
        myPlayer={myPlayer}
        roomCode={room.code}
        playerToken={playerToken}
        onAction={handleAction}
        onStartPayout={handleStartPayout}
        onCancelPayout={handleCancelPayout}
        onUndo={handleUndo}
        onOpenRebuy={() => {
          if (myPlayer) setSelectedSeat(myPlayer);
        }}
      />

      {/* Seat Menu (Rebuy / Host Kick) */}
      <SeatMenuModal
        player={
          selectedSeat
            ? (room.players.find((p) => p.id === selectedSeat.id) ?? null)
            : null
        }
        room={room}
        isMeHost={Boolean(myPlayer?.isHost)}
        myPlayerId={playerId}
        onClose={() => setSelectedSeat(null)}
        onRebuy={handleRebuy}
        onKick={handleKick}
      />

      {/* Seats, Dealer & Blinds Setup Modal */}
      <TableSettingsModal
        open={settingsOpen}
        room={room}
        isHost={Boolean(myPlayer?.isHost)}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onResetBlinds={handleResetBlinds}
      />
    </div>
  );
}
