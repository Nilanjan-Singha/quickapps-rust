import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Pin, Trash2, X } from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';

interface Note { id: string; text: string; pinned: boolean; color: string; updatedAt: number }
const KEY = 'quickapps_ext_quicknotes_v1';
const COLORS = ['bg-yellow-100 dark:bg-yellow-500/15 border-yellow-300/50', 'bg-sky-100 dark:bg-sky-500/15 border-sky-300/50', 'bg-pink-100 dark:bg-pink-500/15 border-pink-300/50', 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-300/50'];

export const QuickNotesExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [notes, setNotes] = useState<Note[]>(() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } });
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(notes)), [notes]);
  const add = () => { if (!draft.trim()) return; setNotes(v => [{ id: `n-${Date.now()}`, text: draft.trim(), pinned: false, color: COLORS[0], updatedAt: Date.now() }, ...v]); setDraft(''); playHapticSound('launch'); };
  const sorted = [...notes].sort((a,b) => Number(b.pinned)-Number(a.pinned) || b.updatedAt-a.updatedAt);
  return <div className="flex flex-col h-full overflow-hidden text-xs select-none">
    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
      <button onClick={onBack} className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"><ArrowLeft className="w-4 h-4"/><span className="font-semibold text-xs">Quick Notes</span></button>
      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-yellow-500/15 text-yellow-600 dark:text-yellow-400">{notes.length}</span>
    </div>
    <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
      <form onSubmit={e => { e.preventDefault(); add(); }} className="flex gap-1.5"><input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Write a sticky note..." className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"/><button type="submit" disabled={!draft.trim()} className="p-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 cursor-pointer"><Plus className="w-4 h-4"/></button></form>
      {confirm && <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between"><span className="text-[10px] font-semibold text-rose-600">Delete this note?</span><div className="flex gap-1"><button onClick={() => setConfirm(null)} className="p-1 rounded-md hover:bg-black/5"><X className="w-3 h-3"/></button><button onClick={() => { setNotes(v => v.filter(n => n.id !== confirm)); setConfirm(null); }} className="px-2 py-1 rounded-md bg-rose-500 text-white text-[10px] font-semibold">Delete</button></div></div>}
      <div className="grid grid-cols-2 gap-2">{sorted.map(n => <div key={n.id} className={`min-h-24 p-2.5 rounded-xl border shadow-xs flex flex-col justify-between ${n.color}`}>
        <textarea value={n.text} onChange={e => setNotes(v => v.map(x => x.id === n.id ? { ...x, text: e.target.value, updatedAt: Date.now() } : x))} className="w-full flex-1 resize-none bg-transparent text-[11px] leading-relaxed text-slate-800 dark:text-zinc-100 outline-none"/>
        <div className="flex items-center justify-between pt-1"><span className="text-[8px] text-slate-500">{new Date(n.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><div className="flex"><button title="Pin note" onClick={() => setNotes(v => v.map(x => x.id === n.id ? { ...x, pinned: !x.pinned } : x))} className="p-1 rounded-md hover:bg-white/60"><Pin className={`w-3 h-3 ${n.pinned ? 'fill-current text-amber-600' : 'text-slate-400'}`}/></button><button title="Delete note" onClick={() => setConfirm(n.id)} className="p-1 rounded-md hover:bg-white/60 text-slate-400 hover:text-rose-500"><Trash2 className="w-3 h-3"/></button></div></div>
      </div>)}</div>
    </div>
  </div>;
};
export default QuickNotesExtension;
