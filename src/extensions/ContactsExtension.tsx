import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Search,
  UserPlus,
  Mail,
  Phone,
  Copy,
  Check,
  Star,
  Trash2,
  Share2,
  X,
  Users,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  openExternalLink,
  playHapticSound,
  triggerNativeWindowsShare,
} from '../services/electronService';

interface ContactItem {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  isFavorite: boolean;
}

const STORAGE_KEY = 'quickapps_ext_contacts_v1';

const AVATAR_GRADIENTS = [
  'from-violet-500 to-indigo-500',
  'from-sky-500 to-cyan-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-pink-500',
  'from-fuchsia-500 to-purple-500',
];

const DEFAULT_CONTACTS: ContactItem[] = [
  {
    id: 'c-1',
    name: 'Alex Rivera',
    role: 'Product Design',
    email: 'alex.rivera@studio.dev',
    phone: '+1 (555) 234-8910',
    isFavorite: true,
  },
  {
    id: 'c-2',
    name: 'Priya Nair',
    role: 'Systems Eng',
    email: 'priya@engineering.io',
    phone: '+1 (555) 876-5432',
    isFavorite: true,
  },
  {
    id: 'c-3',
    name: 'Marcus Vance',
    role: 'Release Lead',
    email: 'marcus@infra.cloud',
    phone: '+1 (555) 390-1122',
    isFavorite: false,
  },
];

function getAvatarGradient(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_GRADIENTS[sum % AVATAR_GRADIENTS.length];
}

export const ContactsExtension: React.FC<ExtensionComponentProps> = ({ onBack, isCentered }) => {
  const [contacts, setContacts] = useState<ContactItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_CONTACTS;
  });

  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter((c) => {
        if (onlyFavorites && !c.isFavorite) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [contacts, query, onlyFavorites]);

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const newContact: ContactItem = {
      id: `c-${Date.now()}`,
      name: name.trim(),
      role: role.trim(),
      email: email.trim(),
      phone: phone.trim(),
      isFavorite: true,
    };
    setContacts((prev) => [newContact, ...prev]);
    setName('');
    setRole('');
    setEmail('');
    setPhone('');
    setIsAdding(false);
    playHapticSound('launch');
  };

  const toggleFavorite = (id: string) => {
    setContacts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isFavorite: !c.isFavorite } : c))
    );
    playHapticSound('click');
  };

  const deleteContact = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    playHapticSound('click');
  };

  const handleCopy = (contact: ContactItem) => {
    const details = [contact.name, contact.email, contact.phone].filter(Boolean).join(' | ');
    void navigator.clipboard.writeText(details);
    setCopiedId(contact.id);
    playHapticSound('click');
    setTimeout(() => setCopiedId(null), 1200);
  };

  const getInitials = (fullName: string) =>
    fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Contacts</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-[9px] font-mono text-slate-600 dark:text-zinc-300">
            {filteredContacts.length}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="Filter favorites"
            onClick={() => {
              setOnlyFavorites((prev) => !prev);
              playHapticSound('click');
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
              onlyFavorites
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-300'
                : 'bg-slate-100 dark:bg-[#14151a] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Star className={`w-3 h-3 ${onlyFavorites ? 'fill-current' : ''}`} />
            {isCentered && <span>Starred</span>}
          </button>

          <button
            type="button"
            title={isAdding ? 'Cancel' : 'Add Contact'}
            onClick={() => {
              setIsAdding((prev) => !prev);
              playHapticSound('click');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black font-semibold text-[10px] cursor-pointer shadow-xs"
          >
            {isAdding ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
            {isCentered && <span>{isAdding ? 'Close' : 'Add'}</span>}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
        {isAdding && (
          <form
            onSubmit={handleAddContact}
            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] space-y-2.5"
          >
            <div className={isCentered ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name *"
                className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role / Company"
                className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number"
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-white dark:text-black cursor-pointer hover:opacity-90 transition-opacity"
            >
              Save Contact
            </button>
          </form>
        )}

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, role, email, phone..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/60"
          />
        </div>

        {/* Contact Grid System */}
        {filteredContacts.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-slate-500 dark:text-zinc-500">
            <Users className="w-7 h-7 mx-auto opacity-60" />
            <div className="text-xs font-medium">No contacts match your filter.</div>
          </div>
        ) : (
          <div className={isCentered ? 'grid grid-cols-2 lg:grid-cols-3 gap-3' : 'grid grid-cols-1 gap-2.5'}>
            {filteredContacts.map((contact) => (
              <div
                key={contact.id}
                className="group p-3.5 rounded-2xl bg-white dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] hover:border-violet-500/35 shadow-xs transition-all flex flex-col justify-between gap-3"
              >
                {/* Card Top */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${getAvatarGradient(
                        contact.name
                      )} text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 shadow-xs`}
                    >
                      {getInitials(contact.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[12px] text-slate-900 dark:text-zinc-100 truncate">
                        {contact.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                        {contact.role || 'Contact'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="Star contact"
                      onClick={() => toggleFavorite(contact.id)}
                      className={`p-1 rounded-lg transition-colors cursor-pointer ${
                        contact.isFavorite
                          ? 'text-amber-500'
                          : 'text-slate-300 dark:text-zinc-600 hover:text-amber-400'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${contact.isFavorite ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      title="Delete contact"
                      onClick={() => deleteContact(contact.id)}
                      className="p-1 rounded-lg text-slate-300 dark:text-zinc-600 hover:text-rose-500 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Metadata Lines */}
                <div className="space-y-1 text-[10px] font-mono text-slate-600 dark:text-zinc-400">
                  {contact.email && (
                    <div className="truncate flex items-center gap-1.5">
                      <Mail className="w-3 h-3 shrink-0 text-slate-400 dark:text-zinc-500" />
                      <span className="truncate">{contact.email}</span>
                    </div>
                  )}
                  {contact.phone && (
                    <div className="truncate flex items-center gap-1.5">
                      <Phone className="w-3 h-3 shrink-0 text-slate-400 dark:text-zinc-500" />
                      <span className="truncate">{contact.phone}</span>
                    </div>
                  )}
                </div>

                {/* Quick Action Pill Row */}
                <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    type="button"
                    disabled={!contact.email}
                    title={contact.email ? `Email ${contact.email}` : 'No email'}
                    onClick={() => {
                      if (contact.email) {
                        void openExternalLink(`mailto:${contact.email}`);
                        playHapticSound('launch');
                      }
                    }}
                    className="flex items-center justify-center py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-300 text-slate-700 dark:text-zinc-200 disabled:opacity-35 transition-colors cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!contact.phone}
                    title={contact.phone ? `Call ${contact.phone}` : 'No phone'}
                    onClick={() => {
                      if (contact.phone) {
                        void openExternalLink(`tel:${contact.phone.replace(/[^+\d]/g, '')}`);
                        playHapticSound('launch');
                      }
                    }}
                    className="flex items-center justify-center py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-300 text-slate-700 dark:text-zinc-200 disabled:opacity-35 transition-colors cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Copy details"
                    onClick={() => handleCopy(contact)}
                    className="flex items-center justify-center py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-300 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                  >
                    {copiedId === contact.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Share contact"
                    onClick={() => {
                      void triggerNativeWindowsShare({
                        title: contact.name,
                        text: `${contact.name} (${contact.role}) — ${contact.email} ${contact.phone}`,
                        mode: 'share-sheet',
                      });
                      playHapticSound('launch');
                    }}
                    className="flex items-center justify-center py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-300 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ContactsExtension;
