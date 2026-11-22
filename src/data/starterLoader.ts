import type { BankWord } from '../types';

// Boshlang'ich so'zlar (~560 KB) asosiy bundle'ga kirmaydi: alohida bo'lak (chunk) sifatida faqat kerak bo'lganda yuklanadi.
let cache: BankWord[] | null = null;
let pending: Promise<BankWord[]> | null = null;

/** Yuklangan bo'lsa — ro'yxat, aks holda null (kutmaydi) */
export const peekStarterWords = (): BankWord[] | null => cache;

export function loadStarterWords(): Promise<BankWord[]> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = import('./starterWords')
      .then(m => (cache = m.STARTER_WORDS))
      .catch(e => {
        pending = null; // keyingi urinishda qayta yuklashga ruxsat
        throw e;
      });
  }
  return pending;
}
