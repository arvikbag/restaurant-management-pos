'use client';

import {
  ALL_PERMISSIONS,
  AuthUser,
  PermissionCode,
  SocketEvents,
  StockMovementType,
} from '@pos/shared';
import {
  BarChart3,
  Database,
  DollarSign,
  LogOut,
  Package,
  Settings,
  ShoppingCart,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  apiFetch,
  clearSession,
  createBranchSocket,
  getStoredUser,
} from '@/lib/api';

type Tab = 'reports' | 'menu' | 'staff' | 'expenses' | 'settings';

interface ReportSummary {
  paidOrdersCount: number;
  openOrdersCount: number;
  grossSales: number;
  totalDiscounts: number;
  totalTax: number;
  netRevenue: number;
  totalExpenses: number;
  netProfit: number;
  averageOrderValue: number;
  paymentBreakdown: Record<string, number>;
  topItems: Array<{ name: string; qty: number; revenue: number }>;
  expenses: Array<{
    id: string;
    category: string;
    description: string;
    amount: number;
    incurredAt: string;
  }>;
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
    prepTimeMinutes: number;
  }>;
}

interface Ingredient {
  id: string;
  name: string;
  unit: string;
  costPerUnit: number;
  reorderLevel: number;
  stock?: { quantity: number } | null;
}

interface StaffUser {
  id: string;
  username: string;
  fullName: string;
  pinCode?: string | null;
  isActive: boolean;
  role: { id: string; code: string; name: string };
}

interface RoleItem {
  id: string;
  code: string;
  name: string;
  permissions: Array<{ permission: { code: PermissionCode } }>;
}

interface BranchSettings {
  id: string;
  name: string;
  printerHost?: string | null;
  printerPort?: number | null;
  restaurant: {
    name: string;
    taxId?: string | null;
    taxRate: number;
    currency: string;
  };
}

