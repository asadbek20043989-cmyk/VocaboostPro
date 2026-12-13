# v19 — chat javoblari, tezlik, qayta tartiblash

- **Chat**: «Shikoyat» olib tashlandi (mijoz + server `report`); o'rniga **Javob (reply)**: xabarga bosib «Javob», yoki o'ngga surish (Telegram kabi). Javob xabarida asl xabar iqtibosi ko'rinadi (bosilsa o'sha joyga o'tadi). Javob olgan odamga Liga → «💬 Chat (1)» va pastki «Liga» tugmasida (N) belgisi chiqadi; chatda «Javoblar (N)» tugmasi. Server: `chat.mjs` `reply` maydoni (asl xabar tekshiriladi, tezlik limiti ketmaydi), `chatRe/<egasi>/<xabarId>` belgisi. `db.mjs` ga `chatRe` (faqat o'qish), `database.rules.json` ga `chatRe` — **qoidalarni qayta joylang**, aks holda (N) belgisi ishlamaydi.
- **Maxsus unvon** podiumda o'rtaga qo'yildi (ism ostida, markazda, ikki qatorli lavha).
- **Darajalar** kartochkalaridan o'quvchilar soni olib tashlandi (Barcha / A1…C2). Boshqa joylar o'zgarmadi.
- **Maxsus mavzular**: bosh sahifada faqat «Bugungi mavzu» va bitta «Oldingi mavzular» qatori; unga kirilsa hamma mavzular (№, sana, progress) filtr va tartiblash bilan chiqadi (`TopicsArchive.tsx`).
- **Tezlik (qotish sabablari)**: (1) reyting (`leaderboard`) Firebase oqimida har bir o'zgarishda butun daraxt nusxalanib, butun ilova qayta chizilardi — endi hodisalar 3 s da bir marta birlashtiriladi (`realtime.subscribe` `throttleMs`); (2) `now` har 10 s da butun ilovani qayta chizardi va duel/challenge effektlarini qayta ishga tushirardi — endi faqat kerak bo'lganda (kun almashsa, muddat tugasa yoki 60 s dan keyin); (3) `leagueUsers` (200+ kishi, saralash) har qayta chizishda emas, faqat ma'lumot o'zgarganda; (4) ro'yxat qatorlari `content-visibility:auto`; (5) **⚡ Yengil rejim** (Sozlamalar): Avto / Yoq / O'chir — zaif telefonlarda yoki ilova qotayotganini sezganda bezak animatsiyalari, blur va soyalar o'chadi.
- Testlar: `npm test` (chat 19, blitz 11, security 18) o'tdi; esbuild bundle o'tdi.

---

# v16 — Global Blitz «ochiq lobbi»

