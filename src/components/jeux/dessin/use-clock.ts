'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Horloge alignée sur celle du serveur : chaque réponse du serveur donne `serverNow`, on en déduit l'écart avec l'horloge
 * de cet appareil. Le chronomètre affiche ainsi le même temps restant sur tous les écrans, même si leurs horloges diffèrent.
 */
export function useServerClock() {
  const offset = useRef(0);
  const sync = useCallback((serverNow: number | undefined) => {
    if (typeof serverNow === 'number') offset.current = serverNow - Date.now();
  }, []);
  const now = useCallback(() => Date.now() + offset.current, []);
  return { sync, now };
}

/** Secondes restantes avant `endsAt` (heure du serveur) ; `null` tant que la fin n'est pas connue. */
export function useRemainingSeconds(endsAt: number | null | undefined, now: () => number): number | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (endsAt === null || endsAt === undefined) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  return endsAt === null || endsAt === undefined ? null : Math.max(0, Math.ceil((endsAt - now()) / 1000));
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
