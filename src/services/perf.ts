// Ishlash tezligi: «Yengil rejim». Zaif telefonlarda bezak animatsiyalari, blur va soyalar o'chiriladi (html.vb-lite).
//   auto (sukut) — qurilma zaif bo'lsa yoki ilova qotayotganini sezsa o'zi yoqadi; on — doim yoqilgan; off — doim to'liq.
import { useSyncExternalStore } from 'react';

export type PerfPref = 'auto' | 'on' | 'off';
const PREF_KEY = 'vb_perf_pref_v1';
const AUTO_KEY = 'vb_perf_auto_v1'; // monitor qotishni sezib yoqqan bo'lsa '1'
const listeners = new Set<() => void>();

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

export const getPerfPref = (): PerfPref => {
  const v = ls.get(PREF_KEY);
  return v === 'on' || v === 'off' ? v : 'auto';
};

/** Qurilma zaifmi? (kam yadro / kam xotira / trafik tejash / harakatni kamaytirish) */
function weakDevice(): boolean {
  try {
    const n = navigator as any;
    if (n.connection?.saveData) return true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    if (typeof n.deviceMemory === 'number' && n.deviceMemory <= 3) return true;
    if (typeof n.hardwareConcurrency === 'number' && n.hardwareConcurrency <= 3) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export const isLite = (): boolean => {
  const p = getPerfPref();
  if (p === 'on') return true;
  if (p === 'off') return false;
  return ls.get(AUTO_KEY) === '1' || weakDevice();
};

const apply = () => document.documentElement.classList.toggle('vb-lite', isLite());

export function setPerfPref(p: PerfPref): void {
  ls.set(PREF_KEY, p);
  if (p !== 'auto') ls.set(AUTO_KEY, '0');
  apply();
  listeners.forEach(l => l());
}

// Qotishni sezuvchi: ilova ochilgach ~2 daqiqa davomida kadrlar orasidagi uzilishlarni sanaydi.
// 100 ms dan uzoq kadr "qotish" hisoblanadi; juda ko'p bo'lsa yengil rejim yoqiladi.
function watchJank() {
  if (getPerfPref() !== 'auto' || isLite() || typeof requestAnimationFrame !== 'function') return;
  let last = 0;
  let jank = 0;
  let frames = 0;
  const started = performance.now();
  const loop = (t: number) => {
    if (document.hidden) {
      last = 0;
    } else {
      if (last) {
        const d = t - last;
        frames++;
        if (d > 100 && d < 1500) jank++; // 1.5 s+ — fon/bloklanish, hisobga olinmaydi
      }
      last = t;
    }
    if (jank >= 14 && frames > 120) {
      ls.set(AUTO_KEY, '1');
      apply();
      listeners.forEach(l => l());
      return;
    }
    if (t - started < 120000) requestAnimationFrame(loop);
  };
  setTimeout(() => requestAnimationFrame(loop), 4000); // ochilish paytidagi og'ir ish hisobga olinmasin
}

export function initPerf(): void {
  apply();
  watchJank();
}

export const usePerfPref = (): [PerfPref, boolean] => {
  const pref = useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getPerfPref,
    () => 'auto' as PerfPref,
  );
  return [pref, isLite()];
};
