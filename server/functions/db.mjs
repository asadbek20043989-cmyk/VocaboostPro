// Firebase Realtime Database xavfsiz server proksisi.
// Barcha yozish va o'chirish amallari server siri (FIREBASE_DB_SECRET) orqali va
// Telegram initData imzosi tasdiqlangandan so'ng amalga oshiriladi.
// Begona shaxslar boshqa foydalanuvchilarning hisoblarini o'chira yoki soxtalashtira olmaydi.
import { createHash } from 'node:crypto';
import { verifyInitData } from '../lib/tg.mjs';

const ALLOWED = /^(leaderboard|state|duels|bduels|bq|bweek|challenges|config|certs|words|packs|hall|chat|chatRe)(\/[A-Za-z0-9_\-:.@+]{1,200}){0,6}$/;
const MAX_BODY = 300 * 1024;

// ---- Reyting (leaderboard) anti-cheat chegaralari ----
// XP mijozdan keladi, shuning uchun yangi qiymat avvalgisidan ma'lum tezlikdan ko'p oshib ketmaydi (oshsa — qirqiladi, rad etilmaydi).
const XP_BURST = 2500; // bir yozishda ruxsat etilgan "zaxira"
const XP_PER_HOUR = 1000; // barqaror o'sish tezligi (soatiga XP)
const XP_MAX_HOURS = 24 * 7; // uzoq oflayn ishlagan foydalanuvchi uchun hisoblanadigan eng ko'p vaqt
const XP_FIRST = 5000; // reytingda yozuvi yo'q hisobning birinchi yozuvi uchun eng ko'p XP
const STREAK_FIRST = 1000;
const NUM_LIMITS = { learned: 100000, mastered: 100000, co: 1000000000, sv: 1000, wpd: 500 };
// Faqat server/admin yozadigan maydonlar — ilova ularni yoza olmaydi (aks holda admin cheklovini o'zi bekor qilib yuborardi)
const SERVER_OWNED = ['off', 'adj', 'adjV', 'refs', 'hasGrant', 'hidden', 'deleted', 'sxt', 'sxa', 'xg', 'sxg'];

// ---- Brauzer (web_) hisoblari: birinchi yozgan egasi bo'ladi (TOFU). Sir qurilmada saqlanadi, bazada faqat xesh turadi ----
const webOk = new Map();
async function webAuthOk(base, dbSecret, uid, webSecret) {
  if (process.env.WEB_ACCOUNT_AUTH === 'off' || !dbSecret) return true;
  if (!/^[A-Za-z0-9]{16,64}$/.test(String(webSecret || ''))) return false;
  const h = createHash('sha256').update(`${uid}:${webSecret}`).digest('hex');
  const c = webOk.get(uid);
  if (c && c.h === h && Date.now() - c.t < 5 * 60 * 1000) return true;
  const url = `${base}/webAuth/${encodeURIComponent(uid)}.json?auth=${encodeURIComponent(dbSecret)}`;
  const g = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' } });
  if (!g.ok) throw new Error('webAuth ' + g.status);
  const etag = g.headers.get('etag') || 'null_etag';
  let cur = await g.json();
  if (cur == null) {
    const p = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'if-match': etag }, body: JSON.stringify(h) });
    if (p.ok) cur = h;
    else if (p.status === 412) {
      const g2 = await fetch(url);
      cur = g2.ok ? await g2.json() : null;
    } else throw new Error('webAuth ' + p.status);
  }
  if (cur === h) {
    webOk.set(uid, { h, t: Date.now() });
    return true;
  }
  return false;
}
// Umumiy ma'lumotlar uchun CDN kesh muddati (soniya)
const SHARED_TTL = { leaderboard: 30, config: 30, challenges: 30, words: 600, packs: 600, hall: 3600 };

