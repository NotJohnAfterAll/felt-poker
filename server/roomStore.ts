import { randomUUID } from 'node:crypto';
import type {
  HandTransitionInfo,
  LastActionInfo,
  PayoutState,
  Player,
  RoomState,
} from '../shared/types';
import { calculatePots } from '../shared/calculatePots';

export interface InternalPlayer extends Player {
  playerToken: string;
  socketId: string | null;
}

export interface RoomSnapshot {
  handNumber: number;
  streetNumber: number;
  players: InternalPlayer[];
  currentHighestBet: number;
  committedPot: number;
  deadPot: number;
  lowBlind: number;
  pendingLowBlind: number | null;
  dealerPlayerId: string | null;
  sbPlayerId: string | null;
  bbPlayerId: string | null;
  blindsPosted: boolean;
  autoBlindsPending: boolean;
  payoutState: PayoutState | null;
  lastAction: LastActionInfo | null;
  handTransition: HandTransitionInfo | null;
}

export interface InternalRoom {
  code: string;
  startingStack: number;
  handNumber: number;
  streetNumber: number;
  players: InternalPlayer[];
  currentHighestBet: number;
  committedPot: number;
  deadPot: number;
  lowBlind: number;
  pendingLowBlind: number | null;
  dealerPlayerId: string | null;
  sbPlayerId: string | null;
  bbPlayerId: string | null;
  blindsPosted: boolean;
  autoBlindsPending: boolean;
  payoutState: PayoutState | null;
  lastAction: LastActionInfo | null;
  handTransition: HandTransitionInfo | null;
  lastActivityAt: number;
  selfUndoEligiblePlayerId: string | null;
  selfUndoExpiresAt: number | null;
  stateHistory: RoomSnapshot[];
}

export const DEFAULT_LOW_BLIND = 10;
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const SELF_UNDO_WINDOW_MS = 5000;
export const MAX_HISTORY = 30;
export const MAX_PLAYERS = 10;

const rooms = new Map<string, InternalRoom>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return randomUUID().slice(0, 4).toUpperCase();
}

export function getRoom(code: string): InternalRoom | undefined {
  return rooms.get(code.trim().toUpperCase());
}

export function setRoom(room: InternalRoom): void {
  rooms.set(room.code, room);
}

export function deleteRoom(code: string): void {
  rooms.delete(code.trim().toUpperCase());
}

export function findPlayerBySocketId(socketId: string): { room: InternalRoom; player: InternalPlayer } | null {
  for (const room of rooms.values()) {
    const player = room.players.find((p) => p.socketId === socketId);
    if (player) return { room, player };
  }
  return null;
}

export function cleanupInactiveRooms(now = Date.now()): string[] {
  const removed: string[] = [];
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivityAt > ROOM_TTL_MS) {
      rooms.delete(code);
      removed.push(code);
    }
  }
  return removed;
}

export function computeTableRoles(
  players: InternalPlayer[],
  preferredDealerId: string | null
): {
  dealerPlayerId: string | null;
  sbPlayerId: string | null;
  bbPlayerId: string | null;
} {
  const sorted = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const eligible = sorted.filter((p) => p.stack > 0 || p.totalHandContribution > 0);
  if (eligible.length === 0) {
    return { dealerPlayerId: null, sbPlayerId: null, bbPlayerId: null };
  }
  if (eligible.length === 1) {
    return { dealerPlayerId: eligible[0].id, sbPlayerId: null, bbPlayerId: null };
  }

  let dealerIdx = preferredDealerId
    ? eligible.findIndex((p) => p.id === preferredDealerId)
    : 0;
  if (dealerIdx === -1) dealerIdx = 0;

  if (eligible.length === 2) {
    // Heads-Up: Dealer is Small Blind, other player is Big Blind
    return {
      dealerPlayerId: eligible[dealerIdx].id,
      sbPlayerId: eligible[dealerIdx].id,
      bbPlayerId: eligible[(dealerIdx + 1) % 2].id,
    };
  }

  return {
    dealerPlayerId: eligible[dealerIdx].id,
    sbPlayerId: eligible[(dealerIdx + 1) % eligible.length].id,
    bbPlayerId: eligible[(dealerIdx + 2) % eligible.length].id,
  };
}

export function evaluateStreetState(players: InternalPlayer[], currentHighestBet: number): {
  streetSettled: boolean;
  waitingOnPlayerIds: string[];
} {
  const nonFolded = players.filter((p) => p.status !== 'folded');
  if (nonFolded.length <= 1) {
    return { streetSettled: true, waitingOnPlayerIds: [] };
  }
  const activeCanBet = nonFolded.filter((p) => p.status !== 'all-in');
  const waitingOnPlayerIds = activeCanBet
    .filter((p) => !p.hasActedThisStreet || p.streetBet < currentHighestBet)
    .map((p) => p.id);

  return {
    streetSettled: waitingOnPlayerIds.length === 0,
    waitingOnPlayerIds,
  };
}

export function toPublicRoomState(room: InternalRoom, now = Date.now()): RoomState {
  const sortedPlayers = [...room.players].sort((a, b) => a.seatIndex - b.seatIndex);
  const publicPlayers: Player[] = sortedPlayers.map(({ playerToken: _t, socketId: _s, ...rest }) => ({
    ...rest,
  }));

  const pots = calculatePots(
    sortedPlayers.map((p) => ({
      id: p.id,
      totalHandContribution: p.totalHandContribution,
      isFolded: p.status === 'folded',
    })),
    room.deadPot
  );

  const totalPot =
    sortedPlayers.reduce((sum, p) => sum + p.totalHandContribution, 0) + room.deadPot;
  const { streetSettled, waitingOnPlayerIds } = evaluateStreetState(sortedPlayers, room.currentHighestBet);

  const selfUndoValid =
    room.selfUndoEligiblePlayerId !== null &&
    room.selfUndoExpiresAt !== null &&
    now <= room.selfUndoExpiresAt &&
    room.stateHistory.length > 0;

  return {
    code: room.code,
    startingStack: room.startingStack,
    handNumber: room.handNumber,
    streetNumber: room.streetNumber,
    players: publicPlayers,
    currentHighestBet: room.currentHighestBet,
    committedPot: room.committedPot,
    pots,
    totalPot,
    streetSettled,
    waitingOnPlayerIds,
    lowBlind: room.lowBlind,
    pendingLowBlind: room.pendingLowBlind,
    dealerPlayerId: room.dealerPlayerId,
    sbPlayerId: room.sbPlayerId,
    bbPlayerId: room.bbPlayerId,
    blindsPosted: room.blindsPosted,
    autoBlindsPending: room.autoBlindsPending,
    canUndo: room.stateHistory.length > 0,
    selfUndoEligiblePlayerId: selfUndoValid ? room.selfUndoEligiblePlayerId : null,
    selfUndoExpiresAt: selfUndoValid ? room.selfUndoExpiresAt : null,
    payoutState: room.payoutState ? structuredClone(room.payoutState) : null,
    lastAction: room.lastAction ? { ...room.lastAction } : null,
    handTransition: room.handTransition ? { ...room.handTransition } : null,
    lastActivityAt: room.lastActivityAt,
  };
}
