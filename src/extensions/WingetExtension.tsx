import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search, RefreshCw, Download, Trash2, ArrowUpCircle, PackageOpen, AlertTriangle, X, CheckCircle2 } from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';

type Tab='installed'|'search'|'upgrade';
interface Result { name:string; id:string; version:string; raw:string }
type OperationKind='install'|'uninstall'|'update';

function parseLines(output:string):Result[]{
 const lines=output.split(/\r?\n/).map(line=>line.trimEnd()).filter(line=>line.trim());
 const headerIndex=lines.findIndex(line=>/^Name\b/i.test(line.trim())||/\bName\s+Id\b/i.test(line.trim()));
 const data=headerIndex>=0?lines.slice(headerIndex+1):lines;
 const packages:Result[]=[];
 for(const rawLine of data){
  const raw=rawLine.trim();
  if(!raw||raw.startsWith('-')||/^The following\b/i.test(raw)||/^Found \d/i.test(raw)||/^No package/i.test(raw)||/^Name\s/i.test(raw)||/^A newer version/i.test(raw)||/^WARNING:/i.test(raw)||/^------/.test(raw))continue;
  const parts=raw.split(/\s{2,}/).map(part=>part.trim()).filter(Boolean);
  if(parts.length===0)continue;
  let name=parts[0]||'Unknown package';
  let id=parts[1]||'';
  let version=parts[2]||'';
  if(parts.length===1){
   const match=raw.match(/^(.+?)\s+([A-Za-z0-9][A-Za-z0-9._+\-/]*)$/);
   if(match){name=match[1].trim();id=match[2].trim();}
  }
  if(!id && name.includes('.') ){const match=name.match(/^(.+?)\s+(\S+)$/);if(match){name=match[1];id=match[2];}}
  packages.push({name:name.slice(0,100),id:id.slice(0,160),version,raw});
 }
 return packages;
}

