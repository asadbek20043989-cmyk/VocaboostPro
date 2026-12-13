// Haqiqiy qorga o'xshash animatsiya: 3 qatlam (uzoq — mayda, xira, sekin; yaqin — katta, tez, yumshoq),
// shamol esishi, tebranish, aylanish va yaqin parchalarda olti qirrali kristall shakli.
type Flake = { x: number; y: number; z: number; r: number; v: number; ph: number; fq: number; amp: number; rot: number; vr: number; o: number; crystal: boolean };

let sprite: HTMLCanvasElement | null = null;
const getSprite = () => {
  if (sprite) return sprite;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (sprite = c);
};

export function createSnow(canvas: HTMLCanvasElement, opts: { count: number; reduce: boolean }) {
  const ctx = canvas.getContext('2d')!;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w = 0, h = 0, t = 0;
  const size = () => { w = innerWidth; h = innerHeight; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size();
  const mk = (init: boolean): Flake => {
    const z = Math.pow(Math.random(), 1.6); // ko'pchilik uzoqda (mayda), kam qismi yaqinda
    const r = 0.9 + z * 4.2;
    return {
      x: Math.random() * (w + 80) - 40, y: init ? Math.random() * h : -r * 3 - Math.random() * 40,
      z, r, v: 22 + z * 62 + Math.random() * 12,
      ph: Math.random() * 6.28, fq: 0.5 + Math.random() * 1.1, amp: 8 + z * 22,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 1.2,
      o: 0.35 + z * 0.55, crystal: z > 0.82 && r > 3.6,
    };
  };
  const ps = Array.from({ length: opts.count }, () => mk(true));

  const crystal = (f: Flake) => {
    const R = f.r * 2.1;
    ctx.save();
    ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, f.o + 0.1)})`;
    ctx.lineWidth = Math.max(0.8, f.r * 0.28); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(0, 0); ctx.lineTo(c * R, s * R);
      // ikkita yon shoxcha
      const bx = c * R * 0.55, by = s * R * 0.55, bl = R * 0.32;
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + 0.9) * bl, by + Math.sin(a + 0.9) * bl);
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a - 0.9) * bl, by + Math.sin(a - 0.9) * bl);
    }
    ctx.stroke();
    ctx.restore();
  };

  return {
    resize: size,
    frame(dt: number) {
      t += dt;
      // Shamol: sekin o'zgaruvchi esish (chapga-o'ngga), ba'zan kuchayadi
      const wind = Math.sin(t * 0.27) * 14 + Math.sin(t * 0.09 + 1.3) * 10 + (Math.sin(t * 0.6) > 0.92 ? 18 : 0);
      ctx.clearRect(0, 0, w, h);
      const sp = getSprite();
      for (const f of ps) {
        f.ph += f.fq * dt;
        f.y += f.v * dt;
        f.x += (Math.sin(f.ph) * f.amp + wind * (0.35 + f.z * 0.9)) * dt;
        f.rot += f.vr * dt;
        if (f.crystal) {
          // yumshoq yorug'lik + kristall
          ctx.globalAlpha = f.o * 0.5;
          ctx.drawImage(sp, f.x - f.r * 2.4, f.y - f.r * 2.4, f.r * 4.8, f.r * 4.8);
          ctx.globalAlpha = 1;
          crystal(f);
        } else {
          ctx.globalAlpha = f.o;
          const d = f.r * 2.6; // yumshoq chekkali dumaloq parcha
          ctx.drawImage(sp, f.x - d / 2, f.y - d / 2, d, d);
        }
        if (f.y > h + f.r * 4) Object.assign(f, mk(false));
        if (f.x > w + 50) f.x = -40; else if (f.x < -50) f.x = w + 40;
      }
      ctx.globalAlpha = 1;
    },
  };
}
