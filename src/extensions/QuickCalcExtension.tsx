import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ExtensionComponentProps } from './types';

export const QuickCalcExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState('');
  const calculate = () => {
    if (!/^[\d\s.+\-*/()%]+$/.test(expression)) return setResult('Invalid');
    try {
      const value = Function(`"use strict"; return (${expression.replace(/(\d)%/g, '$1/100')})`)();
      setResult(Number.isFinite(value) ? String(Number(value.toPrecision(12))) : 'Invalid');
    } catch {
      setResult('Invalid');
    }
  };
  return (
    <div className="flex flex-col h-full text-slate-900 dark:text-zinc-100">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button onClick={onBack} className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800">
          <ArrowLeft className="w-4 h-4"/><span className="font-semibold text-xs">Quick Calc</span>
        </button>
      </div>
      <div className="p-3.5 space-y-2">
        <input autoFocus value={expression} onChange={(e) => setExpression(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && calculate()} placeholder="120+" className="w-full px-3 py-3 rounded-xl bg-slate-100 text-slate-900 placeholder:text-slate-400 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 font-mono text-lg outline-none"/>
        <button onClick={calculate} className="w-full py-2 rounded-lg bg-sky-500 text-white font-bold">=</button>
        {result && <div className="p-3 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-400 font-mono text-xl">{result}</div>}
      </div>
    </div>
  );
};

export default QuickCalcExtension;
