import React, { useMemo, useState } from 'react';
import { X, ChevronRight, CheckCircle2, ArrowDownUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { todayKey } from '../services/time';
import { triggerHaptic } from '../services/telegram';
import { t as tt } from '../services/i18n';

type Filter = 'all' | 'todo' | 'done';

/** Barcha oldingi «Maxsus mavzular» bitta bo'limda: sana tartibida, progress bilan, filtr va tartiblash bilan */
export const TopicsArchive: React.FC<{ onClose: () => void; onPick: (packId: string) => void }> = ({ onClose, onPick }) => {
  const { packs, packProgress } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [newestFirst, setNewestFirst] = useState(true);

  const rows = useMemo(() => {
    const today = todayKey();
    const all = packs
      .filter(p => p.kind === 'topic' && p.date && p.date < today) // bugungisi bosh sahifada alohida turadi
      .sort((a, b) => a.date.localeCompare(b.date)); // eskidan yangiga: raqam (№) vaqt tartibida beriladi
    return all.map((p, i) => {
      const pr = packProgress(p);
      return { p, n: i + 1, pr, done: pr.total > 0 && pr.learned >= pr.total };
    });
  }, [packs, packProgress]);

  const doneCount = rows.filter(r => r.done).length;
  const shown = useMemo(() => {
    const f = rows.filter(r => (filter === 'all' ? true : filter === 'done' ? r.done : !r.done));
    return newestFirst ? [...f].reverse() : f;
  }, [rows, filter, newestFirst]);

  const chip = (k: Filter, label: string) => (
    <button
      key={k}
      type="button"
      onClick={() => { triggerHaptic('selection'); setFilter(k); }}
      className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${filter === k ? 'bg-cyan-400 text-slate-950 border-cyan-300' : 'bg-[#151C28] text-slate-300 border-slate-700'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-[#0B0F17] overflow-y-auto" role="dialog" aria-label={tt('Oldingi mavzular')}>
      <div className="max-w-md mx-auto p-4 pb-10 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">{tt('Oldingi mavzular')}</h2>
            <p className="text-[11px] text-slate-400">{rows.length} ta mavzu · {doneCount} tasi to‘liq o‘rganilgan</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Yopish" className="w-10 h-10 rounded-xl bg-[#151C28] border border-slate-800 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>

        {rows.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto">
              {chip('all', `Hammasi ${rows.length}`)}
              {chip('todo', `Qolgan ${rows.length - doneCount}`)}
              {chip('done', `Tugagan ${doneCount}`)}
            </div>
            <button type="button" onClick={() => { triggerHaptic('selection'); setNewestFirst(v => !v); }} className="shrink-0 flex items-center gap-1 text-[11px] font-bold text-slate-300 px-2.5 py-1.5 rounded-full bg-[#151C28] border border-slate-700">
              <ArrowDownUp className="w-3 h-3" /> {newestFirst ? 'Yangi → eski' : 'Eski → yangi'}
            </button>
          </div>
        )}

        {rows.length === 0 && <div className="rounded-2xl bg-[#151C28] border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Hozircha oldingi mavzular yo‘q. Har kuni yangi mavzu e’lon qilinadi ✨</div>}
        {rows.length > 0 && shown.length === 0 && <div className="rounded-2xl bg-[#151C28] border border-dashed border-slate-700 p-5 text-center text-xs text-slate-400">Bu bo‘limda mavzu yo‘q</div>}

        <div className="space-y-2">
          {shown.map(({ p, n, pr, done }) => {
            const pct = Math.round((pr.learned / Math.max(1, pr.total)) * 100);
            return (
              <button key={p.id} type="button" onClick={() => { triggerHaptic('selection'); onPick(p.id); }} className="w-full text-left flex items-center gap-3 p-3 rounded-2xl bg-[#151C28] border border-slate-800 active:scale-[0.98] transition-transform">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-[13px] font-extrabold tabular-nums ${done ? 'bg-emerald-500/15 text-emerald-400' : 'bg-cyan-500/15 text-cyan-300'}`}>
                  {done ? <CheckCircle2 className="w-5 h-5" /> : <span>{n}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">{p.title}</div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-800 overflow-hidden"><div className={`h-full ${done ? 'bg-emerald-400' : 'bg-cyan-400'}`} style={{ width: `${pct}%` }} /></div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{p.date.split('-').reverse().join('.')} · {pr.learned} / {pr.total} so&apos;z</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