export const WingetExtension:React.FC<ExtensionComponentProps>=({onBack,onNotify})=>{
 const [tab,setTab]=useState<Tab>('installed');
 const [query,setQuery]=useState('');
 const [loading,setLoading]=useState(false);
 const [output,setOutput]=useState('');
 const [results,setResults]=useState<Result[]>([]);
 const [busy,setBusy]=useState<{id:string;kind:OperationKind}|null>(null);
 const [completed,setCompleted]=useState<string|null>(null);
 const [confirm,setConfirm]=useState<string|null>(null);
 const run=async(action:Tab|'search',q='',forceRefresh=false)=>{
  setLoading(true);
  try{
   const res=await window.electronAPI?.wingetRun?.(action==='search'?'search':action,q,forceRefresh);
   const text=res?.output||'';
   setOutput(text);setResults(parseLines(text));
  }catch(e:any){setOutput(e.message||'Winget is unavailable');setResults([])}
  finally{setLoading(false)}
 };
 useEffect(()=>{if(tab!=='search')void run(tab)},[tab]);
 const action=async(kind:OperationKind,id:string)=>{
  setBusy({id,kind});
  const res=await window.electronAPI?.wingetRun?.(kind,id);
  const success=Boolean(res?.success);
  setBusy(null);
  if(success){setCompleted(id);playHapticSound('launch');window.setTimeout(()=>setCompleted(v=>v===id?null:v),3500)}
  else playHapticSound('click');
  onNotify?.(success?(kind==='uninstall'?'Package uninstall completed':kind==='update'?'Package update completed':'Package install completed'):(res?.output||'Winget command failed'),success?'success':'error');
  if(kind==='uninstall')setConfirm(null);
  void run(tab==='search'?'installed':tab,query);
 };
 return <div className="flex flex-col h-full overflow-hidden text-xs select-none">
  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap"><button type="button" title="Back to Extensions" onClick={onBack} className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"><ArrowLeft className="w-4 h-4 shrink-0"/><span className="font-semibold text-xs truncate">Winget</span></button><button type="button" title={loading?'Refreshing package list':'Refresh package list'} onClick={()=>void run(tab==='search'?'search':tab,query,true)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"><RefreshCw className={`w-3.5 h-3.5 ${loading?'animate-spin':''}`}/></button></div>
  <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
   <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100/80 dark:bg-zinc-900/60">{(['installed','search','upgrade'] as Tab[]).map(t=><button key={t} title={`${t==='upgrade'?'Available updates':t==='search'?'Search packages':'Installed packages'} tab`} onClick={()=>setTab(t)} className={`py-1 rounded-md text-[9px] font-semibold capitalize cursor-pointer ${tab===t?'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900':'text-slate-500 dark:text-zinc-400'}`}>{t==='upgrade'?'Updates':t}</button>)}</div>
   {tab==='search'&&<form onSubmit={e=>{e.preventDefault();if(query.trim())void run('search',query)}} className="flex gap-1.5"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search all Winget packages..." className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] outline-none"/><button title="Search Winget packages" className="p-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"><Search className="w-3.5 h-3.5"/></button></form>}
   {confirm&&<div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between"><div className="flex items-center gap-1.5 text-rose-600"><AlertTriangle className="w-3.5 h-3.5"/>   <span className="font-semibold text-[10px]">Uninstall {confirm}?</span></div><div className="flex gap-1"><button title="Cancel uninstall" onClick={()=>setConfirm(null)} className="p-1"><X className="w-3 h-3"/></button><button title={`Confirm uninstall of ${confirm}`} onClick={()=>void action('uninstall',confirm)} className="px-2 py-1 rounded-md bg-rose-500 text-white text-[9px] font-semibold">Uninstall</button></div></div>}
   {loading&&<div className="py-4 text-center text-slate-400 flex items-center justify-center gap-2"><RefreshCw className="w-3.5 h-3.5 animate-spin"/>{busy?'Working…':'Loading complete Winget list…'}</div>}
   {!loading&&results.length===0&&<div className="py-6 text-center text-slate-400 break-words">{output?output.split(/\r?\n/).slice(-4).join(' · '):'No packages found'}</div>}
   {!loading&&results.length>0&&<div className="flex items-center justify-between"><span className="text-[9px] text-slate-400">{results.length} packages</span></div>}
   <div className="space-y-1.5">{results.map((r,i)=>{
    const isBusy=busy?.id===r.id;
    return <div key={`${r.id}-${i}`} className="flex items-center gap-2 p-2 rounded-xl bg-slate-100/70 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.05]">
     <PackageOpen className="w-4 h-4 text-violet-500 shrink-0"/>
     <div className="min-w-0 flex-1"><div className="font-semibold truncate text-slate-800 dark:text-zinc-100">{r.name}</div><div className="font-mono text-[8px] truncate text-slate-400">{r.id}{r.version?` · ${r.version}`:''}</div></div>
     {isBusy?<span title={busy?.kind==='install'?'Downloading and installing package':busy?.kind==='update'?'Downloading and updating package':'Uninstalling package'} className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[9px] font-semibold"><RefreshCw className="w-3 h-3 animate-spin"/>{busy?.kind==='install'?'Downloading':busy?.kind==='update'?'Updating':'Uninstalling'}</span>:completed===r.id?<span title="Operation completed successfully" className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-semibold"><CheckCircle2 className="w-3 h-3"/>Completed</span>:tab==='installed'?<button title={`Uninstall ${r.name}`} onClick={()=>setConfirm(r.id)} disabled={!r.id} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"><Trash2 className="w-3.5 h-3.5"/></button>:tab==='upgrade'?<button title={`Download and update ${r.name}`} onClick={()=>void action('update',r.id)} disabled={!r.id} className="p-1.5 rounded-lg text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"><ArrowUpCircle className="w-3.5 h-3.5"/></button>:<button title={`Download and install ${r.name}`} onClick={()=>void action('install',r.id)} disabled={!r.id} className="p-1.5 rounded-lg text-sky-500 hover:bg-sky-500/10 cursor-pointer"><Download className="w-3.5 h-3.5"/></button>}
    </div>
   })}</div>
  </div>
 </div>;
};
export default WingetExtension;
