'use client';

import {
  AuthUser,
  OrderStatus,
  PaymentMethod,
  PermissionCode,
  RoleCode,
  SocketEvents,
  TableStatus,
} from '@pos/shared';
import {
  CreditCard,
  LayoutGrid,
  LogOut,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Tag,
  Wifi,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  apiFetch,
  clearSession,
  createBranchSocket,
  getStoredUser,
} from '@/lib/api';

interface TableItem {
  id: string;
  name: string;
  capacity: number;
  status: TableStatus;
  activeOrderId?: string | null;
}

interface MenuCategory {
  id: string;
  name: string;
  items: Array<{ id: string; name: string; price: number; isAvailable: boolean; isVeg: boolean }>;
}

interface OrderRecord {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  table?: { id: string; name: string } | null;
  waiter: { fullName: string };
  items: Array<{ id: string; quantity: number; unitPrice: number; menuItem: { name: string } }>;
}

interface PaymentResult {
  receiptNumber: string;
  receiptText: string;
  changeDue: number;
}

export default function CashierPosPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tables, setTables] = useState<TableItem[]>([]);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [cart, setCart] = useState<Array<{ menuItemId: string; name: string; price: number; quantity: number }>>([]);
  const [discountInput, setDiscountInput] = useState('0');
  const [payMethod, setPayMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [tenderedAmount, setTenderedAmount] = useState('');
  const [printThermal, setPrintThermal] = useState(false);
  const [receipt, setReceipt] = useState<PaymentResult | null>(null);
  const [connected, setConnected] = useState(false);
  const [shiftStatus, setShiftStatus] = useState<{ status: string; openingBalance: number } | null>(null);
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    const [t, m, o, reg] = await Promise.all([
      apiFetch<TableItem[]>('/tables'),
      apiFetch<MenuCategory[]>('/menu'),
      apiFetch<OrderRecord[]>('/orders'),
      apiFetch<{ status: string; openingBalance: number } | null>('/payments/register'),
    ]);
    setTables(t);
    setMenu(m);
    setOrders(o);
    setShiftStatus(reg);
    if (selectedOrder) {
      const updated = o.find((x) => x.id === selectedOrder.id) || null;
      setSelectedOrder(updated);
    }
  }, [selectedOrder]);

  useEffect(() => {
    const stored = getStoredUser();
    if (!stored) {
      router.push('/');
      return;
    }
    setUser(stored);
    void loadData();

    const socket = createBranchSocket(stored);
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    const refresh = () => void loadData();
    socket.on(SocketEvents.ORDER_CREATED, refresh);
    socket.on(SocketEvents.ORDER_UPDATED, refresh);
    socket.on(SocketEvents.KOT_STATUS_CHANGED, refresh);
    socket.on(SocketEvents.TABLE_STATUS_CHANGED, refresh);
    socket.on(
      SocketEvents.BILL_GENERATED,
      (bill: { orderNumber: number; tableName: string; totalAmount: number }) => {
        setMessage(
          `Bill generated for Order #${bill.orderNumber} (${bill.tableName}) — ₹${bill.totalAmount.toFixed(2)}`,
        );
        refresh();
      },
    );
    socket.on(SocketEvents.PAYMENT_COMPLETED, refresh);

    return () => {
      socket.disconnect();
    };
  }, [router]); // eslint-disable-line react-hooks/exhaustive-deps

  const addToCart = (item: { id: string; name: string; price: number }) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItemId === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { menuItemId: item.id, name: item.name, price: item.price, quantity: 1 }];
    });
  };

  const handleSubmitOrder = async () => {
    if (!cart.length) return;
    if (selectedOrder) {
      const updated = await apiFetch<OrderRecord>(`/orders/${selectedOrder.id}/items`, {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map((c) => ({ menuItemId: c.menuItemId, quantity: c.quantity })),
        }),
      });
      setSelectedOrder(updated);
      setMessage(`Added items to Order #${updated.orderNumber}`);
    } else {
      const created = await apiFetch<OrderRecord>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableId: selectedTableId || undefined,
          items: cart.map((c) => ({ menuItemId: c.menuItemId, quantity: c.quantity })),
        }),
      });
      setSelectedOrder(created);
      setMessage(`Order #${created.orderNumber} created & KOT sent to kitchen`);
    }
    setCart([]);
    await loadData();
  };

  const handleApplyDiscount = async () => {
    if (!selectedOrder) return;
    const updated = await apiFetch<OrderRecord>(
      `/orders/${selectedOrder.id}/discount`,
      {
        method: 'PATCH',
        body: JSON.stringify({ discountAmount: Number(discountInput || 0) }),
      },
    );
    setSelectedOrder(updated);
    setMessage('Discount applied');
    await loadData();
  };

  const handlePayOrder = async () => {
    if (!selectedOrder) return;
    const result = await apiFetch<PaymentResult>('/payments', {
      method: 'POST',
      body: JSON.stringify({
        orderId: selectedOrder.id,
        method: payMethod,
        amount: tenderedAmount ? Number(tenderedAmount) : selectedOrder.totalAmount,
        printThermal,
      }),
    });
    setReceipt(result);
    setSelectedOrder(null);
    setTenderedAmount('');
    setMessage(`Paid via ${payMethod} — Receipt ${result.receiptNumber}`);
    await loadData();
  };

  const handleRegisterToggle = async () => {
    if (!shiftStatus) {
      await apiFetch('/payments/register/open', {
        method: 'POST',
        body: JSON.stringify({ openingBalance: 2000 }),
      });
      setMessage('Register shift opened with ₹2000 float');
    } else {
      const closed = await apiFetch<{ expectedCash: number }>('/payments/register/close', {
        method: 'POST',
        body: JSON.stringify({ closingBalance: shiftStatus.openingBalance }),
      });
      setMessage(`Register closed. Expected cash: ₹${closed.expectedCash}`);
    }
    await loadData();
  };

  if (!user) return null;
  const canDiscount = user.permissions.includes(PermissionCode.ORDERS_DISCOUNT);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-6 py-3.5">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-white">Cashier POS Terminal</h1>
          <span
            className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs ${
              connected
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            <Wifi className="h-3 w-3" /> {connected ? 'Live LAN Sync' : 'Connecting...'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void handleRegisterToggle()}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium hover:border-amber-400"
          >
            {shiftStatus ? 'Close Register Shift' : 'Open Register Shift'}
          </button>
          {user.role === RoleCode.MANAGER && (
            <Link
              href="/manager"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300"
            >
              Manager Dashboard
            </Link>
          )}
          <button
            onClick={() => void loadData()}
            className="rounded-xl border border-slate-700 p-2 hover:border-amber-400"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              clearSession();
              router.push('/');
            }}
            className="flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-xs hover:border-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </header>

      {message && (
        <div className="mx-6 mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 p-6 lg:grid-cols-12">
        {/* Left: Tables + Active Orders */}
        <section className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
              <LayoutGrid className="h-4 w-4 text-amber-400" /> Dining Tables
            </h2>
            <div className="grid grid-cols-4 gap-2">
              {tables.map((t) => {
                const active = t.activeOrderId
                  ? orders.find((o) => o.id === t.activeOrderId)
                  : undefined;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTableId(t.id);
                      setSelectedOrder(active || null);
                    }}
                    className={`rounded-xl border p-2.5 text-center text-xs font-semibold transition ${
                      selectedTableId === t.id
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : t.status === TableStatus.AVAILABLE
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : t.status === TableStatus.BILLING
                        ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    <div>{t.name}</div>
                    <div className="text-[10px] opacity-80">{t.status}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="mb-3 text-sm font-semibold text-white">
              Open Orders ({orders.length})
            </h2>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {orders.map((o) => (
                <button
                  key={o.id}
                  onClick={() => {
                    setSelectedOrder(o);
                    setSelectedTableId(o.table?.id || '');
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${
                    selectedOrder?.id === o.id
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-white">
                      Order #{o.orderNumber} · {o.table?.name || 'Takeaway'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {o.status === OrderStatus.SERVED ? (
                        <span className="font-semibold text-sky-300">
                          BILL GENERATED · Ready to Pay
                        </span>
                      ) : (
                        o.status
                      )}{' '}
                      · {o.waiter.fullName}
                    </p>
                  </div>
                  <span className="font-bold text-amber-400">
                    ₹{o.totalAmount.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Center: Menu & Quick Cart */}
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              {selectedOrder
                ? `Add Items to Order #${selectedOrder.orderNumber}`
                : 'New Order Menu'}
            </h2>
            {selectedOrder && (
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-xs text-amber-400 underline"
              >
                + New Order
              </button>
            )}
          </div>

          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {menu.map((cat) => (
              <div key={cat.id}>
                <p className="mb-1 text-[11px] font-bold uppercase text-slate-400">
                  {cat.name}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {cat.items
                    .filter((i) => i.isAvailable)
                    .map((item) => (
                      <button
                        key={item.id}
                        onClick={() => addToCart(item)}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-left text-xs hover:border-amber-500"
                      >
                        <span className="truncate font-medium text-white">
                          {item.name}
                        </span>
                        <span className="ml-2 text-amber-400">₹{item.price}</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>

          {cart.length > 0 && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              {cart.map((c) => (
                <div key={c.menuItemId} className="flex justify-between text-xs">
                  <span>
                    {c.name} × {c.quantity}
                  </span>
                  <span>₹{(c.price * c.quantity).toFixed(2)}</span>
                </div>
              ))}
              <button
                onClick={() => void handleSubmitOrder()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-slate-950"
              >
                <Plus className="h-4 w-4" /> Send Order &amp; Generate KOT
              </button>
            </div>
          )}
        </section>

        {/* Right: Billing & Payment */}
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 lg:col-span-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Receipt className="h-4 w-4 text-amber-400" /> Billing &amp; Payment
          </h2>

          {!selectedOrder ? (
            <p className="text-sm text-slate-400">
              Select an occupied table or open order to review bill and accept payment.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-950 p-3 text-xs">
                <div className="mb-2 flex justify-between font-semibold text-white">
                  <span>
                    Order #{selectedOrder.orderNumber} (
                    {selectedOrder.table?.name || 'Takeaway'})
                  </span>
                  <span className="text-amber-400">{selectedOrder.status}</span>
                </div>
                <div className="space-y-1 border-b border-slate-800 pb-2">
                  {selectedOrder.items.map((item) => (
                    <div key={item.id} className="flex justify-between text-slate-300">
                      <span>
                        {item.menuItem.name} × {item.quantity}
                      </span>
                      <span>₹{(item.unitPrice * item.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Subtotal</span>
                    <span>₹{selectedOrder.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Discount</span>
                    <span>-₹{selectedOrder.discountAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Tax</span>
                    <span>₹{selectedOrder.taxAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-base font-bold text-white">
                    <span>Total Due</span>
                    <span className="text-emerald-400">
                      ₹{selectedOrder.totalAmount.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-slate-400" />
                <input
                  type="number"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  disabled={!canDiscount}
                  placeholder="Discount ₹"
                  className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-40"
                />
                <button
                  onClick={() => void handleApplyDiscount()}
                  disabled={!canDiscount}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium hover:border-amber-400 disabled:opacity-40"
                >
                  {canDiscount ? 'Apply Discount' : 'Discount Restricted'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[PaymentMethod.CASH, PaymentMethod.CARD, PaymentMethod.UPI].map((m) => (
                  <button
                    key={m}
                    onClick={() => setPayMethod(m)}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      payMethod === m
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <input
                type="number"
                value={tenderedAmount}
                onChange={(e) => setTenderedAmount(e.target.value)}
                placeholder={`Tendered Amount (default ₹${selectedOrder.totalAmount})`}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              />

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={printThermal}
                  onChange={(e) => setPrintThermal(e.target.checked)}
                />
                Send to LAN ESC/POS Thermal Printer
              </label>

              <button
                onClick={() => void handlePayOrder()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                <CreditCard className="h-4 w-4" /> Complete Payment
              </button>
            </div>
          )}

          {receipt && (
            <div className="rounded-xl border border-slate-700 bg-white p-4 text-slate-900">
              <pre
                id="thermal-receipt-print"
                className="whitespace-pre-wrap font-mono text-[11px]"
              >
                {receipt.receiptText}
              </pre>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Receipt
                </button>
                <button
                  onClick={() => setReceipt(null)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
