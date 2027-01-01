import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Bot,
  KeyRound,
  RotateCcw,
  Copy,
  Check,
  Sparkles,
  Loader2,
  ChevronDown,
  Sliders,
  X,
  Plus,
  Paperclip,
  Brain,
  ArrowUp,
  Code2,
  FileText,
  Lightbulb,
} from 'lucide-react';
import { QuickAiProvider, QuickAiChatMessage } from '../types';
import { ExtensionComponentProps } from './types';
import {
  sendQuickAiChat,
  runOcrPostAction,
  playHapticSound,
} from '../services/electronService';

const AI_KEYS_STORAGE = 'edgedrop_quickai_keys_v1';
const AI_HISTORY_STORAGE = 'edgedrop_quickai_history_v1';

const PROVIDER_MODELS: Record<QuickAiProvider, string[]> = {
  openrouter: [
    'deepseek/deepseek-chat',
    'anthropic/claude-3.5-sonnet',
    'meta-llama/llama-3.1-70b-instruct',
    'openai/gpt-4o-mini',
  ],
  openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
  gemini: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash-thinking-exp-01-21'],
  codex: ['codex-davinci-002', 'gpt-4o'],
};

const STARTER_PROMPTS = [
  { icon: Code2, label: 'Debug code', prompt: 'Help me debug a tricky issue step by step.' },
  { icon: FileText, label: 'Summarize text', prompt: 'Summarize the key points clearly and concisely.' },
  { icon: Lightbulb, label: 'Brainstorm', prompt: 'Give me 5 sharp ideas for my project.' },
];

interface ChatBubble {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  model?: string;
  createdAt?: number;
}

