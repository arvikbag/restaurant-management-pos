'use client';

import { AuthUser, KotStatus, SocketEvents } from '@pos/shared';
import {
  Check,
  ChefHat,
  Clock,
  Flame,
  History,
  LogOut,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  apiFetch,
  clearSession,
  createBranchSocket,
  getStoredUser,
} from '@/lib/api';

interface KotRecord {
  id: string;
  kotNumber: number;
  status: KotStatus;
  createdAt: string;
  items: Array<{
    id: string;
    quantity: number;
    notes?: string | null;
    orderItem: { menuItem: { name: string } };
  }>;
  order: {
    orderNumber: number;
    table?: { name: string } | null;
    waiter: { fullName: string };
  };
}

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio restrictions before interaction
  }
}

export default function KitchenPortalPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [activeKots, setActiveKots] = useState<KotRecord[]>([]);
  const [historyKots, setHistoryKots] = useState<KotRecord[]>([]);
  const [connected, setConnected] = useState(false);

  const loadKots = useCallback(async () => {
    const [active, hist] = await Promise.all([
      apiFetch<KotRecord[]>('/kitchen/kots'),
      apiFetch<KotRecord[]>('/kitchen/kots?history=true'),
    ]);
    setActiveKots(active);
    setHistoryKots(hist);
  }, []);

  useEffect(() => {
    const stored = getStoredUser();
    if (!stored) {
      router.push('/');
      return;
    }
    setUser(stored);
    void loadKots();

    const socket = createBranchSocket(stored);
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(SocketEvents.KOT_CREATED, () => {
      playChime();
      void loadKots();
    });
    socket.on(SocketEvents.KOT_STATUS_CHANGED, () => void loadKots());

    return () => {
      socket.disconnect();
    };
  }, [router, loadKots]);

  const transitionKot = async (
    kotId: string,
    status: KotStatus,
    rejectionReason?: string,
  ) => {
    await apiFetch(`/kitchen/kots/${kotId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, rejectionReason }),
    });
    await loadKots();
  };

  if (!user) return null;
  const list = tab === 'active' ? activeKots : historyKots;

  return (
    <div className="min-h-screen bg-slate-950 pb-10 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-6 py-3.5">
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold text-white">
            <ChefHat className="h-5 w-5 text-orange-400" /> Kitchen KDS — {user.fullName}
          </h1>
          <span className={`text-xs ${connected ? 'text-emerald-400' : 'text-amber-400'}`}>
            {connected ? (
              <span className="inline-flex items-center gap-1">
                <Wifi className="h-3.5 w-3.5" /> Live KOT Stream
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <WifiOff className="h-3.5 w-3.5" /> Reconnecting...
              </span>
            )}
          </span>
        </div>

        <button
          onClick={() => {
            clearSession();
            router.push('/');
          }}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-rose-400"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </header>

      <div className="flex gap-2 border-b border-slate-800 bg-slate-900/50 px-6 py-3">
        <button
          onClick={() => setTab('active')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'active'
              ? 'bg-orange-500 text-slate-950'
              : 'bg-slate-900 text-slate-300'
          }`}
        >
          <Flame className="h-4 w-4" /> Active KOTs ({activeKots.length})
        </button>
        <button
          onClick={() => setTab('history')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'history'
              ? 'bg-orange-500 text-slate-950'
              : 'bg-slate-900 text-slate-300'
          }`}
        >
          <History className="h-4 w-4" /> Order History ({historyKots.length})
        </button>
      </div>

      <main className="mx-auto max-w-5xl p-6">
        {list.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
            {tab === 'active' ? 'No pending KOT tickets right now.' : 'No completed KOTs yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {list.map((kot) => {
              const minsAgo = Math.max(
                0,
                Math.floor((Date.now() - new Date(kot.createdAt).getTime()) / 60000),
              );
              return (
                <div
                  key={kot.id}
                  className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-base font-bold text-white">
                        KOT #{kot.kotNumber} · {kot.order.table?.name || 'Takeaway'}
                      </span>
                      <p className="text-xs text-slate-400">
                        Order #{kot.order.orderNumber} · Waiter: {kot.order.waiter.fullName}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-xs font-bold text-orange-300">
                        {kot.status}
                      </span>
                      <p className="mt-1 flex items-center justify-end gap-1 text-xs text-slate-400">
                        <Clock className="h-3.5 w-3.5" /> {minsAgo}m ago
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-1.5 rounded-xl bg-slate-950 p-3 text-sm">
                    {kot.items.map((item) => (
                      <li key={item.id} className="flex justify-between">
                        <span>
                          {item.orderItem.menuItem.name}
                          {item.notes && (
                            <span className="ml-2 text-xs text-amber-400">({item.notes})</span>
                          )}
                        </span>
                        <span className="font-bold text-orange-400">×{item.quantity}</span>
                      </li>
                    ))}
                  </ul>

                  {tab === 'active' && (
                    <div className="flex gap-2">
                      {kot.status === KotStatus.PENDING && (
                        <>
                          <button
                            onClick={() => void transitionKot(kot.id, KotStatus.ACCEPTED)}
                            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950"
                          >
                            <Check className="h-4 w-4" /> Accept
                          </button>
                          <button
                            onClick={() =>
                              void transitionKot(kot.id, KotStatus.REJECTED, 'Out of ingredients')
                            }
                            className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-300"
                          >
                            <X className="h-4 w-4" /> Reject
                          </button>
                        </>
                      )}
                      {kot.status === KotStatus.ACCEPTED && (
                        <button
                          onClick={() => void transitionKot(kot.id, KotStatus.PREPARING)}
                          className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950"
                        >
                          Start Preparing
                        </button>
                      )}
                      {kot.status === KotStatus.PREPARING && (
                        <button
                          onClick={() => void transitionKot(kot.id, KotStatus.READY)}
                          className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950"
                        >
                          Mark Ready to Serve
                        </button>
                      )}
                      {kot.status === KotStatus.READY && (
                        <button
                          onClick={() => void transitionKot(kot.id, KotStatus.COMPLETED)}
                          className="w-full rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-white"
                        >
                          Complete &amp; Clear Ticket
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
