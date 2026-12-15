import { randomUUID } from 'node:crypto';
import type {
  ActionResponse,
  PlayerActionPayload,
  RoomSessionResponse,
  RoomState,
} from '../shared/types';
import { calculatePots, getPayoutOrder } from '../shared/calculatePots';
import {
  DEFAULT_LOW_BLIND,
  MAX_HISTORY,
  MAX_PLAYERS,
  SELF_UNDO_WINDOW_MS,
  computeTableRoles,
  deleteRoom,
  evaluateStreetState,
  findPlayerBySocketId,
  generateRoomCode,
  getRoom,
  setRoom,
  toPublicRoomState,
  type InternalPlayer,
  type InternalRoom,
  type RoomSnapshot,
} from './roomStore';

function sanitizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 20);
}

function getTotalPot(room: InternalRoom): number {
  return (
    room.players.reduce((sum, p) => sum + p.totalHandContribution, 0) + room.deadPot
  );
}

function pushSnapshot(room: InternalRoom): void {
  const snapshot: RoomSnapshot = {
    handNumber: room.handNumber,
    streetNumber: room.streetNumber,
    players: room.players.map((p) => ({ ...p })),
    currentHighestBet: room.currentHighestBet,
    committedPot: room.committedPot,
    deadPot: room.deadPot,
    lowBlind: room.lowBlind,
    pendingLowBlind: room.pendingLowBlind,
    dealerPlayerId: room.dealerPlayerId,
    sbPlayerId: room.sbPlayerId,
    bbPlayerId: room.bbPlayerId,
    blindsPosted: room.blindsPosted,
    autoBlindsPending: room.autoBlindsPending,
    payoutState: room.payoutState ? structuredClone(room.payoutState) : null,
    lastAction: room.lastAction ? { ...room.lastAction } : null,
    handTransition: room.handTransition ? { ...room.handTransition } : null,
  };
  room.stateHistory.push(snapshot);
  if (room.stateHistory.length > MAX_HISTORY) {
    room.stateHistory.shift();
  }
}

function sweepStreetToPot(room: InternalRoom): number {
  let swept = 0;
  for (const p of room.players) {
    if (p.streetBet > 0) {
      swept += p.streetBet;
      room.committedPot += p.streetBet;
      p.streetBet = 0;
    }
    p.hasActedThisStreet = false;
    if (p.status === 'checked') {
      p.status = 'active';
    }
  }
  room.currentHighestBet = 0;
  room.streetNumber += 1;
  return swept;
}

function findNextSeatIndex(players: InternalPlayer[]): number {
  const used = new Set(players.map((p) => p.seatIndex));
  for (let i = 0; i < MAX_PLAYERS; i++) {
    if (!used.has(i)) return i;
  }
  return players.length;
}

function touchRoom(room: InternalRoom, actorId: string | null, now = Date.now()): void {
  room.lastActivityAt = now;
  if (actorId) {
    room.selfUndoEligiblePlayerId = actorId;
    room.selfUndoExpiresAt = now + SELF_UNDO_WINDOW_MS;
  } else {
    room.selfUndoEligiblePlayerId = null;
    room.selfUndoExpiresAt = null;
  }
}

function syncRolesIfPreHand(room: InternalRoom): void {
  if (getTotalPot(room) === 0 && !room.blindsPosted) {
    const roles = computeTableRoles(room.players, room.dealerPlayerId);
    room.dealerPlayerId = roles.dealerPlayerId;
    room.sbPlayerId = roles.sbPlayerId;
    room.bbPlayerId = roles.bbPlayerId;
  }
}

function hasNoVoluntaryActionYet(room: InternalRoom): boolean {
  return (
    room.streetNumber === 1 &&
    room.committedPot === 0 &&
    room.deadPot === 0 &&
    !room.payoutState?.isActive &&
    !room.players.some((p) => p.hasActedThisStreet)
  );
}

function refundStreetBets(room: InternalRoom): void {
  for (const p of room.players) {
    if (p.streetBet > 0) {
      p.stack += p.streetBet;
      p.streetBet = 0;
      p.totalHandContribution = 0;
      if (p.status === 'all-in' && p.stack > 0) {
        p.status = 'active';
      }
    }
  }
  room.currentHighestBet = 0;
}

