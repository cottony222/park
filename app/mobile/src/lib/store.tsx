import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AppData } from './types.ts';
import * as storage from './storage.ts';
import { reschedule } from './notifications.ts';

interface Store {
  data: AppData;
  ready: boolean;
  update: (fn: (d: AppData) => AppData, opts?: { reschedule?: boolean }) => void;
  resetAll: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(storage.emptyData());
  const [ready, setReady] = useState(false);
  const latest = useRef(data);

  useEffect(() => {
    storage.load().then(d => {
      latest.current = d;
      setData(d);
      setReady(true);
      reschedule(d).catch(() => {});
    });
  }, []);

  const update = useCallback<Store['update']>((fn, opts) => {
    const next = fn(latest.current);
    latest.current = next;
    setData(next);
    storage.save(next).catch(() => {});
    if (opts?.reschedule) reschedule(next).catch(() => {});
  }, []);

  const resetAll = useCallback(async () => {
    await storage.clear();
    const d = storage.emptyData();
    latest.current = d;
    setData(d);
    await reschedule(d).catch(() => {});
  }, []);

  return <Ctx.Provider value={{ data, ready, update, resetAll }}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider가 필요해요');
  return s;
}
