// Xavfsizlik testlari (db proksi anti-cheat, brauzer hisobi himoyasi, grants, admin limiti). Ishga tushirish: node test/security/run.mjs
import { start, state, reset } from '../blitz/fakefb.mjs';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
const { url } = await start();
process.env.FIREBASE_DB_URL = url; process.env.FIREBASE_DB_SECRET = 's';
process.env.ADMIN_CODE = 'test-admin-code-123';
delete process.env.ALLOW_UNSIGNED_WRITES; delete process.env.STATE_PRIVATE; delete process.env.WEB_ACCOUNT_AUTH;
const TOKEN = '123:ABC';
const P = new URL('../../server', import.meta.url).pathname;
const { handler: dbh } = await import(P + '/functions/db.mjs');
const { handler: grants } = await import(P + '/functions/grants.mjs');

const mk = id => {
  const user = { id, first_name: 'U' + id };
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), query_id: 'q' });
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const sec = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.set('hash', createHmac('sha256', sec).update(check).digest('hex'));
  return p.toString();
};
const db = async (method, path, body, headers = {}) => {
  const r = await dbh({ httpMethod: method, headers, queryStringParameters: { p: path }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = JSON.parse(r.body); } catch { /* ignore */ }
  return { status: r.statusCode, json };
};
const tg = id => ({ 'x-telegram-init-data': mk(id) });
const put = async (path, v) => { await fetch(`${url}/${path}.json`, { method: 'PUT', body: JSON.stringify(v) }); };
const lb = id => state()?.leaderboard?.[id];

let pass = 0;
const t = async (name, fn) => { try { reset(); process.env.BOT_TOKEN = TOKEN; await fn(); pass++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n', e.stack.split('\n').slice(0, 6).join('\n')); process.exitCode = 1; } finally { delete process.env.STATE_PRIVATE; delete process.env.WEB_ACCOUNT_AUTH; } };

// ---------- imzo va fail-closed ----------
await t('BOT_TOKEN yo‘q bo‘lsa yozish yopiq (503), o‘qish ishlayveradi', async () => {
  delete process.env.BOT_TOKEN;
  assert.equal((await db('PATCH', 'leaderboard/tg_1', { xp: 5 })).status, 503);
  assert.equal((await db('PATCH', 'state/web_abcd1234', { a: 1 })).status, 503);
  assert.equal((await db('GET', 'leaderboard')).status, 200);
});
await t('Telegram hisobi: imzosiz 401, boshqaning nomidan 401, o‘ziniki 200', async () => {
  assert.equal((await db('PATCH', 'leaderboard/tg_1', { xp: 5 })).status, 401);
  assert.equal((await db('PATCH', 'leaderboard/tg_1', { xp: 5 }, tg(2))).status, 401);
  assert.equal((await db('PATCH', 'leaderboard/tg_1', { xp: 5, name: 'A' }, tg(1))).status, 200);
});
await t('noma’lum shakldagi ID (tg_/web_ emas) yozolmaydi', async () => {
  assert.equal((await db('PATCH', 'leaderboard/hacker_1', { xp: 5 }, tg(1))).status, 401);
});

// ---------- XP / streak anti-cheat ----------
await t('XP: soxta katta qiymat qirqiladi (oldingi + zaxira)', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now() });
  const r = await db('PATCH', 'leaderboard/tg_1', { xp: 99000000 }, tg(1));
  assert.equal(r.status, 200);
  assert.ok(lb('tg_1').xp >= 2600 && lb('tg_1').xp <= 2700, 'xp=' + lb('tg_1').xp);
});
await t('XP: oddiy o‘sish va kamayish o‘zgarishsiz o‘tadi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now() });
  await db('PATCH', 'leaderboard/tg_1', { xp: 340 }, tg(1)); assert.equal(lb('tg_1').xp, 340);
  await db('PATCH', 'leaderboard/tg_1', { xp: 0, xpOffset: 0 }, tg(1)); assert.equal(lb('tg_1').xp, 0);
});
await t('XP: vaqt o‘tishi bilan ruxsat ortadi (soatiga 1000)', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now() - 3 * 3600 * 1000 });
  await db('PATCH', 'leaderboard/tg_1', { xp: 5000 }, tg(1)); assert.equal(lb('tg_1').xp, 5000); // 100+2500+3000 = 5600 gacha
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now() - 3 * 3600 * 1000 });
  await db('PATCH', 'leaderboard/tg_1', { xp: 90000 }, tg(1));
  assert.ok(lb('tg_1').xp >= 5600 && lb('tg_1').xp <= 5700, 'xp=' + lb('tg_1').xp);
});
await t('XP: yozuvi yo‘q hisobning birinchi yozuvi 5000 dan oshmaydi', async () => {
  await db('PATCH', 'leaderboard/tg_1', { xp: 99999, name: 'A', ts: Date.now() }, tg(1));
  assert.equal(lb('tg_1').xp, 5000);
});
await t('XP: admin tuzatishi (adj) va sovg‘a XP si (xg) qirqilmaydi, qayta ishlatib bo‘lmaydi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now(), adj: 20000, adjV: 1 });
  await db('PATCH', 'leaderboard/tg_1', { xp: 20100 }, tg(1)); assert.equal(lb('tg_1').xp, 20100);
  assert.equal(lb('tg_1').sxa, 20000);
  await db('PATCH', 'leaderboard/tg_1', { xp: 60000 }, tg(1)); // adj endi "ishlatilgan" — yana bonus yo'q
  assert.ok(lb('tg_1').xp <= 20100 + 2700, 'xp=' + lb('tg_1').xp);
});
await t('grants: XP sovg‘a berilganda xg yoziladi va reytingda darhol ko‘rinadi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now() });
  await put('grants/tg_1/g1', { type: 'xp', amount: 4000, ts: Date.now(), keep: true });
  const r = await grants({ httpMethod: 'POST', headers: {}, body: JSON.stringify({ uid: 'tg_1', initData: mk(1), done: [] }) });
  assert.equal(r.statusCode, 200); assert.equal(JSON.parse(r.body).grants.length, 1);
  assert.equal(lb('tg_1').xg, 4000);
  await db('PATCH', 'leaderboard/tg_1', { xp: 4100 }, tg(1)); assert.equal(lb('tg_1').xp, 4100);
});
await t('grants: BOT_TOKEN yo‘q bo‘lsa hech kimga sovg‘a berilmaydi (503)', async () => {
  delete process.env.BOT_TOKEN;
  const r = await grants({ httpMethod: 'POST', headers: {}, body: JSON.stringify({ uid: 'tg_1', initData: 'x', done: [] }) });
  assert.equal(r.statusCode, 503);
});
await t('streak: keskin sakrash qirqiladi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 10, streak: 3, ts: Date.now(), sxt: Date.now() });
  await db('PATCH', 'leaderboard/tg_1', { streak: 500, xp: 10 }, tg(1));
  assert.ok(lb('tg_1').streak <= 7, 'streak=' + lb('tg_1').streak);
});
await t('learned/mastered/co chegaralanadi, manfiy qiymat tashlab yuboriladi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 10, ts: Date.now(), sxt: Date.now() });
  await db('PATCH', 'leaderboard/tg_1', { learned: 99999999, mastered: -5, co: 9e12 }, tg(1));
  assert.equal(lb('tg_1').learned, 100000); assert.equal(lb('tg_1').mastered, undefined); assert.equal(lb('tg_1').co, 1000000000);
});