function deductBlindsIntoStreet(room: InternalRoom): boolean {
  const roles = computeTableRoles(room.players, room.dealerPlayerId);
  room.dealerPlayerId = roles.dealerPlayerId;
  room.sbPlayerId = roles.sbPlayerId;
  room.bbPlayerId = roles.bbPlayerId;

  if (!roles.sbPlayerId || !roles.bbPlayerId || room.lowBlind <= 0) {
    room.blindsPosted = false;
    return false;
  }

  const sbPlayer = room.players.find((p) => p.id === roles.sbPlayerId);
  const bbPlayer = room.players.find((p) => p.id === roles.bbPlayerId);
  if (!sbPlayer || !bbPlayer) {
    room.blindsPosted = false;
    return false;
  }

  const sbPay = Math.min(room.lowBlind, sbPlayer.stack);
  if (sbPay > 0) {
    sbPlayer.stack -= sbPay;
    sbPlayer.streetBet += sbPay;
    sbPlayer.totalHandContribution += sbPay;
    if (sbPlayer.stack === 0) sbPlayer.status = 'all-in';
  }

  const bbPay = Math.min(room.lowBlind * 2, bbPlayer.stack);
  if (bbPay > 0) {
    bbPlayer.stack -= bbPay;
    bbPlayer.streetBet += bbPay;
    bbPlayer.totalHandContribution += bbPay;
    if (bbPlayer.stack === 0) bbPlayer.status = 'all-in';
  }

  room.currentHighestBet = Math.max(sbPlayer.streetBet, bbPlayer.streetBet);
  room.blindsPosted = true;
  room.autoBlindsPending = false;
  return true;
}

function findNextDealerId(players: InternalPlayer[], currentDealerId: string | null): string | null {
  const sorted = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const activeWithChips = sorted.filter((p) => p.stack > 0);
  if (activeWithChips.length === 0) return null;
  if (!currentDealerId) return activeWithChips[0].id;

  const currentDealer = sorted.find((p) => p.id === currentDealerId);
  const currentSeat = currentDealer ? currentDealer.seatIndex : -1;
  const next = activeWithChips.find((p) => p.seatIndex > currentSeat);
  return (next ?? activeWithChips[0]).id;
}

export function createRoom(
  displayName: string,
  startingStack: number,
  socketId: string
): RoomSessionResponse {
  const name = sanitizeName(displayName);
  if (!name) {
    return { ok: false, error: 'Please enter a display name.' };
  }
  const stack = Math.floor(Number(startingStack));
  if (!Number.isFinite(stack) || stack < 10 || stack > 1_000_000) {
    return { ok: false, error: 'Starting stack must be between 10 and 1,000,000.' };
  }

  const code = generateRoomCode();
  const playerId = randomUUID();
  const playerToken = randomUUID();
  const now = Date.now();

  const host: InternalPlayer = {
    id: playerId,
    name,
    stack,
    streetBet: 0,
    totalHandContribution: 0,
    status: 'active',
    hasActedThisStreet: false,
    isHost: true,
    isConnected: true,
    rebuyTotal: 0,
    rebuyCount: 0,
    seatIndex: 0,
    playerToken,
    socketId,
  };

  const room: InternalRoom = {
    code,
    startingStack: stack,
    handNumber: 1,
    streetNumber: 1,
    players: [host],
    currentHighestBet: 0,
    committedPot: 0,
    deadPot: 0,
    lowBlind: DEFAULT_LOW_BLIND,
    pendingLowBlind: null,
    dealerPlayerId: playerId,
    sbPlayerId: null,
    bbPlayerId: null,
    blindsPosted: false,
    autoBlindsPending: false,
    payoutState: null,
    lastAction: null,
    handTransition: null,
    lastActivityAt: now,
    selfUndoEligiblePlayerId: null,
    selfUndoExpiresAt: null,
    stateHistory: [],
  };

  setRoom(room);

  return {
    ok: true,
    roomCode: code,
    playerId,
    playerToken,
    state: toPublicRoomState(room, now),
  };
}

export function joinRoom(
  roomCode: string,
  displayName: string,
  socketId: string,
  existingToken?: string
): RoomSessionResponse {
  const code = roomCode.trim().toUpperCase();
  const room = getRoom(code);
  if (!room) {
    return { ok: false, error: `Room "${code}" not found.` };
  }

  if (existingToken) {
    const existing = room.players.find((p) => p.playerToken === existingToken);
    if (existing) {
      return reconnectRoom(code, existingToken, socketId);
    }
  }

  const name = sanitizeName(displayName);
  if (!name) {
    return { ok: false, error: 'Please enter a display name.' };
  }

  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: 'Table is full (max 10 players).' };
  }

  const now = Date.now();
  const playerId = randomUUID();
  const playerToken = randomUUID();

  const handInProgress =
    room.committedPot > 0 ||
    room.currentHighestBet > 0 ||
    room.streetNumber > 1 ||
    room.blindsPosted ||
    room.payoutState !== null ||
    room.players.some((p) => p.hasActedThisStreet || p.totalHandContribution > 0);

  const player: InternalPlayer = {
    id: playerId,
    name,
    stack: room.startingStack,
    streetBet: 0,
    totalHandContribution: 0,
    status: handInProgress ? 'folded' : 'active',
    hasActedThisStreet: handInProgress,
    isHost: false,
    isConnected: true,
    rebuyTotal: 0,
    rebuyCount: 0,
    seatIndex: findNextSeatIndex(room.players),
    playerToken,
    socketId,
  };

  room.players.push(player);
  syncRolesIfPreHand(room);
  room.lastActivityAt = now;

  return {
    ok: true,
    roomCode: room.code,
    playerId,
    playerToken,
    state: toPublicRoomState(room, now),
  };
}