Kutish 12 s → 60 s. Kimdir navbatda kutayotganini boshqa o'yinchilar ko'radi va bosib shu odamga ulanadi.
Server: `bq.mjs` — `join` ga `prefer:<uid>` (bosilgan kutuvchi birinchi; daraja ±1 ichida bo'lishi shart, aks holda eski tartib). ETag poygasi o'zgarmagan. Botga hech narsa yuborilmaydi.
Mijoz: `realtime.ts` `dbReadMode()`; `globalBlitz.ts` — `peekWaiters` (bq ni o'qiydi: 5 s, proksi rejimida 20 s; o'zi va oxirgi 5 raqib chiqariladi; «tirik» = hb soat bo'yicha yangi yoki hb o'zgarib turibdi), `startWaiterWatch`/`setWaiterWatchPaused`, `useGbWaiters`/`useGbToast`, `openGlobalBlitz(prefer?)`, `findOpponent(..., prefer)`. Bildirishnoma `uid:ts` kaliti bilan bir marta, 10 s turadi, kutuvchi ketsa yo'qoladi.
UI: `GlobalBlitz.tsx` — `GlobalBlitzHost` ichida kuzatuvchi va bosiladigan toast («Kimdir Global Blitz da raqib kutyapti!»; Global Blitz oynasi yoki duel ochiq bo'lsa chiqmaydi, kuzatuv ham to'xtaydi), qidiruv oynasida «ochiq lobbi» izohi. `HomeTab.tsx` va `DuelTab` kartasida «(N) raqib kutyapti» (bosilsa eng mos kutuvchiga ulanadi). `index.css` — toast progress animatsiyasi.
Qidiruv oynasida «Kutmasdan, saqlangan natija bilan boshlash» tugmasi (`signal.skip`, 3 s dan keyin ko'rinadi). Toast bir nechta kutuvchi bo'lsa «N kishi Global Blitz da raqib kutyapti!» deydi.
Tuzatish: «Yangi raqib» bosilganda oldingi o'yinning eski xonasi qayta ochilardi — `bq.mjs` `join` yangi qidiruvda (`first:true`) band qilingan eski yozuvni qaytarmaydi.
Jonli o'yinda raqib chiqarib tashlanmaydi: oldin o'ynagan odam bilan ham istalgan marta o'ynash mumkin, bildirishnoma/kartochka ham unga boradi (server `join` va `peekWaiters` dan `recent` olib tashlandi; faqat «ruh» raqib uchun qoladi). Kuniga bir raqibdan XP olish qoidasi (`same`) o'zgarmagan.
Test: `node test/blitz/run.mjs` — `prefer` testlari qo'shildi.

---

# v15 — Global Blitz (tugallandi)

Server: ismlar filtri, ball/mukofot/limit/haftalik reyting serverda, `bq.mjs` (join, ghost, saveghost+vs, submit), `db.mjs` global xonada `res/players/meta` yozuvini bloklaydi, `remind` tozalaydi, `admin.mjs` (getBlitz/setBlitz).
Mijoz: `globalBlitz.ts` (submitLive, saveGhost vs, info, haftalik reyting), `FriendDuel.tsx` (javoblar `a`, yaxlitlangan `m`, serverdan natija/mukofot, RewardLine, walkover matni), `GlobalBlitz.tsx` (limit/mukofot, haftalik reyting), `AppContext` (refreshGrants, «Global Blitz» xabari).
Admin: 🌍 Global Blitz bo'limi. Qoidalar: `database.rules.json` yangilandi (qayta joylang!). Hujjat: ADMIN.md (v15).

Sinalgan: `node test/blitz/run.mjs` (6 test, o'tdi). Sinalmagan: `vite build` / to'liq `tsc` (bu muhitda node_modules va tarmoq yo'q) — deploydan oldin `npm install && npm run lint && npm run build` ishga tushiring.

---

# v17 — Umumiy chat (tugallandi)

Server: `server/functions/chat.mjs` (send + report, mute, tezlik limiti, filtr, avto-tozalash), `api/fn/[name].js` ga `chat` qo'shildi, `db.mjs` da `chat` faqat o'qishga ruxsat (yozish yopiq), `admin.mjs` da chatOverview/chatSet/chatDelete/chatRestore/chatMute/chatUnmute/chatClear.
Mijoz: `services/chat.ts`, `components/ChatTab.tsx`, `LeaderboardTab.tsx` ga «💬 Chat» sub-tab (sub-tab paneli 5 tabga mos gorizontal aylanadigan qilindi).
Admin: «💬 Umumiy chat» bo'limi. Qoidalar: `database.rules.json` yangilandi (qayta joylang!).

Sinalgan: `node test/chat/run.mjs` (15 ta), `node test/blitz/run.mjs` (11 ta, o'tdi), `vite build` (o'tdi), `tsc` (faqat eski xato: `speech.ts(98)` — bu o'zgarishga aloqasiz, asl zipda ham bor).
Sinalmagan: haqiqiy Telegram ichida / Firebase'da qo'lda sinov (bu muhitda yo'q) — deploydan keyin 2 ta akkauntdan yozib ko'ring.

## v18 — xavfsizlik va tezlik tuzatishlari
- db.mjs: BOT_TOKEN siz yozish yopiq; PUT reyting yozuvini almashtirmaydi (PATCH ga aylanadi); hidden/deleted/adj/refs/off/xpOffset/xg mijozdan yozilmaydi;
  XP/streak o'sish tezligi chegarasi (zaxira 2500 + soatiga 1000, admin adj va sovg'a XP si hisobga olinadi); brauzer (web_) hisobi siri (TOFU, webAuth/<uid> xeshi).
- grants/shop: BOT_TOKEN siz ishlamaydi; grants XP sovg'asini xg ga yozadi.
- chat: atomik (ETag) tezlik limiti; shikoyat uchun reportMinXp (sukut 100); shikoyatlar poygasiz; "Bloklash" tugmasi (qurilmada).
- admin: urinishlar Firebase'da (adminLock) saqlanadi, takroriy bloklash uzayadi.
- Mijoz: og'ir ekranlar lazy, starterWords alohida chunk (asosiy bundle ~1.35 MB → ~0.55 MB), service worker keshi build bilan yangilanadi, ishlatilmagan paketlar olib tashlandi.
- Testlar: npm test (chat 18, blitz 11, security 18).

## v18 — xavfsizlik va barqarorlik
- db.mjs: BOT_TOKEN siz yozish yopiq; reyting yozuvi doim PATCH; XP/streak o'sish chegarasi (burst 2500 + 1000/soat, birinchi yozuv 5000); adj/refs/off/hidden/deleted/xpOffset/xg mijozdan yozilmaydi; web_ hisoblar uchun qurilma siri (TOFU, `webAuth/`); noma'lum ID shakli yopiq.
- grants.mjs: XP sovg'a `leaderboard/<uid>/xg` ga yoziladi (anti-cheat sovg'ani qirqmasin). grants/shop: BOT_TOKEN yo'q bo'lsa 503.
- chat.mjs: chatLim ETag bilan atomik; shikoyat uchun `reportMinXp` (sukut 100); shikoyatlar parallel yozilganda yo'qolmaydi. ChatTab: "Bloklash".
- admin.mjs: kirish urinishlari Firebase'da (`adminLock/`), takroriy bloklash 15 daq → 1 → 6 → 24 soat.
- Mijoz: starterWords alohida chunk (asosiy bundle 1.35 MB → ~0.55 MB), ekranlar lazy + fonda oldindan yuklash, SW kesh nomi build vaqtidan, json/png stale-while-revalidate, ishlatilmagan paketlar olib tashlandi, speech.ts xatosi tuzatildi.
- Ixtiyoriy maxfiylik: STATE_PRIVATE=1 + VITE_STATE_VIA_PROXY=1 + Firebase qoidasida `state` ".read": false.
- Brauzer hisobini boshqa qurilmaga ulash havolasi endi `&k=<sir>` ni ham o'z ichiga oladi (eski havola bilan ulangan qurilma yozolmaydi — yangi havolani nusxalang).
- Testlar: `npm test` (chat 18, blitz 11, security 18).

## v20 — Yangi yil bezagi + sertifikat QR
- `NewYearDecor.tsx`: 1-dekabr–15-yanvar oralig‘ida avtomatik: tepada yonib-o‘chuvchi chiroqli girlyanda, yengil qor (do‘kondagi Qor/Yomg‘ir mavzusi yoqilgan bo‘lsa, takrorlanmaydi), logotipda Santa qalpoqchasi. `prefers-reduced-motion` hurmat qilinadi.
- «Minnatdorchilik» sertifikati: QR endi fondagi oltin kvadratning ichiga aniq joylashadi (`qrPlate`, certificate.ts va public/cert-render.js).
- `TabBoundary.tsx`: So‘zlar/Liga/O‘yinlar/Do‘kon bo‘limida chizish xatosi chiqsa, butun ilova bo‘shab qolmaydi — «Qayta urinish» + xato matni chiqadi. Eski fayl topilmasa (`vite:preloadError`) sahifa bir marta o‘zi yangilanadi.
- Qor yangilandi (`services/snowfx.ts`): 3 chuqurlik qatlami, shamol, tebranish, yaqin parchalar olti qirrali kristall shaklida. Yangi yil bezagi va do‘kondagi «Qor» mavzusi bir xil qordan foydalanadi.
