import React, { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { Megaphone, ExternalLink, ClipboardList, Sparkles } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Onboarding } from './components/Onboarding';
import { BottomNav } from './components/BottomNav';
import { HomeTab } from './components/HomeTab';
import { LofiMini } from './components/LofiPlayer';
import { StreakPopup } from './components/StreakPopup';
import { FriendDuelHost } from './components/FriendDuel';
import { GlobalBlitzHost } from './components/GlobalBlitz';
import { WelcomePopup, welcomeSeen, markWelcomeSeen } from './components/WelcomePopup';
import { RankChangePopup, loadLastRank, saveLastRank, RankDelta } from './components/RankChangePopup';
import { BrandMark, Logo, HeaderActions } from './components/Brand';
import { installGlobalClickSound } from './services/sound';
import { WeatherFx } from './components/WeatherFx';
import { NewYearDecor } from './components/NewYearDecor';
import { TabBoundary } from './components/TabBoundary';
import { RatingModal } from './components/RatingModal';
import { PromoModal } from './components/PromoModal';
import { SurveyModal, SurveyData } from './components/SurveyModal';
import { GiftReceivedModal } from './components/GiftReceivedModal';
import { AdminPopup, shouldShowPopup, markPopupShown } from './components/AdminPopup';
import { getTelegramWebApp } from './services/telegram';
import { useLang } from './services/i18n';
import { t as tt } from './services/i18n';

/** E'lon matnidagi havolalarni (http, https, t.me) avtomatik ko'k rangda bosiladigan qiluvchi komponent */
// Og'ir ekranlar alohida bo'laklarga ajratilgan: ilova tezroq ochiladi, ekranlar kerak bo'lganda (yoki bo'sh vaqtda oldindan) yuklanadi
const loadWords = () => import('./components/WordsTab');
const loadGames = () => import('./components/Games');
const loadSurvival = () => import('./components/SurvivalRun');
const loadLearn = () => import('./components/Learn');
const loadLeaderboard = () => import('./components/LeaderboardTab');
const loadShop = () => import('./components/ShopTab');
const loadCert = () => import('./components/CertificateModal');
const loadWheel = () => import('./components/LuckyWheel');
const loadLevelTest = () => import('./components/LevelTest');
const WordsTab = lazy(() => loadWords().then(m => ({ default: m.WordsTab })));
const GamesTab = lazy(() => loadGames().then(m => ({ default: m.GamesTab })));
const GameScreen = lazy(() => loadGames().then(m => ({ default: m.GameScreen })));
const SurvivalRun = lazy(() => loadSurvival().then(m => ({ default: m.SurvivalRun })));
const LearnSession = lazy(() => loadLearn().then(m => ({ default: m.LearnSession })));
const LeaderboardTab = lazy(() => loadLeaderboard().then(m => ({ default: m.LeaderboardTab })));
const ShopTab = lazy(() => loadShop().then(m => ({ default: m.ShopTab })));
const CertificateModal = lazy(() => loadCert().then(m => ({ default: m.CertificateModal })));
const LuckyWheel = lazy(() => loadWheel().then(m => ({ default: m.LuckyWheel })));
const LevelTest = lazy(() => loadLevelTest().then(m => ({ default: m.LevelTest })));

/** Ilova ochilgach, bo'sh vaqtda keyingi ekranlar va boshlang'ich so'zlarni fonda yuklab qo'yadi (o'tishda kutish bo'lmasin) */
const prefetchScreens = () => {
  const run = () => {
    [loadGames, loadLearn, loadLeaderboard, loadShop, loadWords, loadSurvival, loadCert, loadWheel, loadLevelTest].forEach(l => l().catch(() => {}));
    import('./data/starterLoader').then(m => m.loadStarterWords()).catch(() => {});
  };
  const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => void);
  if (ric) ric(run, { timeout: 6000 });
  else setTimeout(run, 3000);
};

