'use client';

import { SignIn, useAuth, useUser } from '@clerk/nextjs';
import { AuthUser, RoleCode } from '@pos/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch, saveResolvedUser } from '@/lib/api';

export type SectionKey = 'manager' | 'waiter' | 'kitchen';

export function ClerkSectionAuth({ section }: { section: SectionKey }) {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const { user: clerkUser } = useUser();
  const [error, setError] = useState('');
  const [statusText, setStatusText] = useState('Verifying Clerk session & restaurant role...');
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let active = true;
    setResolving(true);
    setError('');
    setStatusText('Verifying Clerk session & restaurant role...');

    (async () => {
      try {
        const token = await getToken();
        const authHeaders = token ? { Authorization: `Bearer ${token}` } : undefined;
        const me = await apiFetch<{ needsOnboarding: boolean; user: AuthUser }>(
          '/auth/me',
          { headers: authHeaders },
        );

        let resolvedUser = me.user;
        if (me.needsOnboarding) {
          const desiredRole =
            section === 'manager'
              ? RoleCode.MANAGER
              : section === 'waiter'
              ? RoleCode.WAITER
              : RoleCode.KITCHEN;

          resolvedUser = await apiFetch<AuthUser>('/auth/onboarding', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({ role: desiredRole }),
          });
        }

        if (!active) return;
        const role = resolvedUser.role;

        if (section === 'manager' && role !== RoleCode.MANAGER && role !== RoleCode.CASHIER) {
          setError(`Your account (${role}) does not have Manager/Cashier access.`);
          setResolving(false);
          return;
        }
        if (section === 'waiter' && role !== RoleCode.WAITER && role !== RoleCode.MANAGER) {
          setError(`Your account (${role}) does not have Waiter access.`);
          setResolving(false);
          return;
        }
        if (section === 'kitchen' && role !== RoleCode.KITCHEN && role !== RoleCode.MANAGER) {
          setError(`Your account (${role}) does not have Kitchen access.`);
          setResolving(false);
          return;
        }

        saveResolvedUser(resolvedUser);
        setStatusText(`Opening ${section} workspace...`);
        if (section === 'manager') {
          router.push(role === RoleCode.CASHIER ? '/cashier' : '/manager');
        } else if (section === 'waiter') {
          router.push('/waiter');
        } else {
          router.push('/kitchen');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to verify staff role');
          setResolving(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isLoaded, isSignedIn, getToken, section, router]);

  if (!isLoaded || resolving || (isSignedIn && !error)) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-300">
        {statusText}
      </div>
    );
  }

  if (isSignedIn && error) {
    return (
      <div className="space-y-4 rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center">
        <p className="text-sm text-rose-300">{error}</p>
        <p className="text-xs text-slate-400">
          Signed in as {clerkUser?.primaryEmailAddress?.emailAddress}
        </p>
        <button
          onClick={() => void signOut()}
          className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
        >
          Sign out &amp; switch account
        </button>
      </div>
    );
  }

  return (
    <div className="flex justify-center">
      <SignIn routing="hash" />
    </div>
  );
}
