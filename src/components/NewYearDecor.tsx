import React, { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';

/** Yangi yil bezagi faqat 1-dekabrdan 15-yanvargacha avtomatik yoqiladi. */
export const isNewYearSeason = (d = new Date()) => {
  const m = d.getMonth(), day = d.getDate();
  return m === 11 || (m === 0 && day <= 15);
};

const COLORS = ['#F87171', '#FBBF24', '#34D399', '#60A5FA', '#C084FC'];

/** Tepadagi chiroqli girlyanda (SVG, bosishlarga xalaqit bermaydi) */
const Garland: React.FC = () => {
  const W = 400, n = 14;
  const bulbs = Array.from({ length: n }, (_, i) => {
    const x = ((i + 0.5) * W) / n;
    const t = (i + 0.5) / n;
    const y = 8 + Math.sin(t * Math.PI * 4 - Math.PI / 2) * 5 + 8; // to'lqinsimon osilgan sim
    return { x, y, c: COLORS[i % COLORS.length], d: (i % 5) * 0.35 };
  });
  const path = 'M-10 8 ' + bulbs.map(b => `L${b.x.toFixed(1)} ${(b.y - 6).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} 40`} preserveAspectRatio="none" aria-hidden className="ny-garland"
      style={{ position: 'fixed', top: 'env(safe-area-inset-top, 0px)', left: 0, width: '100%', height: 34, zIndex: 99, pointerEvents: 'none' }}>
      <path d={path + ` L${W + 10} 8`} fill="none" stroke="#1F2937" strokeWidth="1.4" opacity=".75" />
      {bulbs.map((b, i) => (
        <g key={i} className="ny-bulb" style={{ animationDelay: `${b.d}s` }}>
          <rect x={b.x - 1.6} y={b.y - 6} width="3.2" height="4" rx="1" fill="#374151" />
          <ellipse cx={b.x} cy={b.y + 1} rx="3.6" ry="5" fill={b.c} />
          <ellipse cx={b.x} cy={b.y + 1} rx="8" ry="9" fill={b.c} opacity=".22" />
        </g>
      ))}
    </svg>
  );
};

/** Yengil qor (do'kondagi «Qor» mavzusi yoqilgan bo'lsa, qayta chizilmaydi) */
const Snow: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const weak = ((navigator as any).hardwareConcurrency || 4) <= 4;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let w = 0, h = 0, raf = 0, last = 0, run = true;
    const size = () => { w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const N = reduce ? 14 : weak ? 28 : 46;
    const mk = (init: boolean) => ({ x: Math.random() * w, y: init ? Math.random() * h : -8, v: 22 + Math.random() * 34, s: Math.random() * 6.28, w: 0.4 + Math.random(), r: 1 + Math.random() * 2.2, o: 0.35 + Math.random() * 0.5 });
    const ps = Array.from({ length: N }, () => mk(true));
    const frame = (t: number) => {
      if (!run) return;
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y += p.v * dt; p.s += p.w * dt; p.x += Math.sin(p.s) * 14 * dt;
        ctx.fillStyle = `rgba(255,255,255,${p.o})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
        if (p.y > h + 5) Object.assign(p, mk(false));
      }
      raf = requestAnimationFrame(frame);
    };
    const vis = () => { if (document.hidden) { run = false; cancelAnimationFrame(raf); } else if (!run) { run = true; last = 0; raf = requestAnimationFrame(frame); } };
    document.addEventListener('visibilitychange', vis); addEventListener('resize', size);
    raf = requestAnimationFrame(frame);
    return () => { run = false; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className="fixed inset-0 w-full h-full pointer-events-none" style={{ zIndex: 98 }} />;
};

export const NewYearDecor: React.FC = () => {
  const { activeSkin } = useApp();
  if (!isNewYearSeason()) return null;
  const skinSnow = activeSkin === 'snow' || activeSkin === 'rain'; // WeatherFx o'zi chizadi
  return (
    <>
      <Garland />
      {!skinSnow && <Snow />}
    </>
  );
};

/** Logotip ustidagi Santa qalpoqchasi */
export const SantaHat: React.FC = () => {
  if (!isNewYearSeason()) return null;
  return (
    <svg viewBox="0 0 40 32" aria-hidden className="ny-hat" width="22" height="18"
      style={{ position: 'absolute', top: -9, left: -5, transform: 'rotate(-18deg)', pointerEvents: 'none', filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.4))' }}>
      <path d="M4 26 C6 8 18 2 30 8 C26 10 24 16 26 26 Z" fill="#DC2626" />
      <rect x="2" y="23" width="30" height="7" rx="3.5" fill="#F8FAFC" />
      <circle cx="31" cy="8" r="4" fill="#F8FAFC" />
    </svg>
  );
};
