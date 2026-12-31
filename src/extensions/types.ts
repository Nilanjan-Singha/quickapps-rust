import { ExtensionId } from '../types';

export interface ExtensionMeta {
  id: ExtensionId;
  title: string;
  shortTitle: string;
  accentColor: string;
}

export interface ExtensionDropPayload {
  files: string[];
  text?: string;
  mimeTypes?: string[];
  timestamp: number;
}

export interface ExtensionComponentProps {
  onBack: () => void;
  isCentered?: boolean;
  onExpandToCenter?: () => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  initialDroppedPayload?: ExtensionDropPayload | null;
}
