export type PlayerStatus = 'active' | 'checked' | 'all-in' | 'folded';

export interface Player {
  id: string;
  name: string;
  stack: number;
  streetBet: number;
  totalHandContribution: number;
  status: PlayerStatus;
  hasActedThisStreet: boolean;
  isHost: boolean;
  isConnected: boolean;
  rebuyTotal: number;
  rebuyCount: number;
  seatIndex: number;
}

export interface PotSlice {
  id: string;
  label: string;
  amount: number;
  eligiblePlayerIds: string[];
}

export type ActionType =
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'all-in'
  | 'fold'
  | 'collect'
  | 'award'
  | 'rebuy'
  | 'undo'
  | 'blinds';

export interface LastActionInfo {
  id: string;
  type: ActionType;
  playerId: string;
  playerName: string;
  amount?: number;
  targetPlayerId?: string;
  potLabel?: string;
  timestamp: number;
}

export interface AwardedPotRecord {
  potId: string;
  label: string;
  amount: number;
  winnerId: string;
  winnerName: string;
}

export interface PayoutState {
  isActive: boolean;
  remainingPots: PotSlice[]; // Ordered next-to-award first: Side Pot N -> ... -> Side Pot 1 -> Main Pot
  awardedPots: AwardedPotRecord[];
}

export interface HandTransitionInfo {
  id: string;
  handNumber: number;
  awards: AwardedPotRecord[];
  sbName: string | null;
  sbAmount: number;
  bbName: string | null;
  bbAmount: number;
  timestamp: number;
}

export interface RoomState {
  code: string;
  startingStack: number;
  handNumber: number;
  streetNumber: number;
  players: Player[];
  currentHighestBet: number;
  committedPot: number;
  pots: PotSlice[];
  totalPot: number;
  streetSettled: boolean;
  waitingOnPlayerIds: string[];
  lowBlind: number;
  pendingLowBlind: number | null;
  dealerPlayerId: string | null;
  sbPlayerId: string | null;
  bbPlayerId: string | null;
  blindsPosted: boolean;
  autoBlindsPending: boolean;
  canUndo: boolean;
  selfUndoEligiblePlayerId: string | null;
  selfUndoExpiresAt: number | null;
  payoutState: PayoutState | null;
  lastAction: LastActionInfo | null;
  handTransition: HandTransitionInfo | null;
  lastActivityAt: number;
}

export interface CreateRoomPayload {
  displayName: string;
  startingStack: number;
}

export interface JoinRoomPayload {
  roomCode: string;
  displayName: string;
  playerToken?: string;
}

export interface ReconnectRoomPayload {
  roomCode: string;
  playerToken: string;
}

export interface RoomSessionResponse {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  playerToken?: string;
  state?: RoomState;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
}

export type PlayerActionPayload =
  | { roomCode: string; playerToken: string; type: 'check' }
  | { roomCode: string; playerToken: string; type: 'call' }
  | { roomCode: string; playerToken: string; type: 'fold' }
  | { roomCode: string; playerToken: string; type: 'all-in' }
  | { roomCode: string; playerToken: string; type: 'bet'; targetStreetBet: number };

export interface ClientToServerEvents {
  'room:create': (payload: CreateRoomPayload, cb: (res: RoomSessionResponse) => void) => void;
  'room:join': (payload: JoinRoomPayload, cb: (res: RoomSessionResponse) => void) => void;
  'room:reconnect': (payload: ReconnectRoomPayload, cb: (res: RoomSessionResponse) => void) => void;
  'room:leave': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:action': (payload: PlayerActionPayload, cb?: (res: ActionResponse) => void) => void;
  'game:collect': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:post-blinds': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:reset-blinds': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:settings': (
    payload: {
      roomCode: string;
      playerToken: string;
      orderedPlayerIds?: string[];
      dealerPlayerId?: string;
      lowBlind?: number;
    },
    cb?: (res: ActionResponse) => void
  ) => void;
  'game:payout:start': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:payout:cancel': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:payout:award': (
    payload: { roomCode: string; playerToken: string; winnerId: string },
    cb?: (res: ActionResponse) => void
  ) => void;
  'game:undo': (payload: { roomCode: string; playerToken: string }, cb?: (res: ActionResponse) => void) => void;
  'game:rebuy': (
    payload: { roomCode: string; playerToken: string; targetPlayerId: string; amount: number },
    cb?: (res: ActionResponse) => void
  ) => void;
  'game:kick': (
    payload: { roomCode: string; playerToken: string; targetPlayerId: string },
    cb?: (res: ActionResponse) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'room:kicked': (payload: { roomCode: string; reason: string }) => void;
}