// ---------- server maydonlari himoyasi ----------
await t('PUT reyting yozuvini almashtirmaydi: adj/refs/off/hidden saqlanadi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now(), adj: 5, adjV: 2, refs: 3, off: { x: 1 }, hidden: true });
  const r = await db('PUT', 'leaderboard/tg_1', { name: 'B', xp: 120, ts: Date.now() }, tg(1));
  assert.equal(r.status, 200);
  const e = lb('tg_1');
  assert.equal(e.name, 'B'); assert.equal(e.adj, 5); assert.equal(e.refs, 3); assert.equal(e.hidden, true); assert.deepEqual(e.off, { x: 1 });
});
await t('mijoz admin maydonlarini (hidden/deleted/adj/refs/xpOffset/xg/sxt) yoza olmaydi', async () => {
  await put('leaderboard/tg_1', { name: 'A', xp: 100, ts: Date.now(), sxt: Date.now(), hidden: true, deleted: true, refs: 1 });
  await db('PATCH', 'leaderboard/tg_1', { hidden: false, deleted: false, adj: 999, adjV: 9, refs: 99, hasGrant: true, off: { a: 1 }, xpOffset: 5000, xg: 777, sxt: 1, xp: 110 }, tg(1));
  const e = lb('tg_1');
  assert.equal(e.hidden, true); assert.equal(e.deleted, true); assert.equal(e.refs, 1);
  for (const k of ['adj', 'adjV', 'hasGrant', 'off', 'xpOffset', 'xg']) assert.equal(e[k], undefined, k);
  assert.ok(e.sxt > 1000);
});

