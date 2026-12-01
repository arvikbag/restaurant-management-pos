'use client';

import { AuthResponse, RoleCode } from '@pos/shared';
import {
  ArrowLeft,
  ChefHat,
  ClipboardList,
  Lock,
  ShieldCheck,
  UserCog,
  Utensils,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { ClerkSectionAuth, SectionKey } from '@/components/ClerkSectionAuth';
import { apiFetch, saveSession } from '@/lib/api';

const SECTIONS: Array<{
  key: SectionKey;
  title: string;
  subtitle: string;
  icon: typeof UserCog;
  accent: string;
  hint: string;
}> = [
  {
    key: 'manager',
    title: 'Manager & Cashier',
    subtitle: 'Single ID for Sales, Inventory, Staff & Billing POS',
    icon: UserCog,
    accent: 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:border-amber-400',
    hint: 'manager / admin123  (1 shared ID for Manager & Cashier)',
  },
  {
    key: 'waiter',
    title: 'Waiter',
    subtitle: 'Multiple Waiter IDs · Tables, Menu, Orders & Delivery',
    icon: ClipboardList,
    accent: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:border-emerald-400',
    hint: 'waiter1 / waiter123  (or waiter2, waiter3)',
  },
  {
    key: 'kitchen',
    title: 'Kitchen',
    subtitle: 'Single Kitchen ID · Live KOT Queue & Preparation',
    icon: ChefHat,
    accent: 'border-orange-500/40 bg-orange-500/10 text-orange-400 hover:border-orange-400',
    hint: 'kitchen / kitchen123  (1 shared Kitchen ID)',
  },
];

export default function UnifiedPortalHomePage() {
  const router = useRouter();
  const [selected, setSelected] = useState<SectionKey | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const hasClerk = Boolean(
    clerkKey && clerkKey.startsWith('pk_') && !clerkKey.includes('your_clerk'),
  );

  const handleFallbackLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError('');
    setLoading(true);
    try {
      const auth = await apiFetch<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const role = auth.user.role;
      if (selected === 'manager' && role !== RoleCode.MANAGER && role !== RoleCode.CASHIER) {
        setError(`Account "${auth.user.username}" (${role}) cannot access Manager section.`);
        return;
      }
      if (selected === 'waiter' && role !== RoleCode.WAITER && role !== RoleCode.MANAGER) {
        setError(`Account "${auth.user.username}" (${role}) cannot access Waiter section.`);
        return;
      }
      if (selected === 'kitchen' && role !== RoleCode.KITCHEN && role !== RoleCode.MANAGER) {
        setError(`Account "${auth.user.username}" (${role}) cannot access Kitchen section.`);
        return;
      }

      saveSession(auth);
      if (selected === 'manager') {
        router.push(role === RoleCode.CASHIER ? '/cashier' : '/manager');
      } else if (selected === 'waiter') {
        router.push('/waiter');
      } else {
        router.push('/kitchen');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid ID or Password');
    } finally {
      setLoading(false);
    }
  };

  const activeMeta = SECTIONS.find((s) => s.key === selected);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4 sm:p-6">
      <div className="w-full max-w-3xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400">
            <Utensils className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-white">Bistro POS</h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            {selected
              ? `${activeMeta?.title} Section — Sign in to continue`
              : 'Select your section to log in'}
          </p>
        </div>

        {!selected ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.key}
                  onClick={() => {
                    setSelected(sec.key);
                    setError('');
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-5 text-left transition ${sec.accent}`}
                >
                  <div className="mb-3 rounded-xl bg-slate-900 p-2.5">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h2 className="text-lg font-bold text-white">{sec.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {sec.subtitle}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold">
                    <Lock className="h-3.5 w-3.5" /> Open {sec.title} →
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto max-w-md space-y-4">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Sections
            </button>

            {hasClerk ? (
              <ClerkSectionAuth section={selected} />
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <h2 className="mb-1 text-lg font-bold text-white">
                  {activeMeta?.title} Login
                </h2>
                <p className="mb-4 text-xs text-slate-400">{activeMeta?.subtitle}</p>

                {error && (
                  <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                <form onSubmit={handleFallbackLogin} className="space-y-3">
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={`Enter ${activeMeta?.title.toLowerCase()} ID`}
                    required
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950"
                  >
                    {loading ? 'Verifying...' : `Continue to ${activeMeta?.title}`}
                  </button>
                </form>

                <p className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  {activeMeta?.hint}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