export function reconnectRoom(
  roomCode: string,
  playerToken: string,
  socketId: string
): RoomSessionResponse {
  const code = roomCode.trim().toUpperCase();
  const room = getRoom(code);
  if (!room) {
    return { ok: false, error: `Room "${code}" no longer exists.` };
  }

  const player = room.players.find((p) => p.playerToken === playerToken);
  if (!player) {
    return { ok: false, error: 'Seat not found for this table.' };
  }

  player.isConnected = true;
  player.socketId = socketId;
  const now = Date.now();
  room.lastActivityAt = now;

  return {
    ok: true,
    roomCode: room.code,
    playerId: player.id,
    playerToken: player.playerToken,
    state: toPublicRoomState(room, now),
  };
}

export function disconnectSocket(socketId: string): { roomCode: string; state: RoomState } | null {
  const found = findPlayerBySocketId(socketId);
  if (!found) return null;
  const { room, player } = found;
  player.isConnected = false;
  player.socketId = null;
  return {
    roomCode: room.code,
    state: toPublicRoomState(room),
  };
}

export function leaveRoom(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState; roomDeleted?: boolean } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const idx = room.players.findIndex((p) => p.playerToken === playerToken);
  if (idx === -1) return { res: { ok: false, error: 'Player not found.' } };

  if (room.payoutState?.isActive) {
    return {
      res: {
        ok: false,
        error: 'Pot payout is currently in progress — try again in a moment.',
      },
    };
  }

  const leaving = room.players[idx];
  const noVoluntaryActionYet =
    room.streetNumber === 1 &&
    room.committedPot === 0 &&
    room.deadPot === 0 &&
    !room.players.some((p) => p.hasActedThisStreet);

  if (noVoluntaryActionYet) {
    // Refund any auto-posted blinds from this unstarted hand so players can leave cleanly
    for (const p of room.players) {
      if (p.streetBet > 0) {
        p.stack += p.streetBet;
        p.streetBet = 0;
        p.totalHandContribution = 0;
        if (p.status === 'all-in' && p.stack > 0) {
          p.status = 'active';
        }
      }
    }
    room.currentHighestBet = 0;
    room.players.splice(idx, 1);

    if (room.players.length === 0) {
      deleteRoom(room.code);
      return { res: { ok: true }, roomDeleted: true };
    }

    if (leaving.isHost) {
      const nextHost = room.players.find((p) => p.isConnected) ?? room.players[0];
      nextHost.isHost = true;
    }

    if (room.blindsPosted && room.players.filter((p) => p.stack > 0).length >= 2) {
      deductBlindsIntoStreet(room);
    } else {
      room.blindsPosted = false;
      syncRolesIfPreHand(room);
    }

    room.lastActivityAt = Date.now();
    return { res: { ok: true }, state: toPublicRoomState(room) };
  }

  // Mid-hand leave: preserve leaving player's pot contribution in deadPot
  if (leaving.totalHandContribution > 0) {
    room.deadPot += leaving.totalHandContribution;
  }

  room.players.splice(idx, 1);

  if (room.players.length === 0) {
    deleteRoom(room.code);
    return { res: { ok: true }, roomDeleted: true };
  }

  if (leaving.isHost) {
    const nextHost = room.players.find((p) => p.isConnected) ?? room.players[0];
    nextHost.isHost = true;
  }

  room.lastActivityAt = Date.now();
  return { res: { ok: true }, state: toPublicRoomState(room) };
}

