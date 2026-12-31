import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Bot,
  Send,
  KeyRound,
  RotateCcw,
  Copy,
  Check,
  Sparkles,
  Loader2,
  ChevronDown,
  User,
  Sliders,
  X,
  Plus,
  Paperclip,
  Brain,
  ArrowUp,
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

  const handleProviderChange = (newP: QuickAiProvider) => {
    setProvider(newP);
    setModel(PROVIDER_MODELS[newP][0]);
  };

  const handleSendMessage = async () => {
    const rawText = input.trim();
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
            content: `Error: ${res.error || 'Unable to connect to AI provider. Please verify your API key in settings.'}`,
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
          content: `Network Exception: ${err?.message || 'Request failed'}`,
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

  const renderPillInput = () => (
    <div className="relative w-full max-w-[540px] mx-auto">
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
        <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-[10px] text-violet-300">
          <Paperclip className="w-3 h-3" />
          <span className="max-w-[200px] truncate">{attachedFile.name}</span>
          <button
            type="button"
            onClick={() => setAttachedFile(null)}
            className="hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Model Selector Popover above +/Model button */}
      {showModelMenu && (
        <div className="absolute left-0 bottom-12 z-40 w-[260px] max-h-[240px] overflow-y-auto custom-scrollbar rounded-2xl bg-[#1a1a22] border border-white/[0.12] shadow-2xl p-2 space-y-2">
          {(['openrouter', 'openai', 'gemini', 'codex'] as QuickAiProvider[]).map((prov) => (
            <div key={prov} className="space-y-1">
              <div className="px-2 text-[9px] font-bold uppercase tracking-wider text-zinc-400">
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
                        ? 'bg-violet-500/25 text-violet-200 font-semibold'
                        : 'text-zinc-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="truncate">{m.split('/').pop()}</span>
                    {isSelected && <Check className="w-3 h-3 text-violet-300 shrink-0" />}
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
        className="flex items-center gap-1.5 rounded-full bg-[#24242c] border border-white/[0.1] px-2.5 py-1.5 shadow-lg focus-within:border-violet-400/50 transition-colors"
      >
        <button
          type="button"
          onClick={() => attachInputRef.current?.click()}
          title="Attach file to prompt"
          className="w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowModelMenu((v) => !v)}
          title={`Model: ${provider} / ${model.split('/').pop()}`}
          className={`h-7 px-2 rounded-full flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
            showModelMenu
              ? 'bg-violet-500/25 text-violet-200'
              : 'hover:bg-white/[0.08] text-zinc-300 hover:text-white'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Quicky AI"
          className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-zinc-400 outline-none px-1.5"
          autoFocus
        />

        <button
          type="button"
          onClick={() => {
            setThinkMode((v) => !v);
            playHapticSound('click');
          }}
          title="Toggle deep thinking mode"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
            thinkMode
              ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
              : 'text-zinc-300 hover:bg-white/[0.06]'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          <span>Think</span>
        </button>

        <button
          type="submit"
          disabled={(!input.trim() && !attachedFile) || loading}
          className="w-8 h-8 rounded-full bg-violet-400 hover:bg-violet-300 disabled:opacity-40 text-black flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-sm"
          title="Send"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4 stroke-[2.5]" />}
        </button>
      </form>
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 select-none bg-[#17171d]">
      {/* Compact Navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Quicky AI
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[9px] font-mono text-zinc-400 truncate max-w-[120px]">
            {model.split('/').pop()}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            title="Configure API Keys & System Prompt"
            className={`ed-icon-btn ${showConfig ? '!bg-white/20 !text-white' : ''}`}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMessages([])}
            title="New Chat"
            className="ed-icon-btn hover:!text-rose-400"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* API Key Configuration Drawer */}
      {showConfig && (
        <div className="mx-3 mt-2 p-2.5 rounded-2xl bg-[#202028] space-y-2 shrink-0 border border-violet-500/30">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1">
              <KeyRound className="w-3 h-3" />
              {provider.toUpperCase()} API Key & Instructions
            </span>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="password"
            value={apiKeys[provider] || ''}
            onChange={(e) =>
              setApiKeys((prev) => ({ ...prev, [provider]: e.target.value }))
            }
            placeholder={`Enter ${provider} API Key...`}
            className="ed-search-input w-full !py-1.5 !text-xs font-mono"
          />
          <input
            type="text"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="System Instructions..."
            className="ed-search-input w-full !py-1.5 !text-[11px]"
          />
        </div>
      )}

      {messages.length === 0 ? (
        /* Centered Empty State matching reference */
        <div className="flex-1 flex flex-col items-center justify-center px-4 gap-5">
          <h2 className="text-xl font-semibold tracking-tight text-white text-center">
            What&apos;s on the agenda today?
          </h2>
          {renderPillInput()}
        </div>
      ) : (
        <>
          {/* Messages Scroll Area */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-3 select-text">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} group`}
                >
                  <div className="flex items-center gap-1 text-[9px] text-zinc-500 px-1 mb-0.5">
                    {isUser ? (
                      <span>You</span>
                    ) : (
                      <span className="flex items-center gap-1 text-violet-400">
                        <Sparkles className="w-2.5 h-2.5" />
                        {msg.model || provider}
                      </span>
                    )}
                  </div>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs whitespace-pre-wrap break-words leading-relaxed ${
                      isUser
                        ? 'bg-violet-600 text-white rounded-tr-xs'
                        : 'bg-[#22222b] border border-white/[0.08] text-zinc-100 rounded-tl-xs'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg.content, msg.id)}
                      className="opacity-0 group-hover:opacity-100 text-[9px] text-zinc-500 hover:text-white flex items-center gap-1 mt-0.5 px-1 transition-opacity cursor-pointer"
                    >
                      {copiedId === msg.id ? <Check className="w-2.5 h-2.5 text-violet-400" /> : <Copy className="w-2.5 h-2.5" />}
                      {copiedId === msg.id ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-zinc-400 text-xs py-2 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                <span>Thinking...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Pill Input */}
          <div className="p-3 shrink-0">
            {renderPillInput()}
          </div>
        </>
      )}
    </div>
  );
};

export default QuickAiExtension;