const AnnouncementBanner: React.FC<{ text: string }> = ({ text }) => {
  const renderFormatted = (content: string) => {
    const urlRegex = /(https?:\/\/[^\s]+|t\.me\/[^\s]+)/gi;
    const parts = content.split(urlRegex);
    return parts.map((part, i) => {
      if (/^(https?:\/\/|t\.me\/)/i.test(part)) {
        const href = part.startsWith('http') ? part : `https://${part}`;
        return (
          <a
            key={i}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-400 hover:text-sky-300 font-bold underline inline-flex items-center gap-0.5 break-all transition-colors"
          >
            <span>{part}</span>
            <ExternalLink className="w-3 h-3 shrink-0 inline ml-0.5" />
          </a>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <div className="vb-announce mb-3.5 p-3.5 rounded-2xl border-2 border-amber-400/40 shadow-lg shadow-amber-500/10 text-xs text-slate-100 relative overflow-hidden">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="px-2 py-0.5 rounded-md bg-amber-400/25 text-amber-300 font-extrabold text-[10px] tracking-wider uppercase border border-amber-400/40 flex items-center gap-1">
          <Megaphone className="w-3 h-3 text-amber-400 shrink-0" />
          {tt("DIQQAT E'LON")}
        </span>
      </div>
      <div className="leading-relaxed whitespace-pre-line text-slate-200 text-xs font-medium pl-0.5">
        {renderFormatted(text)}
      </div>
    </div>
  );
};

const MainScreen: React.FC = () => {
  const {
    profile, activeTab, overlay, announcement, certificateView, showCertificate, notice, syncReady,
    realtimeOn, totalSpinsLeft, coins, setActiveTab, shopConf, leagueUsers, leagueLive,
    receivedGrants, setReceivedGrants, adminPopup, updateProfile
  } = useApp();
  const [showWheelModal, setShowWheelModal] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [promoCodeToClaim, setPromoCodeToClaim] = useState('');
  const [activeSurvey, setActiveSurvey] = useState<SurveyData | null>(null);
  const [showSurveyModal, setShowSurveyModal] = useState(false);
  const [rankDelta, setRankDelta] = useState<RankDelta | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupTest, setPopupTest] = useState(false);
  const wasNewUser = useRef(!profile.hasCompletedOnboarding); // shu seansda ro'yxatdan o'tayotgan bo'lsa — yangi foydalanuvchi
  const popupDecided = useRef(false);
  const popupTimer = useRef<number | null>(null);

  // Admin pop-upi: ilovaga kirganda BIRINCHI bo'lib chiqadi (boshqa oynalardan oldin)
  useEffect(() => {
    if (popupDecided.current || !adminPopup || !profile.hasCompletedOnboarding) return;
    popupDecided.current = true;
    if (!shouldShowPopup(adminPopup, wasNewUser.current)) return;
    const popup = adminPopup;
    // Taymer effekt tozalanishida O'CHIRILMAYDI: aks holda 500 ms ichida har qanday qayta chizish uni bekor qilib, pop-up hech chiqmasdi
    popupTimer.current = window.setTimeout(() => { markPopupShown(popup); setPopupOpen(true); }, 500);
  }, [adminPopup, profile.hasCompletedOnboarding]);
  useEffect(() => () => { if (popupTimer.current) window.clearTimeout(popupTimer.current); }, []);

  const runPopupAction = () => {
    const p = adminPopup;
    setPopupOpen(false);
    if (!p) return;
    if (p.action === 'levelTest') setPopupTest(true);
    else if (p.action === 'tab') setActiveTab((['home', 'words', 'games', 'leaderboard', 'shop'].includes(p.target) ? p.target : 'home') as any);
    else if (p.action === 'promo') { setPromoCodeToClaim(p.target || ''); setShowPromoModal(true); }
    else if (p.action === 'link' && p.target) {
      const url = /^https?:\/\//i.test(p.target) ? p.target : `https://${p.target}`;
      try {
        const tg = getTelegramWebApp();
        if (/^https?:\/\/t\.me\//i.test(url) && tg?.openTelegramLink) tg.openTelegramLink(url);
        else if (tg?.openLink) tg.openLink(url);
        else window.open(url, '_blank', 'noopener');
      } catch { /* ignore */ }
    }
  };

  // Ilovadagi har bir tugmaga qisqa "ping" tovushi
  useEffect(() => {
    installGlobalClickSound();
  }, []);

  // URL yoki Telegram start_param orqali promokod kelganligini tekshirish
  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const pCode = urlParams.get('promo') || urlParams.get('gift');
      const tgApp = getTelegramWebApp();
      const startParam = tgApp?.initDataUnsafe?.start_param || '';
      const promoFromTg = startParam.startsWith('promo_') ? startParam.replace('promo_', '') : '';
      const targetCode = pCode || promoFromTg;
      if (targetCode) {
        setPromoCodeToClaim(targetCode);
        setShowPromoModal(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Faol so'rovnomani tekshirish
  useEffect(() => {
    fetch('/api/fn/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getActiveSurvey' }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.survey && d.survey.active !== false) {
          try {
            const alreadyDone = localStorage.getItem(`vb_survey_done_${d.survey.id}`);
            if (!alreadyDone) setActiveSurvey(d.survey);
          } catch {
            setActiveSurvey(d.survey);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Faqat BIRINCHI kirishda «Xush kelibsiz» oynasi. Avval ro'yxatdan o'tgan (eski) foydalanuvchilarga ko'rsatilmaydi.
  const [welcome, setWelcome] = useState(() => !welcomeSeen());
  useEffect(() => {
    if (profile.hasCompletedOnboarding) markWelcomeSeen();
  }, [profile.hasCompletedOnboarding]);

  // Reyting o'zgarishi: birinchi marta kirganlar uchun emas, keyingi kirishlarda kreativ popup
  const rankCheckedRef = useRef(false);
  useEffect(() => {
    if (rankCheckedRef.current) return;
    if (!profile.hasCompletedOnboarding || !leagueLive || !leagueUsers.length) return;
    const meIdx = leagueUsers.findIndex(u => u.isCurrentUser);
    if (meIdx < 0) return;
    const curr = meIdx + 1;
    const prev = loadLastRank();
    rankCheckedRef.current = true;
    if (prev == null) {
      // Birinchi marta kirgan foydalanuvchi: joriy o'rin saqlanadi, popup chiqmaydi
      saveLastRank(curr);
      return;
    }
    if (prev === curr) return;
    // O'sish yoki pasayish — kreativ popup
    setRankDelta({ prev, curr, delta: prev - curr }); // + = ko'tarilish (prev > curr)
    saveLastRank(curr);
  }, [profile.hasCompletedOnboarding, leagueLive, leagueUsers]);

  // Yangi qurilmada bulutdagi progress yuklanguncha onboarding ko'rsatilmaydi
  if (realtimeOn && !syncReady && !profile.hasCompletedOnboarding) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex flex-col items-center justify-center gap-4 text-sm text-slate-400">
        <Logo className="w-24 h-24 animate-pulse" glow />
        {tt("Yuklanmoqda…")}
      </div>
    );
  }
  if (!profile.hasCompletedOnboarding) return <><Onboarding />{welcome && <WelcomePopup onClose={() => setWelcome(false)} />}</>;

  const certificate = certificateView ? <Suspense fallback={null}><CertificateModal cert={certificateView} onClose={() => showCertificate(null)} /></Suspense> : null;
  const toast = notice ? (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-xs font-medium text-white shadow-xl max-w-[92%] text-center">{notice}</div>
  ) : null;

  if (overlay?.type === 'learn') return <><Suspense fallback={<div className="min-h-screen bg-[#0B1018]" />}><LearnSession /></Suspense>{certificate}{toast}</>;
  if (overlay?.type === 'game') return <><Suspense fallback={<div className="min-h-screen bg-[#0B1018]" />}><GameScreen id={overlay.id} /></Suspense>{certificate}{toast}</>;
  if (overlay?.type === 'survival') return <><Suspense fallback={<div className="min-h-screen bg-[#0B1018]" />}><SurvivalRun id={overlay.id} /></Suspense>{certificate}{toast}</>;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col justify-between selection:bg-amber-500/20 selection:text-amber-300">
      <div className="flex-1 max-w-md w-full mx-auto px-4 pt-3 pb-32">
        {/* Yuqori panel: logotip (chapda) va tovush/sovg'a/baholash/promokod tugmalari (o'ngda) */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <BrandMark />
          <button type="button" data-nosfx onClick={() => setActiveTab('shop')} className="vb-coin-chip shrink-0 text-amber-300 text-sm font-extrabold tabular-nums flex items-center gap-1.5 active:scale-95" title="Tangalar — do'kon">🪙 {coins.toLocaleString()}</button>
        </div>
        <div className="mb-2.5">
          <HeaderActions
            spread
            small
            showGift={activeTab === 'home'}
            onGiftClick={() => setShowWheelModal(true)}
            spinsCount={totalSpinsLeft}
            onRateClick={() => setShowRatingModal(true)}
            onPromoClick={() => {
              setPromoCodeToClaim('');
              setShowPromoModal(true);
            }}
          />
        </div>
        {announcement && <AnnouncementBanner text={announcement.text} />}

        {/* Faol so'rovnoma taklif kartasi */}
        {activeSurvey && activeTab === 'home' && (
          <div className="vb-survey mb-3.5 p-3 rounded-2xl border border-cyan-500/40 shadow-lg flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <span className="vb-survey-ico w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
                <ClipboardList className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="vb-survey-title text-xs font-black text-white truncate">{activeSurvey.title}</div>
                <div className="vb-survey-sub text-[10px] text-cyan-300 font-bold flex items-center gap-1 mt-0.5">
                  <Sparkles className="w-3 h-3" /> {tt("Fikringizni bildiring va sovg'a oling")}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSurveyModal(true)}
              className="vb-survey-btn px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black shrink-0 active:scale-95 transition-all shadow-md"
            >
              {tt("Qatnashish")}
            </button>
          </div>
        )}

        {activeTab === 'home' && <HomeTab />}
        <TabBoundary resetKey={activeTab}>
          <Suspense fallback={<div className="py-16 text-center text-xs text-slate-500">Yuklanmoqda…</div>}>
            {activeTab === 'words' && <WordsTab />}
            {activeTab === 'games' && <GamesTab />}
            {activeTab === 'leaderboard' && <LeaderboardTab />}
            {activeTab === 'shop' && <ShopTab />}
          </Suspense>
        </TabBoundary>
      </div>
      <BottomNav />
      {activeTab !== 'home' && <LofiMini />}
      {certificate}
      {toast}

      {/* Tepa paneldagi sovg'acha bosilganda baraban ochiladi */}
      {showWheelModal && <Suspense fallback={null}><LuckyWheel onClose={() => setShowWheelModal(false)} /></Suspense>}

      {/* Botni baholash oynasi */}
      {showRatingModal && <RatingModal onClose={() => setShowRatingModal(false)} />}

      {/* Promokod kiritish oynasi */}
      {showPromoModal && (
        <PromoModal
          initialCode={promoCodeToClaim}
          onClose={() => {
            setShowPromoModal(false);
            setPromoCodeToClaim('');
          }}
        />
      )}

      {/* So'rovnomada ishtirok oynasi */}
      {showSurveyModal && activeSurvey && (
        <SurveyModal
          survey={activeSurvey}
          onClose={() => setShowSurveyModal(false)}
          onCompleted={() => {
            setActiveSurvey(null);
            setShowSurveyModal(false);
          }}
        />
      )}

      {/* Sovg'a berilganda avtomatik chiqadigan qutlov oynasi */}
      {receivedGrants && receivedGrants.length > 0 && (
        <GiftReceivedModal
          items={receivedGrants}
          onClose={() => setReceivedGrants(null)}
        />
      )}

      {/* Admin belgilagan kirish pop-upi */}
      {popupOpen && adminPopup && <AdminPopup data={adminPopup} onClose={() => setPopupOpen(false)} onAction={runPopupAction} />}
      {popupTest && (
        <Suspense fallback={null}>
          <LevelTest
            currentLevel={profile.level}
            onClose={() => setPopupTest(false)}
            onApply={o => { updateProfile({ level: o.level, placement: { level: o.level, score: o.score, max: o.max, ts: Date.now(), mode: o.mode } }); setPopupTest(false); }}
          />
        </Suspense>
      )}

      {/* Streak oynasi: mashq/o'yin tugab, bosh sahifaga qaytilganda ko'rinadi */}
      <StreakPopup />
      {/* Do'st bilan Blitz Duel oynasi (havola orqali kirish ham shu yerda ochiladi) */}
      <FriendDuelHost />
      <GlobalBlitzHost />
      {/* Reyting o'zgarishi (birinchi kirishdan tashqari) */}
      {rankDelta && !welcome && !popupOpen && (
        <RankChangePopup data={rankDelta} onClose={() => setRankDelta(null)} />
      )}
    </div>
  );
};

export default function App() {
  useLang(); // til almashganda butun interfeys qayta chiziladi
  useEffect(() => {
    prefetchScreens();
  }, []);
  return (
    <AppProvider>
      <Suspense fallback={<div className="min-h-screen bg-[#0B1018]" />}>
        <MainScreen />
      </Suspense>
      <WeatherFx />
      <NewYearDecor />
    </AppProvider>
  );
}