const reply = (status, body) => ({
  statusCode: status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-telegram-init-data, x-account-id, x-web-secret',
    'Access-Control-Allow-Methods': 'GET, PUT, PATCH, DELETE, OPTIONS',
  },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

export const handler = async event => {
  if (event.httpMethod === 'OPTIONS') return reply(200, { ok: true });

  const base = String(process.env.FIREBASE_DB_URL || process.env.VITE_FIREBASE_DB_URL || '').replace(/\/$/, '');
  const secret = process.env.FIREBASE_DB_SECRET;
  if (!base) return reply(503, { error: 'Baza manzili sozlanmagan' });

  let method = String(event.httpMethod || 'GET').toUpperCase();
  if (!['GET', 'PUT', 'PATCH', 'DELETE'].includes(method)) return reply(405, { error: 'Usul ruxsat etilmagan' });

  const path = String(event.queryStringParameters?.p || '').replace(/^\/+|\/+$/g, '');
  if (!ALLOWED.test(path) || path.includes('..')) return reply(400, { error: "Yo'l ruxsat etilmagan" });

  const parts = path.split('/');
  const root = parts[0];
  const targetId = parts[1] || '';

  // Xavfsizlik: yozish faqat ilova yozadigan tugunlarga ruxsat. config/words/packs/certs/hall ga FAQAT admin.mjs yozadi.
  // Yo'l ildizning o'zi bo'la olmaydi (butun reytingni yoki boshqalar yozuvini almashtirib bo'lmasin),
  // leaderboard/<id> dan chuqurroq yozish ham yopiq (adj, refs, hasGrant kabi maydonlarni chetlab o'tmasligi uchun).
  if (method !== 'GET') {
    const WRITABLE = new Set(['leaderboard', 'state', 'duels', 'bduels', 'challenges']);
    if (!WRITABLE.has(root)) return reply(403, { error: 'Bu tugunga yozish taqiqlangan' });
    if (parts.length < 2) return reply(403, { error: "Ildizga yozib bo'lmaydi" });
    if (root === 'leaderboard' && parts.length !== 2) return reply(403, { error: "Reyting yozuvi faqat butun holda yangilanadi" });
  }

  // Xavfsizlik: DELETE amali faqat eskirgan sub-kalitlarni (masalan: state/<uid>/srs_<epoch>) tozalash uchun ruxsat etiladi.
  // Butun boshli hisob yoki begona tugunlarni o'chirish qat'iyan taqiqlanadi!
  if (method === 'DELETE') {
    if (root !== 'state' || parts.length < 3 || !parts[2].startsWith('srs_')) {
      return reply(403, { error: "Ildiz hisobni o'chirishga ruxsat yo'q" });
    }
  }

  const token = process.env.BOT_TOKEN;
  const initData = event.headers['x-telegram-init-data'] || event.queryStringParameters?.initData;
  const webSecret = event.headers['x-web-secret'] || '';
  let authenticatedTgId = null;
  if (token && initData) {
    const user = verifyInitData(initData, token);
    if (user && user.id) authenticatedTgId = String(user.id);
  }
  // uid egasi ekanini tekshiradi: tg_ — Telegram imzosi bilan, web_ — qurilma siri bilan. Boshqa shakldagi ID lar yopiq.
  // Natija: null — mumkin, aks holda javob (reply) obyekti
  const checkOwner = async uid => {
    if (uid.startsWith('tg_')) {
      if (!token) return reply(503, { error: 'Server sozlanmagan (BOT_TOKEN yo‘q)' });
      if (!authenticatedTgId || authenticatedTgId !== uid.replace(/^tg_/, '')) return reply(401, { error: 'Telegram imzosi tasdiqlanmadi yoki hisob boshqaga tegishli' });
      return null;
    }
    if (/^web_[A-Za-z0-9]{3,40}$/.test(uid)) {
      try {
        return (await webAuthOk(base, secret, uid, webSecret)) ? null : reply(401, { error: 'Brauzer hisobi siri mos kelmadi. Hisobni yangi havola orqali ulang' });
      } catch (e) {
        return reply(502, { error: 'Hisobni tekshirib bo‘lmadi' });
      }
    }
    return reply(401, { error: 'Hisob turi noma’lum' });
  };

  // Ixtiyoriy: butun progress (state/<uid>) ni boshqalar o'qiy olmasin (STATE_PRIVATE=1 va Firebase qoidalarida state ni yopish bilan birga)
  if (method === 'GET' && root === 'state' && process.env.STATE_PRIVATE === '1') {
    const denied = targetId ? await checkOwner(targetId) : reply(403, { error: 'Ildizni o‘qib bo‘lmaydi' });
    if (denied) return denied;
  }

  if (method !== 'GET') {
    // Xavfsizlik: BOT_TOKEN bo'lmasa imzoni tekshirib bo'lmaydi — yozish butunlay yopiladi (faqat mahalliy sinov uchun ALLOW_UNSIGNED_WRITES=1)
    if (!token && process.env.ALLOW_UNSIGNED_WRITES !== '1') {
      return reply(503, { error: 'Server sozlanmagan: BOT_TOKEN yo‘q, yozish o‘chirilgan' });
    }
    const unsigned = !token; // faqat ALLOW_UNSIGNED_WRITES=1 bilan mahalliy sinov

    // 1. Hisob egasi tekshiruvi (root = leaderboard/state — targetId)
    if (!unsigned && (root === 'leaderboard' || root === 'state')) {
      const denied = await checkOwner(targetId);
      if (denied) return denied;
    }

    // Do'st duellari: o'yinchi (players/<uid>), raund (rounds/rN/<uid>) va natija (res/rN/<uid>) faqat o'z egasi tomonidan yoziladi
    if (root === 'bduels') {
      const seg = parts[2];
      const uidSeg = seg === 'players' ? parts[3] : seg === 'rounds' || seg === 'res' ? parts[4] : '';
      if (seg !== 'meta' && !uidSeg) return reply(403, { error: 'Duel yo\'li noto\'g\'ri' });
      if (uidSeg && !unsigned) {
        const denied = await checkOwner(uidSeg);
        if (denied) return denied;
      }
    }

    // Global Blitz xonalari (server ochgan, `bglobal/<kod>` bor): o'yinchilar, meta va NATIJA ni mijoz yozolmaydi —
    // natija faqat /api/fn/bq (submit) orqali, serverda javoblardan hisoblanadi. Faqat savollar (rounds) mijozdan yoziladi.
    if (root === 'bduels' && ['res', 'players', 'meta'].includes(parts[2])) {
      let isGlobal = false;
      try {
        const gr = await fetch(`${base}/bglobal/${encodeURIComponent(parts[1])}/ts.json${secret ? `?auth=${encodeURIComponent(secret)}` : ''}`);
        if (!gr.ok) return reply(502, { error: 'Xona holatini tekshirib bo‘lmadi' }); // noaniq bo'lsa yozishga ruxsat bermaymiz
        isGlobal = (await gr.json()) != null;
      } catch {
        return reply(502, { error: 'Xona holatini tekshirib bo‘lmadi' });
      }
      if (isGlobal) return reply(403, { error: 'Global Blitz natijasi faqat server orqali yoziladi' });
    }

    // Duellar va chellenjlarda o'yinchilar yozuvi tekshiruvi
    if ((root === 'duels' || root === 'challenges') && parts[2] === 'players' && parts[3]) {
      const playerUid = parts[3];
      if (!unsigned) {
        const denied = await checkOwner(playerUid);
        if (denied) return denied;
      }
    }
  }

  let body;
  if (method === 'PUT' || method === 'PATCH') {
    body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
    if (!body || body.length > MAX_BODY) return reply(413, { error: 'Ma’lumot hajmi xato' });

    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return reply(400, { error: 'JSON formati xato' });
    }

    // Anti-cheat & validatsiya
    if (root === 'leaderboard' && parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parts.length === 2) {
      // Reyting yozuvi HAR DOIM qo'shib (PATCH) yoziladi: PUT butun yozuvni almashtirib adj/refs/off/hidden kabi server maydonlarini o'chirib yuborardi
      method = 'PATCH';
      for (const k of SERVER_OWNED) delete parsed[k];
      if (parsed.xpOffset !== undefined && Number(parsed.xpOffset) !== 0) delete parsed.xpOffset; // noldan boshqa ofsetni faqat admin qo'yadi
      for (const [k, max] of Object.entries(NUM_LIMITS)) {
        if (parsed[k] === undefined) continue;
        const v = Number(parsed[k]);
        if (!Number.isFinite(v) || v < 0) delete parsed[k];
        else parsed[k] = Math.min(Math.round(v), max);
      }
      if (parsed.xp !== undefined) {
        const xpNum = Number(parsed.xp);
        if (!Number.isFinite(xpNum) || xpNum < 0 || xpNum > 100000000) {
          return reply(400, { error: "XP miqdori noto'g'ri" });
        }
      }
      if (parsed.streak !== undefined) {
        const streakNum = Number(parsed.streak);
        if (!Number.isFinite(streakNum) || streakNum < 0 || streakNum > 10000) {
          return reply(400, { error: "Streak noto'g'ri" });
        }
      }
      // XP / streak o'sish tezligi chegarasi (oldingi qabul qilingan qiymatga nisbatan)
      if (parsed.xp !== undefined || parsed.streak !== undefined) {
        let prev = null;
        try {
          const pr = await fetch(`${base}/${path}.json${secret ? `?auth=${encodeURIComponent(secret)}` : ''}`);
          if (!pr.ok) return reply(502, { error: 'Reyting yozuvini tekshirib bo‘lmadi' });
          prev = await pr.json();
        } catch {
          return reply(502, { error: 'Reyting yozuvini tekshirib bo‘lmadi' });
        }
        const now = Date.now();
        const lastT = Number(prev?.sxt) || Math.min(Number(prev?.ts) || 0, now); // eski yozuvlarda sxt yo'q — ts ishlatiladi
        const hours = prev && lastT ? Math.min(Math.max((now - lastT) / 3600000, 0), XP_MAX_HOURS) : 0;
        if (parsed.xp !== undefined) {
          const want = Math.round(Number(parsed.xp));
          let ceil;
          if (!prev || !Number(prev.ts)) ceil = XP_FIRST;
          else {
            const adjPending = Math.max(0, (Number(prev.adj) || 0) - (Number(prev.sxa) || 0)); // admin qo'shgan, ilova hali qo'llamagan XP
            const grantPending = Math.max(0, (Number(prev.xg) || 0) - (Number(prev.sxg) || 0)); // sovg'a sifatida berilgan (grants.mjs yozadi), ilova hali qo'shmagan XP
            ceil = (Number(prev.xp) || 0) + Math.max(0, Number(prev.xpOffset) || 0) + adjPending + grantPending + XP_BURST + Math.round(hours * XP_PER_HOUR);
          }
          parsed.xp = Math.min(want, ceil);
        }
        if (parsed.streak !== undefined) {
          const want = Math.round(Number(parsed.streak));
          const ceil = !prev || !Number(prev.ts) ? STREAK_FIRST : (Number(prev.streak) || 0) + 3 + Math.ceil(hours / 24);
          parsed.streak = Math.min(want, ceil);
        }
        if (parsed.xp !== undefined) {
          parsed.sxt = now;
          parsed.sxa = Number(prev?.adj) || 0;
          parsed.sxg = Number(prev?.xg) || 0;
        }
      }
      for (const k of ['fr', 'nf', 'nc', 'ns', 'ti', 'rb', 'au', 'na', 'sp']) {
        if (k in parsed) parsed[k] = String(parsed[k] ?? '').slice(0, 24);
      }
      if (parsed.name && typeof parsed.name === 'string') {
        parsed.name = parsed.name.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 60);
      }
      body = JSON.stringify(parsed);
    }

    if (root === 'bduels') {
      if (body.length > 40 * 1024) return reply(413, { error: 'Ma’lumot hajmi xato' });
      if (parts[2] === 'res' && parsed && typeof parsed === 'object') {
        // Natija chegaralari: 15 savol, har biri ko'pi bilan ~250 ball (combo bilan), 5 soniyadan
        const s = Number(parsed.s), c = Number(parsed.c), t = Number(parsed.t);
        if (![s, c, t].every(Number.isFinite) || s < 0 || s > 4500 || c < 0 || c > 15 || t < 0 || t > 15 * 5000 + 500) {
          return reply(400, { error: "Natija noto'g'ri" });
        }
      }
      if (parts[2] === 'rounds' && parsed && Array.isArray(parsed.q) && parsed.q.length > 15) return reply(400, { error: 'Savollar soni xato' });
    }

    if (root === 'duels' && parts.length === 2 && parts[1] && method === 'PUT') {
      // Yangi duel metadatasini yaratish
      if (path.endsWith('/meta')) {
        if (!parsed.metric || !parsed.endsAt || !parsed.createdBy) {
          return reply(400, { error: "Duel ma'lumotlari to'liq emas" });
        }
      }
    }
  }

  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 9000);
    const authParam = secret ? `?auth=${encodeURIComponent(secret)}` : '';
    const r = await fetch(`${base}/${path}.json${authParam}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body,
      signal: ctl.signal,
    });
    clearTimeout(t);
    const text = await r.text();
    const res = reply(r.status, text);
    // Umumiy (hamma uchun bir xil) o'qishlar Netlify CDN'da keshlanadi: bitta funksiya chaqiruvi minglab foydalanuvchiga yetadi.
    if (method === 'GET' && r.ok) {
      const ttl = SHARED_TTL[root];
      if (ttl && parts.length <= (root === 'challenges' ? 1 : 1)) {
        res.headers['Netlify-CDN-Cache-Control'] = `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 4}`;
      }
    }
    return res;
  } catch (e) {
    return reply(502, { error: 'Bazaga ulanib bo‘lmadi: ' + String(e.message || e) });
  }
};
