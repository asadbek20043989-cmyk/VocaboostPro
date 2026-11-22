import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send, RefreshCw, ArrowDown, Ban, Reply, X, CornerUpLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { subscribe, getJson, realtimeEnabled, dbReadMode } from '../services/realtime';
import { CHAT_PATH, CHAT_CFG_PATH, ChatMsg, ChatCfg, DEFAULT_CHAT_CFG, parseChatCfg, toChatList, sendChat, markChatSeen } from '../services/chat';
import { triggerHaptic } from '../services/telegram';
import { CosAvatar, CosName } from './Cosmetics';

const timeOf = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayOf = (ts: number) => new Date(ts).toDateString();
const dayLabel = (ts: number) => {
  const d = new Date(ts);
  const t = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === t.toDateString()) return 'Bugun';
  if (d.toDateString() === y.toDateString()) return 'Kecha';
  return d.toLocaleDateString([], { day: 'numeric', month: 'long' });
};
const short = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// Bloklangan foydalanuvchilar faqat shu qurilmada saqlanadi: ularning xabarlari sizga ko'rinmaydi
const BLOCK_KEY = 'vb_chat_blocked_v1';
const loadBlocked = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 500) : [];
  } catch {
    return [];
  }
};
const SEEN_KEY = (uid: string) => `vb_chat_seen_v1:${uid}`;
const readSeen = (uid: string) => {
  try {
    return Number(localStorage.getItem(SEEN_KEY(uid))) || 0;
  } catch {
    return 0;
  }
};

