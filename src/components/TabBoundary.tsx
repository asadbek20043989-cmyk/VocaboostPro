import React from 'react';

type S = { err: Error | null };

/** Bo'lim (So'zlar, Liga va h.k.) chizilayotganda xato chiqsa, butun ilova o'chib qolmasin: xabar + «Qayta urinish» chiqadi. */
export class TabBoundary extends React.Component<{ children: React.ReactNode; resetKey?: string }, S> {
  state: S = { err: null };

  static getDerivedStateFromError(err: Error): S { return { err }; }

  componentDidCatch(err: Error) {
    const msg = String(err?.message || err);
    // Yangi versiya chiqqanda eski fayl topilmasa — bir marta avtomatik yangilaymiz (cheksiz aylanmasin)
    if (/dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk|error loading/i.test(msg)) {
      try {
        if (!sessionStorage.getItem('vb_chunk_reload')) { sessionStorage.setItem('vb_chunk_reload', '1'); location.reload(); }
      } catch { /* ignore */ }
    }
    console.error('[TabBoundary]', err);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.err && prev.resetKey !== this.props.resetKey) this.setState({ err: null });
  }

  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="px-5 py-14 text-center">
        <div className="text-3xl mb-2">😕</div>
        <div className="text-sm font-bold text-white mb-1">Bo‘lim ochilmadi</div>
        <div className="text-xs text-slate-400 mb-4">Qayta urinib ko‘ring. Yordam bermasa, ilovani yangilang.</div>
        <div className="flex gap-2 justify-center">
          <button type="button" onClick={() => this.setState({ err: null })} className="px-4 py-2 rounded-xl bg-amber-500 text-black text-sm font-bold">Qayta urinish</button>
          <button type="button" onClick={() => location.reload()} className="px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-semibold">Yangilash</button>
        </div>
        <div className="mt-4 text-[10px] text-slate-500 break-words select-text">{String(this.state.err?.message || this.state.err).slice(0, 220)}</div>
      </div>
    );
  }
}
