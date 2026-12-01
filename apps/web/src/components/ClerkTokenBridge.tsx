'use client';

import { useAuth } from '@clerk/nextjs';
import { useEffect } from 'react';
import { registerClerkHandlers } from '@/lib/api';

export function ClerkTokenBridge() {
  const { getToken, signOut } = useAuth();

  useEffect(() => {
    registerClerkHandlers(
      () => getToken(),
      () => signOut({ redirectUrl: '/' }),
    );
  }, [getToken, signOut]);

  return null;
}