export function kickPlayer(
  roomCode: string,
  playerToken: string,
  targetPlayerId: string
): { res: ActionResponse; state?: RoomState; kickedSocketId?: string | null } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can remove a player.' } };
  }

  const idx = room.players.findIndex((p) => p.id === targetPlayerId);
  if (idx === -1) return { res: { ok: false, error: 'Player not found.' } };

  const target = room.players[idx];
  if (target.id === host.id) {
    return { res: { ok: false, error: 'Host cannot remove themselves.' } };
  }
  if (target.totalHandContribution > 0) {
    return {
      res: { ok: false, error: 'Cannot remove a player with chips in the current pot.' },
    };
  }

  const kickedSocketId = target.socketId;
  room.players.splice(idx, 1);
  syncRolesIfPreHand(room);
  room.lastActivityAt = Date.now();

  return {
    res: { ok: true },
    state: toPublicRoomState(room),
    kickedSocketId,
  };
}

export function postBlindsForHand(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can post blinds.' } };
  }
  if (room.payoutState?.isActive) {
    return { res: { ok: false, error: 'Pot payout is in progress.' } };
  }
  if (room.blindsPosted) {
    return { res: { ok: false, error: 'Blinds are already posted for this hand.' } };
  }
  const totalPot = getTotalPot(room);
  if (totalPot > 0) {
    return { res: { ok: false, error: 'Hand betting has already begun.' } };
  }
  const eligible = room.players.filter((p) => p.stack > 0);
  if (eligible.length < 2) {
    return { res: { ok: false, error: 'Need at least 2 players with chips to post blinds.' } };
  }

  const now = Date.now();
  pushSnapshot(room);
  deductBlindsIntoStreet(room);
  room.lastAction = {
    id: randomUUID(),
    type: 'blinds',
    playerId: host.id,
    playerName: host.name,
    amount: room.lowBlind,
    timestamp: now,
  };
  touchRoom(room, host.id, now);
  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

/**
 * Host admin action when SB/BB were dealt and no voluntary bets/actions have been made yet:
 * returns posted blinds to stacks and reactivates any rebought players with chips.
 */
export function resetBlindsForHand(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can return blinds.' } };
  }
  if (!room.blindsPosted) {
    return { res: { ok: false, error: 'No blinds are currently posted.' } };
  }
  if (!hasNoVoluntaryActionYet(room)) {
    return {
      res: {
        ok: false,
        error: 'Cannot return blinds after betting or actions have started.',
      },
    };
  }

  const now = Date.now();
  pushSnapshot(room);
  refundStreetBets(room);
  room.blindsPosted = false;
  room.autoBlindsPending = false;

  for (const p of room.players) {
    p.hasActedThisStreet = false;
    p.status = p.stack > 0 ? 'active' : 'folded';
  }

  syncRolesIfPreHand(room);
  room.lastAction = {
    id: randomUUID(),
    type: 'rebuy',
    playerId: host.id,
    playerName: host.name,
    timestamp: now,
  };
  touchRoom(room, host.id, now);
  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

export function updateTableSettings(
  roomCode: string,
  playerToken: string,
  settings: {
    orderedPlayerIds?: string[];
    dealerPlayerId?: string;
    lowBlind?: number;
  }
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the table owner can change seats or blinds.' } };
  }

  const now = Date.now();
  const totalPot = getTotalPot(room);
  const preHand = totalPot === 0 && !room.blindsPosted && !room.payoutState?.isActive;
  const noVoluntaryYet = hasNoVoluntaryActionYet(room);
  const rolesOrOrderChanged = Boolean(settings.orderedPlayerIds || settings.dealerPlayerId);

  if (noVoluntaryYet && room.blindsPosted && rolesOrOrderChanged) {
    pushSnapshot(room);
    refundStreetBets(room);
  }

  if (settings.orderedPlayerIds && settings.orderedPlayerIds.length > 0) {
    const orderMap = new Map<string, number>();
    settings.orderedPlayerIds.forEach((id, idx) => orderMap.set(id, idx));
    let nextIdx = orderMap.size;
    for (const p of room.players) {
      if (orderMap.has(p.id)) {
        p.seatIndex = orderMap.get(p.id)!;
      } else {
        p.seatIndex = nextIdx++;
      }
    }
  }

  if (settings.dealerPlayerId) {
    const exists = room.players.some((p) => p.id === settings.dealerPlayerId);
    if (!exists) {
      return { res: { ok: false, error: 'Selected dealer not found.' } };
    }
    room.dealerPlayerId = settings.dealerPlayerId;
  }

  if (settings.lowBlind !== undefined) {
    const lb = Math.floor(Number(settings.lowBlind));
    if (!Number.isFinite(lb) || lb < 0 || lb > 1_000_000) {
      return { res: { ok: false, error: 'Low blind must be between 0 and 1,000,000.' } };
    }
    if (preHand) {
      room.lowBlind = lb;
      room.pendingLowBlind = null;
    } else {
      room.pendingLowBlind = lb === room.lowBlind ? null : lb;
    }
  }

  if (noVoluntaryYet && room.blindsPosted && rolesOrOrderChanged) {
    deductBlindsIntoStreet(room);
  } else if (preHand) {
    const roles = computeTableRoles(room.players, room.dealerPlayerId);
    room.dealerPlayerId = roles.dealerPlayerId;
    room.sbPlayerId = roles.sbPlayerId;
    room.bbPlayerId = roles.bbPlayerId;
  }

  room.lastActivityAt = now;
  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