export const QuickAiExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [provider, setProvider] = useState<QuickAiProvider>('openrouter');
  const [model, setModel] = useState<string>(PROVIDER_MODELS.openrouter[0]);
  const [systemPrompt, setSystemPrompt] = useState<string>('You are a concise, helpful desktop assistant.');
  const [apiKeys, setApiKeys] = useState<Record<QuickAiProvider, string>>(() => {
    try {
      const raw = localStorage.getItem(AI_KEYS_STORAGE);
      return raw ? JSON.parse(raw) : { openrouter: '', openai: '', gemini: '', codex: '' };
    } catch {
      return { openrouter: '', openai: '', gemini: '', codex: '' };
    }
  });

  const [messages, setMessages] = useState<ChatBubble[]>(() => {
    try {
      const raw = localStorage.getItem(AI_HISTORY_STORAGE);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 1 && parsed[0]?.id === 'init-msg') return [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [thinkMode, setThinkMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(AI_KEYS_STORAGE, JSON.stringify(apiKeys));
    } catch {}
  }, [apiKeys]);

  useEffect(() => {
    try {
      localStorage.setItem(AI_HISTORY_STORAGE, JSON.stringify(messages.slice(-50)));
    } catch {}
  }, [messages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSendMessage = async (overrideText?: string) => {
    const rawText = (overrideText !== undefined ? overrideText : input).trim();
    if ((!rawText && !attachedFile) || loading) return;
    const text = attachedFile
      ? `${rawText ? `${rawText}\n\n` : ''}[Attached File: ${attachedFile.name}]\n\`\`\`\n${attachedFile.content.slice(0, 8000)}\n\`\`\``
      : rawText;

    const userMsg: ChatBubble = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setAttachedFile(null);
    setShowModelMenu(false);
    setLoading(true);
    playHapticSound('click');

    try {
      const effectiveSystem = thinkMode
        ? `${systemPrompt.trim()} Think step-by-step and provide thorough, well-reasoned answers.`.trim()
        : systemPrompt.trim();
      const apiMessages: QuickAiChatMessage[] = [
        ...(effectiveSystem ? [{ role: 'system' as const, content: effectiveSystem }] : []),
        ...nextHistory.map((m) => ({ role: m.role, content: m.content })),
      ];

      const res = await sendQuickAiChat({
        provider,
        model,
        messages: apiMessages,
        apiKey: apiKeys[provider]?.trim() || '',
      });

      if (res.success && res.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            content: res.reply || '',
            model: res.modelUsed,
            createdAt: Date.now(),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `${res.error || 'Unable to connect to AI provider. Open the sliders icon above to add your API key.'}`,
            createdAt: Date.now(),
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Network Error: ${err?.message || 'Request failed'}`,
          createdAt: Date.now(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMessage = async (content: string, id: string) => {
    await runOcrPostAction(content, 'copy');
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const hasApiKey = Boolean(apiKeys[provider]?.trim());

  const renderComposer = () => (
    <div className={`relative w-full mx-auto ${isCentered ? 'max-w-2xl' : ''}`}>
      <input
        ref={attachInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            setAttachedFile({
              name: file.name,
              content: String(reader.result || ''),
            });
          };
          reader.readAsText(file);
          e.target.value = '';
        }}
      />

      {attachedFile && (
        <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-[10px] font-medium text-violet-700 dark:text-violet-300">
          <Paperclip className="w-3 h-3" />
          <span className="max-w-[180px] truncate">{attachedFile.name}</span>
          <button
            type="button"
            onClick={() => setAttachedFile(null)}
            className="hover:opacity-70 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Model Selector Popover */}
      {showModelMenu && (
        <div className="absolute left-0 bottom-14 z-40 w-[240px] max-h-[260px] overflow-y-auto custom-scrollbar rounded-2xl bg-white dark:bg-[#191a21] border border-slate-200 dark:border-white/[0.12] shadow-2xl p-2 space-y-2">
          {(['openrouter', 'openai', 'gemini', 'codex'] as QuickAiProvider[]).map((prov) => (
            <div key={prov} className="space-y-0.5">
              <div className="px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                {prov}
              </div>
              {PROVIDER_MODELS[prov].map((m) => {
                const isSelected = provider === prov && model === m;
                return (
                  <button
                    key={`${prov}-${m}`}
                    type="button"
                    onClick={() => {
                      setProvider(prov);
                      setModel(m);
                      setShowModelMenu(false);
                      playHapticSound('click');
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-violet-500/25 dark:text-violet-200 font-semibold'
                        : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="truncate">{m.split('/').pop()}</span>
                    {isSelected && <Check className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendMessage();
        }}
        className="flex flex-col gap-1.5 rounded-2xl bg-slate-100 dark:bg-[#1b1c24] border border-slate-200 dark:border-white/[0.1] px-3 py-2 shadow-sm focus-within:border-slate-400 dark:focus-within:border-white/25 transition-colors"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Message Quicky AI..."
          className="w-full bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none py-0.5"
          autoFocus
        />

        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => attachInputRef.current?.click()}
              title="Attach text/code file"
              className="w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowModelMenu((v) => !v)}
              title="Switch provider & model"
              className={`h-7 px-2.5 rounded-full flex items-center gap-1 shrink-0 cursor-pointer text-[10px] font-semibold transition-colors ${
                showModelMenu
                  ? 'bg-slate-900 text-white dark:bg-white/15 dark:text-white'
                  : 'bg-white/80 dark:bg-white/[0.06] text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              <Bot className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[96px]">{model.split('/').pop()}</span>
              <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setThinkMode((v) => !v);
                playHapticSound('click');
              }}
              title="Toggle deep reasoning"
              className={`h-7 px-2 rounded-full inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
                thinkMode
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              <Brain className="w-3 h-3" />
              {isCentered && <span>Think</span>}
            </button>
          </div>

          <button
            type="submit"
            disabled={(!input.trim() && !attachedFile) || loading}
            className="w-7 h-7 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black disabled:opacity-35 flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-xs hover:opacity-90"
            title="Send message"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 select-none bg-white dark:bg-[#0e0f13]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer min-w-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold truncate">Quicky AI</span>
          {!hasApiKey && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-semibold shrink-0">
              Add Key
            </span>
          )}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            title="API Keys & System Prompt"
            className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
              showConfig
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-black dark:border-white'
                : 'bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMessages([])}
            title="New Chat"
            className="p-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:text-rose-500 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="p-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 cursor-pointer"
            >
              {isCentered ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* API Key Configuration Drawer */}
      {showConfig && (
        <div className={`mx-4 mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#16171f] border border-slate-200 dark:border-white/[0.1] space-y-2.5 shrink-0 ${isCentered ? 'max-w-2xl self-center w-[calc(100%-2rem)]' : ''}`}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-violet-500" />
              {provider.toUpperCase()} Settings
            </span>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className={isCentered ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
            <input
              type="password"
              value={apiKeys[provider] || ''}
              onChange={(e) =>
                setApiKeys((prev) => ({ ...prev, [provider]: e.target.value }))
              }
              placeholder={`${provider} API Key`}
              className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#1e1f29] border border-slate-200 dark:border-white/[0.08] text-xs font-mono text-slate-900 dark:text-white outline-none"
            />
            <input
              type="text"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="System instructions..."
              className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#1e1f29] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-900 dark:text-white outline-none"
            />
          </div>
        </div>
      )}

      {messages.length === 0 ? (
        /* Clean Empty State for Both Center and Edge */
        <div className="flex-1 flex flex-col items-center justify-center px-4 gap-5">
          <div className="text-center space-y-1.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5 text-violet-500" />
            </div>
            <h2 className={`${isCentered ? 'text-xl' : 'text-sm'} font-bold tracking-tight text-slate-900 dark:text-white`}>
              How can I help today?
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {hasApiKey ? `Ready with ${model.split('/').pop()}` : 'Open settings to paste your API key'}
            </p>
          </div>

          <div className="w-full">{renderComposer()}</div>

          {isCentered && (
            <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => void handleSendMessage(item.prompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <item.icon className="w-3.5 h-3.5 text-violet-500" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Conversation Thread */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 py-4 select-text">
            <div className={`space-y-4 mx-auto ${isCentered ? 'max-w-2xl' : ''}`}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} group`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-400 dark:text-zinc-500 px-1 mb-1">
                      {isUser ? (
                        <span>You</span>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-600 dark:text-zinc-300">
                          <Sparkles className="w-3 h-3 text-violet-500" />
                          {(msg.model || model).split('/').pop()}
                        </span>
                      )}
                    </div>
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-wrap break-words leading-relaxed ${
                        isUser
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-black rounded-tr-sm shadow-xs'
                          : 'bg-slate-100 dark:bg-[#191a22] border border-slate-200 dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 rounded-tl-sm'
                      }`}
                    >
                      {msg.content}
                    </div>

                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.content, msg.id)}
                        className="opacity-0 group-hover:opacity-100 text-[10px] text-slate-500 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-white flex items-center gap-1 mt-1 px-1 transition-opacity cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copiedId === msg.id ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div className="flex items-center gap-2 text-slate-500 dark:text-zinc-400 text-xs py-2 px-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500" />
                  <span>Thinking...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Bottom Composer */}
          <div className="px-4 pb-3.5 pt-2 shrink-0 border-t border-slate-100 dark:border-white/[0.06]">
            {renderComposer()}
          </div>
        </>
      )}
    </div>
  );
};

export default QuickAiExtension;