// ---------- brauzer (web_) hisoblari ----------
await t('web_ hisob: birinchi yozgan egasi bo‘ladi; sirsiz yoki boshqa sir bilan yozib bo‘lmaydi', async () => {
  const S1 = 'a'.repeat(24), S2 = 'b'.repeat(24);
  assert.equal((await db('PATCH', 'leaderboard/web_abcd1234', { xp: 5, name: 'W' }, {})).status, 401);
  assert.equal((await db('PATCH', 'leaderboard/web_abcd1234', { xp: 5, name: 'W' }, { 'x-web-secret': S1 })).status, 200);
  assert.equal((await db('PATCH', 'leaderboard/web_abcd1234', { xp: 6 }, { 'x-web-secret': S1 })).status, 200);
  assert.equal((await db('PATCH', 'leaderboard/web_abcd1234', { xp: 7 }, { 'x-web-secret': S2 })).status, 401);
  assert.equal((await db('PATCH', 'state/web_abcd1234', { a: 1 }, { 'x-web-secret': S2 })).status, 401);
  assert.equal((await db('PATCH', 'state/web_abcd1234', { a: 1 }, { 'x-web-secret': S1 })).status, 200);
  assert.ok(/^[0-9a-f]{64}$/.test(state().webAuth.web_abcd1234)); assert.ok(!JSON.stringify(state().webAuth).includes(S1)); // bazada faqat xesh
  assert.equal((await db('GET', 'webAuth/web_abcd1234')).status, 400); // proksi orqali o'qib bo'lmaydi
});
await t('web_ hisob: WEB_ACCOUNT_AUTH=off bo‘lsa eski xulq (sirsiz)', async () => {
  process.env.WEB_ACCOUNT_AUTH = 'off';
  assert.equal((await db('PATCH', 'leaderboard/web_abcd1234', { xp: 5, name: 'W' }, {})).status, 200);
});

// ---------- state maxfiyligi (ixtiyoriy) ----------
await t('STATE_PRIVATE=1: state/<uid> faqat egasiga o‘qiladi', async () => {
  await put('state/tg_1', { core: { x: 1 } });
  assert.equal((await db('GET', 'state/tg_1')).status, 200); // o'chiq — ochiq (eski xulq)
  process.env.STATE_PRIVATE = '1';
  assert.equal((await db('GET', 'state/tg_1')).status, 401);
  assert.equal((await db('GET', 'state/tg_1', undefined, tg(2))).status, 401);
  assert.equal((await db('GET', 'state/tg_1', undefined, tg(1))).status, 200);
  assert.equal((await db('GET', 'leaderboard')).status, 200); // umumiy ma'lumot ochiq qoladi
});

// ---------- admin kirish limiti (Firebase'da saqlanadi) ----------
await t('admin: 5 xato urinishdan so‘ng bloklanadi va blok yangi nusxada (xotira tozalansa ham) saqlanadi', async () => {
  const a1 = (await import(P + '/functions/admin.mjs?inst=1')).handler;
  const ev = code => ({ httpMethod: 'POST', headers: { 'x-real-ip': '9.9.9.9' }, body: JSON.stringify({ action: 'stats', code }) });
  let last;
  for (let i = 0; i < 5; i++) last = await a1(ev('wrong' + i));
  assert.equal(last.statusCode, 429);
  const rec = Object.values(state().adminLock || {})[0];
  assert.ok(rec && rec.u > Date.now(), 'adminLock yozilmadi');
  const a2 = (await import(P + '/functions/admin.mjs?inst=2')).handler; // "yangi serverless nusxa": xotiradagi hisob bo'sh
  const r = await a2(ev('test-admin-code-123')); // TO'G'RI kod ham blok vaqtida o'tmaydi
  assert.equal(r.statusCode, 429);
  const other = await a2({ ...ev('test-admin-code-123'), headers: { 'x-real-ip': '8.8.8.8' } }); // boshqa IP — bloklanmagan
  assert.notEqual(other.statusCode, 429);
});

console.log(`\n${pass} ta test o'tdi`);
