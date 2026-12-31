import React from 'react';
import {
  Globe,
  Terminal,
  CodeXml,
  FolderGit2,
  Folder,
  FileText,
  Sparkles,
  Music,
  MessageSquare,
  CheckSquare,
  BookOpen,
  Download,
  Image as ImageIcon,
  FileCode,
  Layers,
  Compass,
  Cpu,
  Bookmark,
  Link,
  Laptop,
  Archive,
  Monitor,
  HardDrive,
  FileSpreadsheet,
} from 'lucide-react';
import { ShortcutCategory } from '../types';

interface ShortcutIconProps {
  name?: string;
  category: ShortcutCategory;
  className?: string;
}

export const ShortcutIcon: React.FC<ShortcutIconProps> = ({ name, category, className = 'w-4 h-4' }) => {
  const normalized = (name || '').toLowerCase();

  // Desktop & system directories
  if (normalized.includes('desktop')) {
    return <Monitor className={className} />;
  }
  if (normalized.includes('drive') || normalized.includes('disk')) {
    return <HardDrive className={className} />;
  }
  if (normalized.includes('github') || normalized.includes('git')) {
    return <FolderGit2 className={className} />;
  }
  if (normalized.includes('download')) {
    return <Download className={className} />;
  }

  // File extension checks
  if (
    normalized.endsWith('.ts') ||
    normalized.endsWith('.tsx') ||
    normalized.endsWith('.js') ||
    normalized.endsWith('.jsx') ||
    normalized.endsWith('.py') ||
    normalized.endsWith('.rs') ||
    normalized.endsWith('.json') ||
    normalized.endsWith('.sh') ||
    normalized.endsWith('.zshrc') ||
    normalized.includes('config') ||
    normalized.includes('code')
  ) {
    return <FileCode className={className} />;
  }

  if (
    normalized.endsWith('.png') ||
    normalized.endsWith('.jpg') ||
    normalized.endsWith('.jpeg') ||
    normalized.endsWith('.svg') ||
    normalized.endsWith('.gif') ||
    normalized.includes('screenshot') ||
    normalized.includes('image')
  ) {
    return <ImageIcon className={className} />;
  }

  if (
    normalized.endsWith('.csv') ||
    normalized.endsWith('.xlsx') ||
    normalized.endsWith('.sheet')
  ) {
    return <FileSpreadsheet className={className} />;
  }

  if (
    normalized.endsWith('.zip') ||
    normalized.endsWith('.tar') ||
    normalized.endsWith('.gz')
  ) {
    return <Archive className={className} />;
  }

  if (
    normalized.endsWith('.md') ||
    normalized.endsWith('.txt') ||
    normalized.endsWith('.pdf') ||
    normalized.endsWith('.doc') ||
    normalized.includes('note')
  ) {
    return <FileText className={className} />;
  }

  // App & Web brands
  if (normalized.includes('term') || normalized.includes('shell') || normalized.includes('bash')) {
    return <Terminal className={className} />;
  }
  if (normalized.includes('linear') || normalized.includes('task')) {
    return <CheckSquare className={className} />;
  }
  if (normalized.includes('gpt') || normalized.includes('ai')) {
    return <Sparkles className={className} />;
  }
  if (normalized.includes('music') || normalized.includes('spotify')) {
    return <Music className={className} />;
  }
  if (normalized.includes('slack') || normalized.includes('chat')) {
    return <MessageSquare className={className} />;
  }
  if (normalized.includes('figma') || normalized.includes('design')) {
    return <Compass className={className} />;
  }
  if (normalized.includes('docker') || normalized.includes('cpu')) {
    return <Cpu className={className} />;
  }

  // Category fallbacks
  if (category === 'websites') {
    return <Globe className={className} />;
  }
  if (category === 'files') {
    return <Folder className={className} />;
  }
  if (category === 'apps') {
    return <Laptop className={className} />;
  }

  return <Bookmark className={className} />;
};
