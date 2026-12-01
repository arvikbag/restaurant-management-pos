'use client';

import {
  AuthUser,
  OfflineMutationQueue,
  OrderStatus,
  SocketEvents,
  TableStatus,
} from '@pos/shared';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Plus,
  ShoppingBag,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  apiFetch,
  clearSession,
  createBranchSocket,
  getStoredUser,
} from '@/lib/api';

type Screen = 'tables' | 'menu' | 'cart' | 'status';

interface TableRow {
  id: string;
  name: string;
  capacity: number;
  status: TableStatus;
  activeOrderId?: string | null;
}

interface MenuCategory {
  id: string;
  name: string;
  items: Array<{
    id: string;
    name: string;
    price: number;
    isVeg: boolean;
    isAvailable: boolean;
  }>;
}

interface OrderRow {
  id: string;
  orderNumber: number;
  waiterId: string;
  status: OrderStatus;
  totalAmount: number;
  table?: { id: string; name: string } | null;
  waiter?: { id: string; fullName: string };
  items: Array<{ id: string; quantity: number; menuItem: { name: string } }>;
  kots: Array<{ id: string; kotNumber: number; status: string }>;
}

function playReadyChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.setValueAtTime(1046, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio block prior to user interaction
  }
}

const offlineQueue = new OfflineMutationQueue('web_waiter_offline_queue');

