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

export const ContactsExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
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

  const getInitials = (fullName: string) => {
    return fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Contacts</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Favorites"
            onClick={() => {
              setOnlyFavorites((prev) => !prev);
              playHapticSound('click');
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              onlyFavorites
                ? 'bg-amber-500/15 text-amber-500'
                : 'text-slate-400 hover:text-slate-800 dark:hover:text-zinc-200'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            title={isAdding ? 'Cancel' : 'Add Contact'}
            onClick={() => {
              setIsAdding((prev) => !prev);
              playHapticSound('click');
            }}
            className="p-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
          >
            {isAdding ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {isAdding && (
          <form
            onSubmit={handleAddContact}
            className="p-2.5 rounded-2xl bg-slate-100/80 dark:bg-zinc-900/90 border border-black/[0.06] dark:border-white/[0.08] space-y-2"
          >
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name *"
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 focus:outline-none"
            />
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Role"
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 focus:outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 focus:outline-none"
            />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
            >
              Save
            </button>
          </form>
        )}

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-100/80 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
          />
        </div>

        {/* Contact Cards */}
        <div className="space-y-2">
          {filteredContacts.map((contact) => (
            <div
              key={contact.id}
              className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] shadow-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white dark:bg-zinc-800 dark:text-zinc-100 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    {getInitials(contact.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                      {contact.name}
                    </div>
                    {contact.role && (
                      <div className="text-[10px] text-slate-400 dark:text-zinc-400 truncate">
                        {contact.role}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Favorite"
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
                    title="Delete"
                    onClick={() => deleteContact(contact.id)}
                    className="p-1 rounded-lg text-slate-300 dark:text-zinc-600 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Icon-Only Quick Actions with Label on Hover */}
              <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-black/[0.04] dark:border-white/[0.05]">
                <button
                  type="button"
                  disabled={!contact.email}
                  title={contact.email ? `Email (${contact.email})` : 'No email'}
                  onClick={() => {
                    if (contact.email) {
                      void openExternalLink(`mailto:${contact.email}`);
                      playHapticSound('launch');
                    }
                  }}
                  className="flex items-center justify-center py-1.5 rounded-lg bg-slate-100/80 dark:bg-zinc-800/80 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={!contact.phone}
                  title={contact.phone ? `Call (${contact.phone})` : 'No phone'}
                  onClick={() => {
                    if (contact.phone) {
                      void openExternalLink(`tel:${contact.phone.replace(/[^+\d]/g, '')}`);
                      playHapticSound('launch');
                    }
                  }}
                  className="flex items-center justify-center py-1.5 rounded-lg bg-slate-100/80 dark:bg-zinc-800/80 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title="Copy"
                  onClick={() => handleCopy(contact)}
                  className="flex items-center justify-center py-1.5 rounded-lg bg-slate-100/80 dark:bg-zinc-800/80 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                >
                  {copiedId === contact.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  title="Share"
                  onClick={() => {
                    void triggerNativeWindowsShare({
                      title: contact.name,
                      text: `${contact.name} (${contact.role}) — ${contact.email} ${contact.phone}`,
                      mode: 'share-sheet',
                    });
                    playHapticSound('launch');
                  }}
                  className="flex items-center justify-center py-1.5 rounded-lg bg-slate-100/80 dark:bg-zinc-800/80 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ContactsExtension;