export function performPlayerAction(
  payload: PlayerActionPayload
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(payload.roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  if (room.payoutState?.isActive) {
    return { res: { ok: false, error: 'Pot payout is in progress.' } };
  }

  const player = room.players.find((p) => p.playerToken === payload.playerToken);
  if (!player) return { res: { ok: false, error: 'Player not found.' } };

  if (player.status === 'folded') {
    return { res: { ok: false, error: 'You have folded this hand.' } };
  }
  if (player.status === 'all-in') {
    return { res: { ok: false, error: 'You are already all-in this hand.' } };
  }

  const now = Date.now();
  const { streetSettled } = evaluateStreetState(room.players, room.currentHighestBet);
  const nonFolded = room.players.filter((p) => p.status !== 'folded');
  const activeCanBet = nonFolded.filter((p) => p.status !== 'all-in');

  if (payload.type === 'fold') {
    if (nonFolded.length <= 1) {
      return { res: { ok: false, error: 'Last remaining player cannot fold.' } };
    }
    pushSnapshot(room);
    player.status = 'folded';
    player.hasActedThisStreet = true;
    room.lastAction = {
      id: randomUUID(),
      type: 'fold',
      playerId: player.id,
      playerName: player.name,
      timestamp: now,
    };
    touchRoom(room, player.id, now);
    return { res: { ok: true }, state: toPublicRoomState(room, now) };
  }

  if (streetSettled) {
    if (nonFolded.length <= 1) {
      return { res: { ok: false, error: 'Only one player remains — host can award the pot.' } };
    }
    if (activeCanBet.length <= 1) {
      return {
        res: {
          ok: false,
          error: 'All opponents are all-in — collect bets or award the pot.',
        },
      };
    }
  }

  pushSnapshot(room);
  room.autoBlindsPending = false;

  if (streetSettled) {
    sweepStreetToPot(room);
  }

  if (payload.type === 'check') {
    if (player.streetBet !== room.currentHighestBet) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'Cannot check when facing a bet.' } };
    }
    player.hasActedThisStreet = true;
    player.status = 'checked';
    room.lastAction = {
      id: randomUUID(),
      type: 'check',
      playerId: player.id,
      playerName: player.name,
      timestamp: now,
    };
    touchRoom(room, player.id, now);
    return { res: { ok: true }, state: toPublicRoomState(room, now) };
  }

  if (payload.type === 'call') {
    const needed = room.currentHighestBet - player.streetBet;
    if (needed <= 0) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'Nothing to call.' } };
    }
    if (player.stack <= 0) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'No chips left to call.' } };
    }

    const pay = Math.min(needed, player.stack);
    player.stack -= pay;
    player.streetBet += pay;
    player.totalHandContribution += pay;
    player.hasActedThisStreet = true;
    player.status = player.stack === 0 ? 'all-in' : 'active';

    room.lastAction = {
      id: randomUUID(),
      type: player.stack === 0 ? 'all-in' : 'call',
      playerId: player.id,
      playerName: player.name,
      amount: pay,
      timestamp: now,
    };
    touchRoom(room, player.id, now);
    return { res: { ok: true }, state: toPublicRoomState(room, now) };
  }

  if (payload.type === 'all-in') {
    if (player.stack <= 0) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'No chips left.' } };
    }
    const pay = player.stack;
    player.stack = 0;
    player.streetBet += pay;
    player.totalHandContribution += pay;
    player.hasActedThisStreet = true;
    player.status = 'all-in';

    if (player.streetBet > room.currentHighestBet) {
      room.currentHighestBet = player.streetBet;
      for (const other of room.players) {
        if (other.id !== player.id && other.status === 'checked') {
          other.status = 'active';
        }
      }
    }

    room.lastAction = {
      id: randomUUID(),
      type: 'all-in',
      playerId: player.id,
      playerName: player.name,
      amount: pay,
      timestamp: now,
    };
    touchRoom(room, player.id, now);
    return { res: { ok: true }, state: toPublicRoomState(room, now) };
  }

  if (payload.type === 'bet') {
    const targetStreetBet = Math.floor(Number(payload.targetStreetBet));
    if (!Number.isFinite(targetStreetBet) || targetStreetBet <= room.currentHighestBet) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'Raise must exceed current highest bet.' } };
    }

    const cost = targetStreetBet - player.streetBet;
    if (cost <= 0 || cost > player.stack) {
      room.stateHistory.pop();
      return { res: { ok: false, error: 'Invalid bet amount for your stack.' } };
    }

    // Free raise rule: players can raise by ANY positive amount (+1 or more) above currentHighestBet
    const isAllIn = cost === player.stack;
    const isOpeningBet = room.currentHighestBet === 0;

    player.stack -= cost;
    player.streetBet = targetStreetBet;
    player.totalHandContribution += cost;
    player.hasActedThisStreet = true;
    player.status = isAllIn ? 'all-in' : 'active';
    room.currentHighestBet = targetStreetBet;

    for (const other of room.players) {
      if (other.id !== player.id && other.status === 'checked') {
        other.status = 'active';
      }
    }

    room.lastAction = {
      id: randomUUID(),
      type: isAllIn ? 'all-in' : isOpeningBet ? 'bet' : 'raise',
      playerId: player.id,
      playerName: player.name,
      amount: cost,
      timestamp: now,
    };
    touchRoom(room, player.id, now);
    return { res: { ok: true }, state: toPublicRoomState(room, now) };
  }

  room.stateHistory.pop();
  return { res: { ok: false, error: 'Unsupported action.' } };
}

