import { useSyncExternalStore } from 'react';

export function createStore<T>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(next: T | ((s: T) => T)) {
      const v = typeof next === 'function' ? (next as (s: T) => T)(state) : next;
      if (Object.is(v, state)) return;
      state = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  };
}
export type Store<T> = ReturnType<typeof createStore<T>>;
/** Select a primitive or a stable reference; components re-render only when that part changes. */
export const useStore = <T, S>(store: Store<T>, pick: (s: T) => S): S => useSyncExternalStore(store.subscribe, () => pick(store.get()));
