'use client';

import { AuthResponse, AuthUser } from '@pos/shared';
import { io, Socket } from 'socket.io-client';

const TOKEN_KEY = 'pos_desktop_token';
const USER_KEY = 'pos_desktop_user';

let externalTokenGetter: (() => Promise<string | null>) | null = null;
let externalSignOut: (() => Promise<void>) | null = null;

export function registerClerkHandlers(
  getTokenFn: () => Promise<string | null>,
  signOutFn: () => Promise<void>,
): void {
  externalTokenGetter = getTokenFn;
  externalSignOut = signOutFn;
}

export function getApiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL || '/api/v1';
}

export function getSocketBase(): string {
  if (process.env.NEXT_PUBLIC_SOCKET_URL) {
    return process.env.NEXT_PUBLIC_SOCKET_URL;
  }
  if (typeof window === 'undefined') return 'http://localhost:4000';
  return `${window.location.protocol}//${window.location.hostname}:4000`;
}

export function saveSession(auth: AuthResponse): void {
  localStorage.setItem(TOKEN_KEY, auth.accessToken);
  localStorage.setItem(USER_KEY, JSON.stringify(auth.user));
}

export function saveResolvedUser(user: AuthUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  if (externalSignOut) {
    void externalSignOut();
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let token = getToken();
  if (externalTokenGetter) {
    const clerkToken = await externalTokenGetter();
    if (clerkToken) token = clerkToken;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export function createBranchSocket(user: AuthUser): Socket {
  const socket = io(getSocketBase(), {
    transports: ['websocket', 'polling'],
  });
  socket.on('connect', () => {
    socket.emit('branch:join', { branchId: user.branchId, role: user.role });
  });
  return socket;
}