export function collectStreetBets(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };
  if (room.payoutState?.isActive) {
    return { res: { ok: false, error: 'Pot payout is in progress.' } };
  }

  const player = room.players.find((p) => p.playerToken === playerToken);
  if (!player) return { res: { ok: false, error: 'Player not found.' } };

  const { streetSettled } = evaluateStreetState(room.players, room.currentHighestBet);
  if (!streetSettled) {
    return { res: { ok: false, error: 'Street betting is not settled yet.' } };
  }

  const hasStreetStateToCollect =
    room.players.some((p) => p.streetBet > 0 || p.hasActedThisStreet) ||
    room.currentHighestBet > 0;
  if (!hasStreetStateToCollect) {
    return { res: { ok: false, error: 'Nothing to collect.' } };
  }

  const now = Date.now();
  pushSnapshot(room);
  const swept = sweepStreetToPot(room);
  room.lastAction = {
    id: randomUUID(),
    type: 'collect',
    playerId: player.id,
    playerName: player.name,
    amount: swept,
    timestamp: now,
  };
  touchRoom(room, player.id, now);

  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

export function startPayout(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can award the pot.' } };
  }

  const pots = calculatePots(
    room.players.map((p) => ({
      id: p.id,
      totalHandContribution: p.totalHandContribution,
      isFolded: p.status === 'folded',
    })),
    room.deadPot
  );

  if (pots.length === 0) {
    return { res: { ok: false, error: 'No chips in the pot to award.' } };
  }

  room.payoutState = {
    isActive: true,
    remainingPots: getPayoutOrder(pots),
    awardedPots: [],
  };
  room.lastActivityAt = Date.now();

  return { res: { ok: true }, state: toPublicRoomState(room) };
}

export function cancelPayout(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can cancel payout.' } };
  }

  if (!room.payoutState?.isActive) {
    return { res: { ok: false, error: 'No active payout to cancel.' } };
  }
  if (room.payoutState.awardedPots.length > 0) {
    return { res: { ok: false, error: 'Use Undo to revert already-awarded side pots.' } };
  }

  room.payoutState = null;
  room.lastActivityAt = Date.now();
  return { res: { ok: true }, state: toPublicRoomState(room) };
}

