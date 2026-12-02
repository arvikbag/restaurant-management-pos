'use client';

import { useAuth } from '@clerk/nextjs';
import { registerClerkHandlers } from '@/lib/api';

export function ClerkTokenBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, getToken, signOut } = useAuth();

  registerClerkHandlers(
    () => getToken(),
    () => signOut({ redirectUrl: '/' }),
  );

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading Bistro POS...
      </div>
    );
  }

  return <>{children}</>;
}