export default function ManagerDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tab, setTab] = useState<Tab>('reports');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [settings, setSettings] = useState<BranchSettings | null>(null);
  const [toast, setToast] = useState('');

  // Form states
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('220');
  const [newItemCat, setNewItemCat] = useState('');
  const [expenseCat, setExpenseCat] = useState('Utilities');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmt, setExpenseAmt] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newRoleId, setNewRoleId] = useState('');

  const loadAll = useCallback(async () => {
    const [rep, m, inv, users, roleList, cfg] = await Promise.all([
      apiFetch<ReportSummary>('/reports/summary'),
      apiFetch<MenuCategory[]>('/menu'),
      apiFetch<Ingredient[]>('/inventory'),
      apiFetch<StaffUser[]>('/staff'),
      apiFetch<RoleItem[]>('/staff/roles'),
      apiFetch<BranchSettings>('/settings'),
    ]);
    setSummary(rep);
    setMenu(m);
    if (m[0] && !newItemCat) setNewItemCat(m[0].id);
    setIngredients(inv);
    setStaff(users);
    setRoles(roleList);
    if (roleList[0] && !newRoleId) setNewRoleId(roleList[0].id);
    setSettings(cfg);
  }, [newItemCat, newRoleId]);

  useEffect(() => {
    const stored = getStoredUser();
    if (!stored) {
      router.push('/');
      return;
    }
    setUser(stored);
    void loadAll();

    const socket = createBranchSocket(stored);
    const refresh = () => void loadAll();
    socket.on(SocketEvents.PAYMENT_COMPLETED, refresh);
    socket.on(SocketEvents.ORDER_CREATED, refresh);
    socket.on(SocketEvents.INVENTORY_LOW_STOCK, (alert: { name: string; quantity: number }) => {
      setToast(`Low stock alert: ${alert.name} (${alert.quantity} left)`);
    });
    return () => {
      socket.disconnect();
    };
  }, [router, loadAll]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const handleAddMenuItem = async (e: FormEvent) => {
    e.preventDefault();
    await apiFetch('/menu/items', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: newItemCat,
        name: newItemName,
        price: Number(newItemPrice),
      }),
    });
    setNewItemName('');
    notify('Menu item created');
    await loadAll();
  };

  const handleToggleItemAvailability = async (id: string, isAvailable: boolean) => {
    await apiFetch(`/menu/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: !isAvailable }),
    });
    await loadAll();
  };

  const handleRestock = async (ingredientId: string, delta: number) => {
    await apiFetch(`/inventory/ingredients/${ingredientId}/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        quantityDelta: delta,
        type: StockMovementType.RESTOCK,
        reason: 'Manager quick restock',
      }),
    });
    notify('Inventory stock updated');
    await loadAll();
  };

  const handleTogglePermission = async (
    role: RoleItem,
    perm: PermissionCode,
  ) => {
    const current = role.permissions.map((p) => p.permission.code);
    const next = current.includes(perm)
      ? current.filter((p) => p !== perm)
      : [...current, perm];
    await apiFetch(`/staff/roles/${role.id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions: next }),
    });
    notify(`Updated ${role.name} permissions`);
    await loadAll();
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/staff', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          email: newEmail || undefined,
          fullName: newFullName,
          password: 'password123',
          pinCode: newPin || undefined,
          roleId: newRoleId,
        }),
      });
      setNewUsername('');
      setNewEmail('');
      setNewFullName('');
      setNewPin('');
      notify('Staff member added');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to add staff member');
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    await apiFetch('/reports/expenses', {
      method: 'POST',
      body: JSON.stringify({
        category: expenseCat,
        description: expenseDesc,
        amount: Number(expenseAmt),
      }),
    });
    setExpenseDesc('');
    setExpenseAmt('');
    notify('Expense recorded');
    await loadAll();
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    await apiFetch('/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        restaurantName: settings.restaurant.name,
        taxId: settings.restaurant.taxId,
        taxRate: Number(settings.restaurant.taxRate),
        currency: settings.restaurant.currency,
        printerHost: settings.printerHost,
        printerPort: Number(settings.printerPort || 9100),
      }),
    });
    notify('Restaurant & printer settings saved');
  };

  const handleTriggerBackup = async () => {
    const res = await apiFetch<{ fileName: string }>('/reports/backup', {
      method: 'POST',
    });
    notify(`Backup saved to local storage: ${res.fileName}`);
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-6 py-4">
        <div>
          <h1 className="text-lg font-bold text-white">
            Manager Dashboard — {settings?.restaurant.name || 'Bistro Local POS'}
          </h1>
          <p className="text-xs text-slate-400">
            Signed in as {user.fullName} ({user.role})
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/cashier"
            className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
          >
            <ShoppingCart className="h-4 w-4" /> Switch to Cashier POS
          </Link>
          <button
            onClick={() => {
              clearSession();
              router.push('/');
            }}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-rose-500 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
      </header>

      {toast && (
        <div className="mx-6 mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
          {toast}
        </div>
      )}

      <nav className="flex flex-wrap gap-2 border-b border-slate-800 bg-slate-900/50 px-6 py-3">
        {[
          { id: 'reports', label: 'Sales & Reports', icon: BarChart3 },
          { id: 'menu', label: 'Menu & Inventory', icon: Package },
          { id: 'staff', label: 'Employees & Permissions', icon: Users },
          { id: 'expenses', label: 'Expenses, Tax & P&L', icon: DollarSign },
          { id: 'settings', label: 'Settings & Backups', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as Tab)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                tab === item.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      <main className="mx-auto max-w-7xl p-6">
        {tab === 'reports' && summary && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Net Revenue', value: `₹${summary.netRevenue.toFixed(2)}` },
                { label: 'Paid Orders', value: String(summary.paidOrdersCount) },
                { label: 'Active Open Orders', value: String(summary.openOrdersCount) },
                { label: 'Net Profit (P&L)', value: `₹${summary.netProfit.toFixed(2)}` },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
                >
                  <p className="text-xs text-slate-400">{kpi.label}</p>
                  <p className="mt-1 text-2xl font-bold text-white">{kpi.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="mb-3 text-sm font-semibold text-white">
                  Payment Methods Breakdown
                </h2>
                <div className="space-y-2 text-sm">
                  {Object.entries(summary.paymentBreakdown).length === 0 ? (
                    <p className="text-slate-400">No payments recorded yet.</p>
                  ) : (
                    Object.entries(summary.paymentBreakdown).map(([method, amt]) => (
                      <div
                        key={method}
                        className="flex justify-between rounded-lg bg-slate-950 px-3 py-2"
                      >
                        <span className="text-slate-300">{method}</span>
                        <span className="font-semibold text-amber-400">
                          ₹{amt.toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="mb-3 text-sm font-semibold text-white">
                  Top Selling Menu Items
                </h2>
                <div className="space-y-2 text-sm">
                  {summary.topItems.length === 0 ? (
                    <p className="text-slate-400">No completed sales yet.</p>
                  ) : (
                    summary.topItems.map((item) => (
                      <div
                        key={item.name}
                        className="flex justify-between rounded-lg bg-slate-950 px-3 py-2"
                      >
                        <span>
                          {item.name} ({item.qty} sold)
                        </span>
                        <span className="font-semibold text-emerald-400">
                          ₹{item.revenue.toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'menu' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-white">Menu Management</h2>
              <form onSubmit={handleAddMenuItem} className="grid grid-cols-3 gap-2">
                <select
                  value={newItemCat}
                  onChange={(e) => setNewItemCat(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                >
                  {menu.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Dish name"
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(e.target.value)}
                    placeholder="Price"
                    required
                    className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950"
                  >
                    Add
                  </button>
                </div>
              </form>

              <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                {menu.map((cat) => (
                  <div key={cat.id}>
                    <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-400">
                      {cat.name}
                    </h3>
                    <div className="space-y-1.5">
                      {cat.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2 text-sm"
                        >
                          <div>
                            <span className="font-medium text-white">{item.name}</span>
                            <span className="ml-2 text-xs text-slate-400">
                              ₹{item.price}
                            </span>
                          </div>
                          <button
                            onClick={() =>
                              void handleToggleItemAvailability(item.id, item.isAvailable)
                            }
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                              item.isAvailable
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {item.isAvailable ? 'Available' : 'Out of Stock'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-white">
                Inventory Stock &amp; Recipe Deductions
              </h2>
              <div className="max-h-[450px] space-y-2 overflow-y-auto">
                {ingredients.map((ing) => {
                  const qty = ing.stock?.quantity ?? 0;
                  const low = qty <= ing.reorderLevel;
                  return (
                    <div
                      key={ing.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-white">{ing.name}</p>
                        <p className="text-xs text-slate-400">
                          Reorder at {ing.reorderLevel} {ing.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`font-semibold ${
                            low ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {qty.toFixed(2)} {ing.unit}
                        </span>
                        <button
                          onClick={() => void handleRestock(ing.id, 5)}
                          className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-amber-400"
                        >
                          +5 {ing.unit}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'staff' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div>
                <h2 className="text-base font-semibold text-white">Staff Accounts</h2>
                <p className="text-xs text-slate-400">
                  Add multiple Waiter IDs · Manager &amp; Cashier share 1 ID · Kitchen uses 1 ID
                </p>
              </div>
              <form onSubmit={handleCreateStaff} className="grid grid-cols-2 gap-2">
                <input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Username"
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Clerk Email (for login)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Full Name"
                  required
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="4-digit PIN (optional)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <select
                    value={newRoleId}
                    onChange={(e) => setNewRoleId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950"
                  >
                    Add
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {staff.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium text-white">{u.fullName}</p>
                      <p className="text-xs text-slate-400">
                        @{u.username} · {u.role.code} · PIN: {u.pinCode || '—'}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-1 text-xs ${
                        u.isActive
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-white">
                Role Permissions Matrix
              </h2>
              <div className="space-y-4">
                {roles.map((role) => {
                  const granted = new Set(role.permissions.map((p) => p.permission.code));
                  return (
                    <div key={role.id} className="rounded-xl bg-slate-950 p-3">
                      <p className="mb-2 text-xs font-bold uppercase text-amber-400">
                        {role.name} ({role.code})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ALL_PERMISSIONS.map((perm) => {
                          const on = granted.has(perm);
                          return (
                            <button
                              key={perm}
                              onClick={() => void handleTogglePermission(role, perm)}
                              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                                on
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-slate-900 text-slate-500 border border-slate-800'
                              }`}
                            >
                              {perm}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'expenses' && summary && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-white">Record Expense</h2>
              <form onSubmit={handleAddExpense} className="space-y-3">
                <input
                  value={expenseCat}
                  onChange={(e) => setExpenseCat(e.target.value)}
                  placeholder="Category (Utilities, Supplies, Rent...)"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  placeholder="Description"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  value={expenseAmt}
                  onChange={(e) => setExpenseAmt(e.target.value)}
                  placeholder="Amount"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-slate-950"
                >
                  Save Expense
                </button>
              </form>

              <div className="space-y-2 pt-2">
                {summary.expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex justify-between rounded-xl bg-slate-950 px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium text-white">{exp.description}</p>
                      <p className="text-xs text-slate-400">{exp.category}</p>
                    </div>
                    <span className="font-semibold text-rose-400">
                      -₹{exp.amount.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="mb-4 text-base font-semibold text-white">
                Tax &amp; Profit / Loss (P&amp;L) Summary
              </h2>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Gross Food &amp; Beverage Sales</span>
                  <span>₹{summary.grossSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Discounts Granted</span>
                  <span className="text-amber-400">-₹{summary.totalDiscounts.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Collected Tax (GST / VAT)</span>
                  <span>₹{summary.totalTax.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Operating Expenses</span>
                  <span className="text-rose-400">-₹{summary.totalExpenses.toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-2 text-lg font-bold">
                  <span>Net Profit</span>
                  <span className={summary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    ₹{summary.netProfit.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'settings' && settings && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveSettings}
              className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
            >
              <h2 className="text-base font-semibold text-white">
                Restaurant &amp; Thermal Printer Settings
              </h2>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Restaurant Name</label>
                <input
                  value={settings.restaurant.name}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      restaurant: { ...settings.restaurant, name: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Tax ID / GSTIN</label>
                  <input
                    value={settings.restaurant.taxId || ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        restaurant: { ...settings.restaurant, taxId: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Tax Rate (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={settings.restaurant.taxRate}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        restaurant: {
                          ...settings.restaurant,
                          taxRate: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Thermal Printer LAN IP
                  </label>
                  <input
                    value={settings.printerHost || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, printerHost: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Printer Port</label>
                  <input
                    type="number"
                    value={settings.printerPort || 9100}
                    onChange={(e) =>
                      setSettings({ ...settings, printerPort: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950"
              >
                Save Configuration
              </button>
            </form>

            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Database className="h-5 w-5 text-amber-400" /> Local Server Backup
              </h2>
              <p className="text-sm text-slate-400">
                Export an offline snapshot of branch orders, menu, inventory, and
                expenses directly into the server&apos;s <code>./storage/backups</code>{' '}
                directory.
              </p>
              <button
                onClick={() => void handleTriggerBackup()}
                className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-5 py-2.5 text-sm font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                Create Local Backup Now
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