export function awardPotToWinner(
  roomCode: string,
  playerToken: string,
  winnerId: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const host = room.players.find((p) => p.playerToken === playerToken);
  if (!host || !host.isHost) {
    return { res: { ok: false, error: 'Only the host can award the pot.' } };
  }

  if (!room.payoutState?.isActive || room.payoutState.remainingPots.length === 0) {
    return { res: { ok: false, error: 'No pot awaiting award.' } };
  }

  const currentPot = room.payoutState.remainingPots[0];
  if (!currentPot.eligiblePlayerIds.includes(winnerId)) {
    return { res: { ok: false, error: 'Selected player is not eligible for this pot.' } };
  }

  const winner = room.players.find((p) => p.id === winnerId);
  if (!winner) {
    return { res: { ok: false, error: 'Winner not found.' } };
  }

  const now = Date.now();
  pushSnapshot(room);

  for (const p of room.players) {
    if (p.streetBet > 0) {
      room.committedPot += p.streetBet;
      p.streetBet = 0;
    }
  }
  room.currentHighestBet = 0;

  winner.stack += currentPot.amount;
  room.payoutState.remainingPots.shift();
  room.payoutState.awardedPots.push({
    potId: currentPot.id,
    label: currentPot.label,
    amount: currentPot.amount,
    winnerId: winner.id,
    winnerName: winner.name,
  });

  room.lastAction = {
    id: randomUUID(),
    type: 'award',
    playerId: host.id,
    playerName: host.name,
    amount: currentPot.amount,
    targetPlayerId: winner.id,
    potLabel: currentPot.label,
    timestamp: now,
  };

  if (room.payoutState.remainingPots.length === 0) {
    const completedAwards = room.payoutState.awardedPots.map((a) => ({ ...a }));

    // Hand complete — reset, rotate dealer & blinds clockwise, apply any pending low blind.
    // Blinds are posted after the 4s payout splash via executeDelayedAutoBlinds so players can clearly see it.
    room.handNumber += 1;
    room.streetNumber = 1;
    room.currentHighestBet = 0;
    room.committedPot = 0;
    room.deadPot = 0;
    room.blindsPosted = false;
    room.payoutState = null;

    for (const p of room.players) {
      p.streetBet = 0;
      p.totalHandContribution = 0;
      p.hasActedThisStreet = false;
      p.status = p.stack > 0 ? 'active' : 'folded';
    }

    if (room.pendingLowBlind !== null) {
      room.lowBlind = room.pendingLowBlind;
      room.pendingLowBlind = null;
    }

    room.dealerPlayerId = findNextDealerId(room.players, room.dealerPlayerId);
    const roles = computeTableRoles(room.players, room.dealerPlayerId);
    room.dealerPlayerId = roles.dealerPlayerId;
    room.sbPlayerId = roles.sbPlayerId;
    room.bbPlayerId = roles.bbPlayerId;

    const sbPlayer = room.players.find((p) => p.id === room.sbPlayerId);
    const bbPlayer = room.players.find((p) => p.id === room.bbPlayerId);
    const canPostBlinds = Boolean(sbPlayer && bbPlayer && room.lowBlind > 0);
    room.autoBlindsPending = canPostBlinds;

    room.handTransition = {
      id: randomUUID(),
      handNumber: room.handNumber,
      awards: completedAwards,
      sbName: canPostBlinds && sbPlayer ? sbPlayer.name : null,
      sbAmount: canPostBlinds && sbPlayer ? Math.min(room.lowBlind, sbPlayer.stack) : 0,
      bbName: canPostBlinds && bbPlayer ? bbPlayer.name : null,
      bbAmount: canPostBlinds && bbPlayer ? Math.min(room.lowBlind * 2, bbPlayer.stack) : 0,
      timestamp: now,
    };
  }

  touchRoom(room, null, now);
  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

/**
 * Called ~4.2s after a round payout splash closes to execute the rotated SB/BB auto-deductions.
 */
export function executeDelayedAutoBlinds(
  roomCode: string,
  expectedHandNumber: number
): RoomState | null {
  const room = getRoom(roomCode);
  if (!room) return null;
  if (room.handNumber !== expectedHandNumber) return null;
  if (room.blindsPosted || room.payoutState?.isActive) return null;
  if (getTotalPot(room) > 0) return null;
  if (room.players.some((p) => p.hasActedThisStreet)) return null;

  const eligible = room.players.filter((p) => p.stack > 0);
  if (eligible.length < 2 || room.lowBlind <= 0) return null;

  const now = Date.now();
  const posted = deductBlindsIntoStreet(room);
  if (!posted) return null;

  const host = room.players.find((p) => p.isHost) ?? room.players[0];
  room.lastAction = {
    id: randomUUID(),
    type: 'blinds',
    playerId: host.id,
    playerName: host.name,
    amount: room.lowBlind,
    timestamp: now,
  };
  room.lastActivityAt = now;
  return toPublicRoomState(room, now);
}

export function undoLastAction(
  roomCode: string,
  playerToken: string
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const actor = room.players.find((p) => p.playerToken === playerToken);
  if (!actor) return { res: { ok: false, error: 'Player not found.' } };

  if (room.stateHistory.length === 0) {
    return { res: { ok: false, error: 'Nothing to undo.' } };
  }

  const now = Date.now();
  const isSelfUndoValid =
    room.selfUndoEligiblePlayerId === actor.id &&
    room.selfUndoExpiresAt !== null &&
    now <= room.selfUndoExpiresAt;

  if (!actor.isHost && !isSelfUndoValid) {
    return { res: { ok: false, error: 'Undo window expired (host can still undo).' } };
  }

  const snapshot = room.stateHistory.pop()!;
  const liveConnections = new Map(
    room.players.map((p) => [
      p.id,
      { socketId: p.socketId, isConnected: p.isConnected, isHost: p.isHost },
    ])
  );

  const snapshotIds = new Set(snapshot.players.map((p) => p.id));
  const lateJoiners = room.players.filter((p) => !snapshotIds.has(p.id));

  room.handNumber = snapshot.handNumber;
  room.streetNumber = snapshot.streetNumber;
  room.currentHighestBet = snapshot.currentHighestBet;
  room.committedPot = snapshot.committedPot;
  room.deadPot = snapshot.deadPot;
  room.lowBlind = snapshot.lowBlind;
  room.pendingLowBlind = snapshot.pendingLowBlind;
  room.dealerPlayerId = snapshot.dealerPlayerId;
  room.sbPlayerId = snapshot.sbPlayerId;
  room.bbPlayerId = snapshot.bbPlayerId;
  room.blindsPosted = snapshot.blindsPosted;
  room.autoBlindsPending = snapshot.autoBlindsPending;
  room.payoutState = snapshot.payoutState ? structuredClone(snapshot.payoutState) : null;
  room.handTransition = snapshot.handTransition ? { ...snapshot.handTransition } : null;

  room.players = [
    ...snapshot.players.map((sp) => {
      const live = liveConnections.get(sp.id);
      return {
        ...sp,
        socketId: live ? live.socketId : null,
        isConnected: live ? live.isConnected : false,
        isHost: live ? live.isHost : sp.isHost,
      };
    }),
    ...lateJoiners,
  ];

  room.lastAction = {
    id: randomUUID(),
    type: 'undo',
    playerId: actor.id,
    playerName: actor.name,
    timestamp: now,
  };
  touchRoom(room, null, now);

  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}

export function rebuyPlayer(
  roomCode: string,
  playerToken: string,
  targetPlayerId: string,
  amount: number
): { res: ActionResponse; state?: RoomState } {
  const room = getRoom(roomCode);
  if (!room) return { res: { ok: false, error: 'Room not found.' } };

  const actor = room.players.find((p) => p.playerToken === playerToken);
  if (!actor) return { res: { ok: false, error: 'Player not found.' } };

  const target = room.players.find((p) => p.id === targetPlayerId);
  if (!target) return { res: { ok: false, error: 'Target player not found.' } };

  if (!actor.isHost && actor.id !== target.id) {
    return { res: { ok: false, error: 'Only the host can top up another player.' } };
  }

  if (target.stack >= 10) {
    return { res: { ok: false, error: 'Rebuy is only allowed when stack is under 10 chips.' } };
  }

  const chips = Math.floor(Number(amount));
  if (!Number.isFinite(chips) || chips <= 0 || chips > 1_000_000) {
    return { res: { ok: false, error: 'Rebuy amount must be between 1 and 1,000,000.' } };
  }

  const totalPot = getTotalPot(room);
  const isUnactedBlind =
    room.streetNumber === 1 &&
    !target.hasActedThisStreet &&
    (target.id === room.sbPlayerId || target.id === room.bbPlayerId);

  const canRebuy =
    !room.payoutState?.isActive &&
    (totalPot === 0 ||
      target.totalHandContribution === 0 ||
      target.status === 'folded' ||
      isUnactedBlind);

  if (!canRebuy) {
    return {
      res: {
        ok: false,
        error: 'Top-ups are allowed between hands, before acting on blinds, or while folded.',
      },
    };
  }

  const now = Date.now();
  pushSnapshot(room);

  target.stack += chips;
  target.rebuyTotal += chips;
  target.rebuyCount += 1;

  if (totalPot === 0 && target.stack > 0 && target.status !== 'active') {
    target.status = 'active';
    target.hasActedThisStreet = false;
  }

  if (target.status === 'all-in' && isUnactedBlind && target.stack > 0) {
    target.status = 'active';
  }

  syncRolesIfPreHand(room);

  room.lastAction = {
    id: randomUUID(),
    type: 'rebuy',
    playerId: target.id,
    playerName: target.name,
    amount: chips,
    timestamp: now,
  };
  touchRoom(room, actor.id, now);

  return { res: { ok: true }, state: toPublicRoomState(room, now) };
}
