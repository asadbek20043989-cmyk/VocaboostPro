// Umumiy chat (bitta xona). O'qish — Firebase jonli oqimi (realtime.subscribe), yozish — faqat server funksiyasi /api/fn/chat.
import { useSyncExternalStore } from 'react';
import { getTelegramWebApp } from './telegram';
import { getJson, realtimeEnabled, dbReadMode } from './realtime';

export const CHAT_PATH = 'chat/general';
export const CHAT_CFG_PATH = 'config/chat';

export interface ChatMsg {
  id: string;
  uid: string;
  name: string;
  lv?: string;
  text: string;
  ts: number;
  hidden?: boolean;
  re?: ChatReplyRef; // javob bo'lsa — asl xabarning qisqa nusxasi
}

export interface ChatReplyRef {
  id: string;
  uid: string;
  name: string;
  text: string;
}

export interface ChatCfg {
  enabled: boolean;
  maxLen: number;
  rules: string;
  slowSec: number;
  minXp: number;
}

export const DEFAULT_CHAT_CFG: ChatCfg = {
  enabled: true,
  maxLen: 300,
  rules: 'Hurmat bilan muloqot qiling. Haqorat, reklama va havolalar taqiqlanadi.',
  slowSec: 3,
  minXp: 0,
};

/** config/chat dan kelgan xom qiymatni ishlatishga tayyor ko'rinishga keltiradi (server bilan bir xil standartlar) */
export function parseChatCfg(raw: any): ChatCfg {
  const r = raw && typeof raw === 'object' ? raw : {};
  const num = (v: any, d: number, lo: number, hi: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return {
    enabled: r.enabled !== false,
    maxLen: num(r.maxLen, DEFAULT_CHAT_CFG.maxLen, 20, 1000),
    rules: typeof r.rules === 'string' ? r.rules : DEFAULT_CHAT_CFG.rules,
    slowSec: num(r.slowSec, DEFAULT_CHAT_CFG.slowSec, 0, 120),
    minXp: num(r.minXp, 0, 0, 1000000),
  };
}

/** Firebase tugunini (id -> xabar) vaqt bo'yicha tartiblangan ro'yxatga aylantiradi; yashirilgan va yaroqsiz yozuvlar tashlab yuboriladi */
export function toChatList(raw: any): ChatMsg[] {
  if (!raw || typeof raw !== 'object') return [];
  const out: ChatMsg[] = [];
  for (const [id, v] of Object.entries<any>(raw)) {
    if (!v || typeof v !== 'object' || typeof v.text !== 'string' || !v.text || v.hidden) continue;
    const r = v.re && typeof v.re === 'object' && typeof v.re.id === 'string' ? v.re : null;
    out.push({
      id,
      uid: String(v.uid || ''),
      name: String(v.name || "O'quvchi"),
      lv: v.lv ? String(v.lv) : undefined,
      text: v.text,
      ts: Number(v.ts) || 0,
      re: r ? { id: String(r.id), uid: String(r.uid || ''), name: String(r.name || "O'quvchi"), text: String(r.text || '') } : undefined,
    });
  }
  return out.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
}

async function post(body: Record<string, unknown>): Promise<any> {
  const r = await fetch('/api/fn/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, initData: getTelegramWebApp()?.initData || '' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `Xato ${r.status}`);
  return j;
}

/** Xabar yuboradi (replyId bo'lsa — shu xabarga javob). Muvaffaqiyatli bo'lsa serverdagi yakuniy xabarni qaytaradi (ism va daraja serverdan keladi) */
export async function sendChat(uid: string, text: string, replyId?: string): Promise<ChatMsg> {
  const j = await post({ action: 'send', uid, text, ...(replyId ? { reply: replyId } : {}) });
  return j.msg as ChatMsg;
}

// ---------------------------------------------------------------------------------------------
// «Sizga javob keldi» belgisi: chat yopiq bo'lsa ham Liga → Chat va pastki «Liga» tugmasida (N) ko'rinadi.
// Server har bir javob uchun chatRe/<egasi>/<xabarId> = vaqt yozadi; biz shu kichik tugunni siyrak so'raymiz
// (butun chatni emas) — shuning uchun arzon. Oxirgi ko'rilgan vaqt qurilmada saqlanadi.
// ---------------------------------------------------------------------------------------------
const SEEN_KEY = (uid: string) => `vb_chat_seen_v1:${uid}`;
let unread = 0;
let watchUid = '';
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

const readSeen = (uid: string): number => {
  try {
    return Number(localStorage.getItem(SEEN_KEY(uid))) || 0;
  } catch {
    return 0;
  }
};
const writeSeen = (uid: string, ts: number) => {
  try {
    localStorage.setItem(SEEN_KEY(uid), String(ts));
  } catch {
    /* ignore */
  }
};
const setUnread = (n: number) => {
  if (n === unread) return;
  unread = n;
  emit();
};

/** Hozirgacha ko'rilmagan javoblar soni (chatRe tugunidan) */
export const countUnseenReplies = (raw: any, seen: number): number => {
  if (!raw || typeof raw !== 'object') return 0;
  let n = 0;
  for (const v of Object.values<any>(raw)) if (Number(v) > seen) n++;
  return n;
};

async function pollReplies() {
  if (!watchUid || !realtimeEnabled) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  try {
    const v = await getJson(`chatRe/${watchUid}`);
    if (watchUid) setUnread(countUnseenReplies(v, readSeen(watchUid)));
  } catch {
    /* tarmoq yo'q — keyingi safar */
  }
}

/** Ilova ochiq turgan paytda javoblarni kuzatadi (90 s; sekin proksi rejimida 150 s). Qaytgan funksiya kuzatuvni to'xtatadi */
export function startChatWatch(uid: string): () => void {
  if (!uid || !realtimeEnabled) return () => {};
  watchUid = uid;
  const first = setTimeout(pollReplies, 2500); // ilova ochilishi bilan raqobatlashmaslik uchun biroz kechikish
  let timer: ReturnType<typeof setTimeout>;
  const loop = () => {
    timer = setTimeout(async () => {
      await pollReplies();
      loop();
    }, dbReadMode() === 'proxy' ? 150000 : 90000);
  };
  loop();
  const onVis = () => !document.hidden && pollReplies();
  document.addEventListener('visibilitychange', onVis);
  return () => {
    clearTimeout(first);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVis);
    if (watchUid === uid) watchUid = '';
  };
}

/** Chat ochilganda: hamma javoblar ko'rildi deb belgilanadi (belgi (N) yo'qoladi) */
export function markChatSeen(uid: string, upTo = Date.now()) {
  if (!uid) return;
  writeSeen(uid, Math.max(readSeen(uid), upTo));
  setUnread(0);
}

export const useChatUnread = (): number =>
  useSyncExternalStore(
    cb => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    () => unread,
    () => 0,
  );
