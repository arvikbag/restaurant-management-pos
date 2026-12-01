export interface QueuedMutation {
  id: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  createdAt: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getLocalStorage(): StorageLike | null {
  const g = globalThis as unknown as { localStorage?: StorageLike };
  return g.localStorage ?? null;
}

/**
 * Persists failed network mutations locally (localStorage) and replays them
 * in FIFO order once connectivity to the local NestJS server is restored.
 */
export class OfflineMutationQueue {
  constructor(private readonly storageKey: string) {}

  list(): QueuedMutation[] {
    const storage = getLocalStorage();
    if (!storage) return [];
    try {
      const raw = storage.getItem(this.storageKey);
      return raw ? (JSON.parse(raw) as QueuedMutation[]) : [];
    } catch {
      return [];
    }
  }

  enqueue(mutation: Omit<QueuedMutation, 'id' | 'createdAt'>): QueuedMutation {
    const entry: QueuedMutation = {
      ...mutation,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [...this.list(), entry];
    this.save(next);
    return entry;
  }

  async flush(
    sender: (mutation: QueuedMutation) => Promise<void>,
  ): Promise<{ sent: number; remaining: number }> {
    const queue = this.list();
    let sent = 0;
    const remaining: QueuedMutation[] = [];

    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      try {
        await sender(item);
        sent += 1;
      } catch {
        remaining.push(...queue.slice(i));
        break;
      }
    }

    this.save(remaining);
    return { sent, remaining: remaining.length };
  }

  private save(items: QueuedMutation[]): void {
    const storage = getLocalStorage();
    if (!storage) return;
    storage.setItem(this.storageKey, JSON.stringify(items));
  }
}
