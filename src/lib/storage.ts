const TOKEN_PREFIX = 'feltpoker_token_';
const NAME_KEY = 'feltpoker_display_name';
const LAST_ROOM_KEY = 'feltpoker_last_room';
const MUTE_KEY = 'feltpoker_muted';
const KEEP_AWAKE_KEY = 'feltpoker_keep_awake';

export function saveRoomSession(roomCode: string, playerToken: string, displayName?: string): void {
  if (typeof window === 'undefined') return;
  const code = roomCode.trim().toUpperCase();
  try {
    localStorage.setItem(`${TOKEN_PREFIX}${code}`, playerToken);
    localStorage.setItem(LAST_ROOM_KEY, code);
    if (displayName) {
      localStorage.setItem(NAME_KEY, displayName.trim());
    }
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function getRoomToken(roomCode: string): string | null {
  if (typeof window === 'undefined') return null;
  const code = roomCode.trim().toUpperCase();
  try {
    return localStorage.getItem(`${TOKEN_PREFIX}${code}`);
  } catch {
    return null;
  }
}

export function clearRoomToken(roomCode: string): void {
  if (typeof window === 'undefined') return;
  const code = roomCode.trim().toUpperCase();
  try {
    localStorage.removeItem(`${TOKEN_PREFIX}${code}`);
    if (localStorage.getItem(LAST_ROOM_KEY) === code) {
      localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // Ignore
  }
}

export function getSavedDisplayName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(NAME_KEY, name.trim());
  } catch {
    // Ignore
  }
}

export function getLastRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const code = localStorage.getItem(LAST_ROOM_KEY);
    if (!code) return null;
    const token = localStorage.getItem(`${TOKEN_PREFIX}${code}`);
    return token ? code : null;
  } catch {
    return null;
  }
}

export function getSavedMuted(): boolean {
  if (typeof window === 'undefined') return true; // Muted by default, one-tap unmute
  try {
    const val = localStorage.getItem(MUTE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSavedMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function getSavedKeepAwake(): boolean {
  if (typeof window === 'undefined') return true; // Keep screen awake by default at the table
  try {
    const val = localStorage.getItem(KEEP_AWAKE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSavedKeepAwake(keepAwake: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEEP_AWAKE_KEY, keepAwake ? 'true' : 'false');
  } catch {
    // Ignore
  }
}