export const ChatTab: React.FC = () => {
  const { accountId, leagueUsers, isTelegram } = useApp();
  const [raw, setRaw] = useState<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [live, setLive] = useState(true);
  const [cfg, setCfg] = useState<ChatCfg>(DEFAULT_CHAT_CFG);
  const [sent, setSent] = useState<ChatMsg[]>([]); // yuborilgan, lekin jonli oqimda hali ko'rinmagan o'z xabarlarim
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [selected, setSelected] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null);
  const [flash, setFlash] = useState('');
  const [blocked, setBlocked] = useState<string[]>(loadBlocked);
  const [away, setAway] = useState(false); // pastdan uzoqlashgan — yangi xabarlar tugmasi uchun
  const [pending, setPending] = useState<string[]>([]); // menga yozilgan, hali ochib ko'rilmagan javoblar (xabar ID lari)
  const boxRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const lastCount = useRef(0);
  const seenAtOpen = useRef(readSeen(accountId)); // chat ochilgan paytdagi «oxirgi ko'rilgan» vaqt
  const touch = useRef<{ x: number; y: number; id: string } | null>(null);

  // Jonli obuna faqat chat ochiq turganda ishlaydi (Liga ichidan chiqilsa uziladi — ulanishlar tejaladi)
  useEffect(() => {
    const off = subscribe(
      CHAT_PATH,
      v => {
        setRaw(v);
        setLoaded(true);
      },
      setLive,
    );
    return off;
  }, []);

  // Sozlamalar (yoqilgan/o'chirilgan, uzunlik, qoidalar) — bir marta olinadi
  useEffect(() => {
    let dead = false;
    getJson(CHAT_CFG_PATH)
      .then(v => !dead && setCfg(parseChatCfg(v)))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);

  const list = useMemo(() => {
    const base = toChatList(raw);
    const have = new Set(base.map(m => m.id));
    const extra = sent.filter(m => !have.has(m.id));
    const all = extra.length ? [...base, ...extra].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1)) : base;
    return blocked.length ? all.filter(m => m.uid === accountId || !blocked.includes(m.uid)) : all;
  }, [raw, sent, blocked, accountId]);

  const byMsgId = useMemo(() => {
    const m = new Map<string, ChatMsg>();
    list.forEach(x => m.set(x.id, x));
    return m;
  }, [list]);

  // Menga yozilgan javoblar: chat ochilganda ko'rinadigan (yangi) javoblar «(N)» chipida turadi, belgi esa darhol tozalanadi
  const myReplies = useMemo(() => list.filter(m => m.re && m.re.uid === accountId && m.uid !== accountId), [list, accountId]);
  useEffect(() => {
    if (!loaded) return;
    const fresh = myReplies.filter(m => m.ts > seenAtOpen.current).map(m => m.id);
    setPending(p => {
      const merged = Array.from(new Set([...p, ...fresh]));
      return merged.length === p.length ? p : merged;
    });
    markChatSeen(accountId, Math.max(Date.now(), ...myReplies.map(m => m.ts)));
  }, [loaded, myReplies, accountId]);

  const saveBlocked = (next: string[]) => {
    setBlocked(next);
    try {
      localStorage.setItem(BLOCK_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const blockUser = (uid: string, name: string) => {
    setSelected('');
    if (!blocked.includes(uid)) saveBlocked([...blocked, uid]);
    if (replyTo?.uid === uid) setReplyTo(null);
    setInfo(`${name || 'Foydalanuvchi'} bloklandi — uning xabarlari sizga ko‘rinmaydi`);
  };

  // Jonli oqimga yetib kelgan xabarlarni "yuborilgan" ro'yxatdan olib tashlaymiz
  useEffect(() => {
    if (!sent.length || !raw) return;
    const left = sent.filter(m => !raw[m.id]);
    if (left.length !== sent.length) setSent(left);
  }, [raw, sent]);

  // Boshqa foydalanuvchilarning bezaklari (ramka, ism rangi) — ligadagi yozuvdan
  const byId = useMemo(() => {
    const m = new Map<string, (typeof leagueUsers)[number]>();
    leagueUsers.forEach(u => m.set(u.id, u));
    return m;
  }, [leagueUsers]);

  const scrollDown = useCallback((smooth = false) => {
    const el = boxRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    stick.current = true;
    setAway(false);
  }, []);

  useEffect(() => {
    const grew = list.length > lastCount.current;
    const lastIsMine = list.length > 0 && list[list.length - 1].uid === accountId;
    if (stick.current || (grew && lastIsMine)) scrollDown();
    else if (grew) setAway(true);
    lastCount.current = list.length;
  }, [list, accountId, scrollDown]);

  const onScroll = () => {
    const el = boxRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = near;
    if (near) setAway(false);
  };

  // Matn maydoni matnga qarab o'sadi (3 qatorgacha)
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 112) + 'px';
  }, [text]);

  const startReply = (m: ChatMsg) => {
    triggerHaptic('selection');
    setReplyTo(m);
    setSelected('');
    setErr('');
    setTimeout(() => taRef.current?.focus({ preventScroll: true }), 30);
  };

  const jumpTo = (id: string) => {
    const el = boxRef.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`);
    if (!el) {
      setInfo('Asl xabar topilmadi (eski yoki o‘chirilgan)');
      setTimeout(() => setInfo(''), 2500);
      return;
    }
    triggerHaptic('light');
    stick.current = false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    setTimeout(() => setFlash(f => (f === id ? '' : f)), 1600);
  };

  const jumpToReply = () => {
    const id = pending[0];
    if (!id) return;
    setPending(p => p.slice(1));
    jumpTo(id);
  };

  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr('');
    setInfo('');
    try {
      const msg = await sendChat(accountId, t, replyTo?.id);
      triggerHaptic('light');
      setText('');
      setReplyTo(null);
      setPending([]);
      if (msg) setSent(s => [...s, msg]);
      stick.current = true;
    } catch (e: any) {
      triggerHaptic('error');
      setErr(String(e?.message || 'Yuborib bo‘lmadi'));
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    triggerHaptic('selection');
    try {
      setRaw(await getJson(CHAT_PATH));
      setLoaded(true);
    } catch {
      setErr('Yangilab bo‘lmadi. Internetni tekshiring');
    }
  };

  // Barmoq o'ngga surilsa — javob berish (Telegram kabi)
  const onTouchStart = (e: React.TouchEvent, id: string) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, id };
  };
  const onTouchEnd = (e: React.TouchEvent, m: ChatMsg) => {
    const s = touch.current;
    touch.current = null;
    if (!s || s.id !== m.id || m.uid === accountId || !cfg.enabled) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = Math.abs(t.clientY - s.y);
    if (dx > 56 && dy < 28) startReply(m);
  };

  const slowProxy = realtimeEnabled && dbReadMode() === 'proxy';
  const disabled = !cfg.enabled;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <span className={`inline-block w-2 h-2 rounded-full ${live && realtimeEnabled ? 'bg-emerald-400' : 'bg-slate-500 animate-pulse'}`} />
          {!realtimeEnabled ? 'Chat sozlanmagan' : live ? 'Umumiy chat · jonli' : 'Ulanmoqda…'}
        </div>
        <button type="button" onClick={refresh} className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-800 flex items-center justify-center" aria-label="Yangilash" title="Yangilash">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {cfg.rules && <p className="text-[11px] leading-snug text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">📌 {cfg.rules}</p>}
      {slowProxy && <p className="text-[11px] text-slate-500 px-1">Aloqa sekin rejimda: yangi xabarlar ko‘rinishi uchun yangilash tugmasini bosing.</p>}

      <div className="relative">
        <div ref={boxRef} onScroll={onScroll} className="h-[52vh] min-h-[280px] max-h-[520px] overflow-y-auto overscroll-contain rounded-2xl bg-[#151C28] border border-slate-800 p-3 space-y-2">
          {!loaded && <p className="text-center text-xs text-slate-500 py-10">Yuklanmoqda…</p>}
          {loaded && list.length === 0 && <p className="text-center text-sm text-slate-400 py-10">Hali xabar yo‘q. Birinchi bo‘ling! 👋</p>}
          {list.map((m, i) => {
            const mine = m.uid === accountId;
            const prev = list[i - 1];
            const newDay = !prev || dayOf(prev.ts) !== dayOf(m.ts);
            const grouped = !!prev && !newDay && prev.uid === m.uid && m.ts - prev.ts < 120000 && !m.re;
            const u = byId.get(m.uid);
            const open = selected === m.id;
            const toMe = !!m.re && m.re.uid === accountId && !mine;
            const orig = m.re ? byMsgId.get(m.re.id) : undefined;
            return (
              <React.Fragment key={m.id}>
                {newDay && <div className="text-center text-[10px] font-semibold text-slate-500 py-1">{dayLabel(m.ts)}</div>}
                <div data-mid={m.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''} ${grouped ? 'mt-0.5' : ''} rounded-xl transition-colors duration-500 ${flash === m.id ? 'bg-amber-400/20' : ''}`}>
                  <div className="w-8 shrink-0">{!mine && !grouped && <CosAvatar src={u?.avatar} name={m.name} cos={u?.cos} size={32} className="w-8 h-8" />}</div>
                  <div className={`max-w-[78%] min-w-0 flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {!mine && !grouped && (
                      <div className="flex items-center gap-1.5 mb-0.5 px-1 min-w-0">
                        <span className="text-[11px] font-bold truncate">
                          <CosName name={m.name} cos={u?.cos} />
                        </span>
                        {m.lv && <span className="text-[9px] font-bold text-slate-400 bg-slate-800 rounded px-1 py-px">{m.lv}</span>}
                      </div>
                    )}
                    <div
                      onTouchStart={e => onTouchStart(e, m.id)}
                      onTouchEnd={e => onTouchEnd(e, m)}
                      className={`text-left text-[13px] leading-snug px-3 py-1.5 rounded-2xl break-words whitespace-pre-wrap max-w-full ${
                        mine ? 'bg-amber-500 text-slate-950 rounded-br-md' : 'bg-slate-800 text-slate-100 rounded-bl-md'
                      } ${toMe ? 'ring-2 ring-amber-400/70' : ''} ${mine ? '' : 'cursor-pointer'}`}
                      onClick={() => {
                        if (mine) return;
                        setSelected(open ? '' : m.id);
                      }}
                    >
                      {m.re && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            jumpTo(m.re!.id);
                          }}
                          className={`block w-full text-left mb-1 rounded-lg border-l-[3px] px-2 py-1 text-[11px] leading-tight ${
                            mine ? 'bg-black/10 border-slate-900/60 text-slate-900/80' : 'bg-black/25 border-amber-400/80 text-slate-300'
                          }`}
                        >
                          <span className={`block font-bold truncate ${mine ? 'text-slate-900' : 'text-amber-300'}`}>{m.re.uid === accountId ? 'Siz' : orig?.name || m.re.name}</span>
                          <span className="block truncate opacity-90">{short(orig?.text || m.re.text, 70)}</span>
                        </button>
                      )}
                      {m.text}
                    </div>
                    <div className="flex items-center gap-2 px-1 mt-0.5">
                      <span className="text-[9px] text-slate-500">{timeOf(m.ts)}</span>
                      {toMe && <span className="text-[9px] font-bold text-amber-400">↩ sizga javob</span>}
                      {open && !mine && !disabled && (
                        <button type="button" onClick={() => startReply(m)} className="text-[10px] font-semibold flex items-center gap-1 text-amber-300">
                          <Reply className="w-3 h-3" />
                          Javob
                        </button>
                      )}
                      {open && !mine && (
                        <button type="button" onClick={() => blockUser(m.uid, m.name)} className="text-[10px] font-semibold flex items-center gap-1 text-slate-400">
                          <Ban className="w-3 h-3" />
                          Bloklash
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        {pending.length > 0 && (
          <button type="button" onClick={jumpToReply} className="absolute top-3 right-3 flex items-center gap-1 text-[11px] font-bold bg-amber-500 text-slate-950 rounded-full px-3 py-1.5 shadow-lg">
            <CornerUpLeft className="w-3.5 h-3.5" /> Javoblar ({pending.length})
          </button>
        )}
        {away && (
          <button type="button" onClick={() => scrollDown(true)} className="absolute bottom-3 right-3 flex items-center gap-1 text-[11px] font-bold bg-amber-500 text-slate-950 rounded-full px-3 py-1.5 shadow-lg">
            <ArrowDown className="w-3.5 h-3.5" /> Yangi xabarlar
          </button>
        )}
      </div>

      {blocked.length > 0 && (
        <p className="text-[11px] text-slate-500 px-1">
          Bloklanganlar: {blocked.length} ta ·{' '}
          <button type="button" onClick={() => saveBlocked([])} className="underline text-slate-400">
            hammasini ochish
          </button>
        </p>
      )}
      {err && <p className="text-[11px] text-red-400 px-1">{err}</p>}
      {info && <p className="text-[11px] text-emerald-400 px-1">{info}</p>}
      {!isTelegram && realtimeEnabled && <p className="text-[11px] text-slate-500 px-1">Xabar yozish uchun ilovani Telegram orqali oching.</p>}

      {disabled ? (
        <p className="text-center text-xs text-slate-400 bg-[#151C28] border border-slate-800 rounded-2xl py-3">Chat vaqtincha o‘chirilgan.</p>
      ) : (
        <div className="space-y-1.5">
          {replyTo && (
            <div className="flex items-center gap-2 rounded-xl bg-[#151C28] border border-amber-500/30 border-l-[3px] border-l-amber-400 px-3 py-1.5">
              <Reply className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0 flex-1 text-[11px] leading-tight">
                <div className="font-bold text-amber-300 truncate">{replyTo.name} ga javob</div>
                <div className="text-slate-400 truncate">{short(replyTo.text, 80)}</div>
              </div>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Javobni bekor qilish" className="w-6 h-6 rounded-lg text-slate-400 hover:bg-slate-800 flex items-center justify-center shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <textarea
                ref={taRef}
                value={text}
                onChange={e => {
                  setText(e.target.value.slice(0, cfg.maxLen));
                  if (err) setErr('');
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && window.matchMedia?.('(hover: hover)').matches) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                maxLength={cfg.maxLen}
                placeholder={replyTo ? 'Javobingizni yozing…' : 'Xabar yozing…'}
                className="w-full resize-none rounded-2xl bg-[#151C28] border border-slate-800 px-3 py-2.5 text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60 max-h-28"
              />
              {text.length > cfg.maxLen * 0.8 && <div className="text-right text-[10px] text-slate-500 px-1">{text.length}/{cfg.maxLen}</div>}
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={busy || !text.trim()}
              aria-label="Yuborish"
              className="shrink-0 w-10 h-10 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center disabled:opacity-40 active:scale-95 transition-transform"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