export default function WaiterPortalPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [screen, setScreen] = useState<Screen>('tables');
  const [tables, setTables] = useState<TableRow[]>([]);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [activeCatId, setActiveCatId] = useState('');
  const [selectedTable, setSelectedTable] = useState<TableRow | null>(null);
  const [cart, setCart] = useState<
    Array<{ menuItemId: string; name: string; price: number; quantity: number; notes: string }>
  >([]);
  const [connected, setConnected] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [banner, setBanner] = useState('');

  const loadWorkspace = useCallback(async () => {
    const [t, m, o] = await Promise.all([
      apiFetch<TableRow[]>('/tables'),
      apiFetch<MenuCategory[]>('/menu'),
      apiFetch<OrderRow[]>('/orders'),
    ]);
    setTables(t);
    setMenu(m);
    if (m[0] && !activeCatId) setActiveCatId(m[0].id);
    setOrders(o);
  }, [activeCatId]);

  const flushOffline = useCallback(async () => {
    if (offlineQueue.list().length === 0) return;
    const res = await offlineQueue.flush(async (mut) => {
      await apiFetch(mut.endpoint, {
        method: mut.method,
        body: mut.body ? JSON.stringify(mut.body) : undefined,
      });
    });
    setQueuedCount(res.remaining);
    if (res.sent > 0) {
      setBanner(`Synced ${res.sent} offline order(s)`);
      await loadWorkspace();
    }
  }, [loadWorkspace]);

  useEffect(() => {
    const stored = getStoredUser();
    if (!stored) {
      router.push('/');
      return;
    }
    setUser(stored);
    setQueuedCount(offlineQueue.list().length);
    void loadWorkspace();

    const socket = createBranchSocket(stored);
    socket.on('connect', () => {
      setConnected(true);
      void flushOffline();
    });
    socket.on('disconnect', () => setConnected(false));

    const refresh = () => void loadWorkspace();
    socket.on(SocketEvents.ORDER_CREATED, refresh);
    socket.on(SocketEvents.ORDER_UPDATED, (ord: OrderRow) => {
      if (ord.status === OrderStatus.READY) {
        playReadyChime();
        setBanner(
          `Order #${ord.orderNumber} (${ord.table?.name || 'Takeaway'}) is READY in Kitchen — Pick up & deliver to table!`,
        );
      }
      refresh();
    });
    socket.on(SocketEvents.KOT_STATUS_CHANGED, refresh);
    socket.on(SocketEvents.TABLE_STATUS_CHANGED, refresh);

    return () => {
      socket.disconnect();
    };
  }, [router]); // eslint-disable-line react-hooks/exhaustive-deps

  const addItem = (item: { id: string; name: string; price: number }) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.menuItemId === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { menuItemId: item.id, name: item.name, price: item.price, quantity: 1, notes: '' }];
    });
  };

  const submitOrder = async () => {
    if (!cart.length) return;
    const payload = {
      tableId: selectedTable?.id,
      items: cart.map((c) => ({
        menuItemId: c.menuItemId,
        quantity: c.quantity,
        notes: c.notes || undefined,
      })),
    };
    const endpoint = selectedTable?.activeOrderId
      ? `/orders/${selectedTable.activeOrderId}/items`
      : '/orders';

    try {
      await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      setBanner(`Order submitted to Kitchen for ${selectedTable?.name || 'Takeaway'}`);
      setCart([]);
      setScreen('status');
      await loadWorkspace();
    } catch {
      offlineQueue.enqueue({ endpoint, method: 'POST', body: payload });
      setQueuedCount(offlineQueue.list().length);
      setBanner('Offline: Order queued locally and will auto-sync on reconnect');
      setCart([]);
      setScreen('status');
    }
  };

  const markDelivered = async (orderId: string, tableName?: string | null) => {
    await apiFetch(`/orders/${orderId}/deliver`, { method: 'PATCH' });
    setBanner(
      `Order delivered to ${tableName || 'table'} — Bill automatically sent to Cashier!`,
    );
    await loadWorkspace();
  };

  const cartTotal = useMemo(
    () => cart.reduce((s, c) => s + c.price * c.quantity, 0),
    [cart],
  );
  const activeCategory = menu.find((c) => c.id === activeCatId) || menu[0];

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-950 pb-20 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-6 py-3.5">
        <div>
          <h1 className="text-base font-bold text-white">Waiter Portal — {user.fullName}</h1>
          <span className={`text-xs ${connected ? 'text-emerald-400' : 'text-amber-400'}`}>
            {connected ? (
              <span className="inline-flex items-center gap-1">
                <Wifi className="h-3.5 w-3.5" /> Live LAN Sync
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <WifiOff className="h-3.5 w-3.5" /> Offline ({queuedCount} queued)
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

      {banner && (
        <div className="mx-auto mt-4 flex max-w-4xl items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
          <Bell className="h-4 w-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      <main className="mx-auto max-w-4xl p-6">
        {screen === 'tables' && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-200">Select Table</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {tables.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setSelectedTable(t);
                    setScreen('menu');
                  }}
                  className={`rounded-2xl border p-4 text-left transition ${
                    t.status === TableStatus.AVAILABLE
                      ? 'border-emerald-500/30 bg-emerald-500/10 hover:border-emerald-400'
                      : 'border-amber-500/40 bg-amber-500/10 hover:border-amber-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-bold text-white">{t.name}</span>
                    <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold">
                      {t.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{t.capacity} seats</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {screen === 'menu' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Menu · {selectedTable ? `Table ${selectedTable.name}` : 'Takeaway'}
              </h2>
              <button
                onClick={() => setScreen('tables')}
                className="text-xs text-emerald-400 underline"
              >
                Change Table
              </button>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {menu.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveCatId(c.id)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold ${
                    activeCategory?.id === c.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {activeCategory?.items
                .filter((i) => i.isAvailable)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            item.isVeg ? 'bg-emerald-400' : 'bg-rose-400'
                          }`}
                        />
                        <p className="text-sm font-semibold text-white">{item.name}</p>
                      </div>
                      <p className="mt-0.5 text-xs text-amber-400">₹{item.price}</p>
                    </div>
                    <button
                      onClick={() => addItem(item)}
                      className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {screen === 'cart' && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-white">
              Cart · {selectedTable ? `Table ${selectedTable.name}` : 'Takeaway'}
            </h2>
            {cart.length === 0 ? (
              <p className="text-sm text-slate-400">Cart is empty. Browse menu to add items.</p>
            ) : (
              <>
                <div className="space-y-2.5">
                  {cart.map((c, idx) => (
                    <div
                      key={c.menuItemId}
                      className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{c.name}</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              setCart((prev) =>
                                prev
                                  .map((item, i) =>
                                    i === idx ? { ...item, quantity: item.quantity - 1 } : item,
                                  )
                                  .filter((item) => item.quantity > 0),
                              )
                            }
                            className="h-7 w-7 rounded-lg bg-slate-800 text-sm font-bold"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold">{c.quantity}</span>
                          <button
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, quantity: item.quantity + 1 } : item,
                                ),
                              )
                            }
                            className="h-7 w-7 rounded-lg bg-slate-800 text-sm font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <input
                        value={c.notes}
                        onChange={(e) =>
                          setCart((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, notes: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Kitchen note (e.g. Less spicy)"
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-slate-900 p-4 text-base font-bold">
                  <span>Estimated Subtotal</span>
                  <span className="text-emerald-400">₹{cartTotal.toFixed(2)}</span>
                </div>
                <button
                  onClick={() => void submitOrder()}
                  className="w-full rounded-2xl bg-emerald-500 py-3.5 text-sm font-bold text-slate-950"
                >
                  Submit Order &amp; Send KOT
                </button>
              </>
            )}
          </div>
        )}

        {screen === 'status' && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Live Order &amp; KOT Status</h2>
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-white">
                      Order #{ord.orderNumber} · {ord.table?.name || 'Takeaway'}
                    </span>
                    {ord.waiter && (
                      <p className="text-[11px] text-slate-400">
                        Waiter: {ord.waiter.fullName}
                        {ord.waiterId === user.id ? ' (Yours)' : ''}
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      ord.status === OrderStatus.READY
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : ord.status === OrderStatus.SERVED
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {ord.status === OrderStatus.SERVED ? 'DELIVERED · BILL READY' : ord.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {ord.items.map((i) => `${i.menuItem.name} ×${i.quantity}`).join(', ')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ord.kots.map((k) => (
                    <span
                      key={k.id}
                      className="rounded-md bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      KOT #{k.kotNumber}: {k.status}
                    </span>
                  ))}
                </div>
                {ord.status === OrderStatus.READY && (
                  <button
                    onClick={() => void markDelivered(ord.id, ord.table?.name)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Order Delivered
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 grid grid-cols-4 border-t border-slate-800 bg-slate-900 py-2.5 text-xs">
        {[
          { id: 'tables', label: 'Tables', icon: LayoutGrid },
          { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
          { id: 'cart', label: `Cart (${cart.reduce((s, c) => s + c.quantity, 0)})`, icon: ShoppingBag },
          { id: 'status', label: 'Status', icon: ClipboardList },
        ].map((nav) => {
          const Icon = nav.icon;
          return (
            <button
              key={nav.id}
              onClick={() => setScreen(nav.id as Screen)}
              className={`flex flex-col items-center gap-1 ${
                screen === nav.id ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{nav.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
