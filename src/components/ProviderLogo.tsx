import React from 'react';
import { MailProvider, MusicProvider } from '../types';

export const ProviderLogo: React.FC<{
  provider: MailProvider | MusicProvider | 'gdrive' | 'onedrive';
  className?: string;
}> = ({ provider, className = 'w-3.5 h-3.5' }) => {
  if (provider === 'proton') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 14.93V18h-2v-1.07A4.002 4.002 0 0 1 8 13v-1h2v1a2 2 0 1 0 4 0v-1.5a1.5 1.5 0 0 0-1.5-1.5H11a3.5 3.5 0 0 1-3.5-3.5V6a4 4 0 0 1 8 0v1h-2V6a2 2 0 1 0-4 0v.5c0 .28.22.5.5.5h1.5a3.5 3.5 0 0 1 3.5 3.5v2.43a4.002 4.002 0 0 1-2 3.5z"
          fill="#6d4aff"
        />
      </svg>
    );
  }

  if (provider === 'spotify') {
    return (
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="#1ED760" />
        <path
          d="M16.9 10.6c-3.1-1.8-8.2-2-11.2-1.1a.9.9 0 1 1-.5-1.7c3.5-1.1 9.1-.9 12.7 1.3a.9.9 0 0 1-1 1.5Zm-.8 2.8c-.2.4-.7.5-1.1.3-2.6-1.6-6.5-2.1-9.6-1.1a.8.8 0 0 1-.5-1.5c3.5-1.1 7.9-.5 10.9 1.3.4.2.5.7.3 1Zm-1.2 2.7c-.2.3-.6.4-.9.2-2.2-1.4-5-1.7-8.3-.9a.7.7 0 1 1-.3-1.3c3.6-.8 6.7-.5 9.2 1.1.3.2.4.6.3.9Z"
          fill="#000"
        />
      </svg>
    );
  }

  if (provider === 'youtube') {
    return (
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="#FF0033" />
        <circle
          cx="12"
          cy="12"
          r="6.2"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.4"
        />
        <polygon points="10.4,9.3 15.1,12 10.4,14.7" fill="#FFFFFF" />
      </svg>
    );
  }

  if (provider === 'microsoft' || provider === 'onedrive') {
    return (
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#F25022" d="M2 2h9v9H2z" />
        <path fill="#7FBA00" d="M13 2h9v9h-9z" />
        <path fill="#00A4EF" d="M2 13h9v9H2z" />
        <path fill="#FFB900" d="M13 13h9v9h-9z" />
      </svg>
    );
  }

  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.2 12.2c0-.7-.1-1.4-.2-2.1H12v4h4.6a4 4 0 0 1-1.7 2.6v2.2h2.9c1.7-1.6 2.4-3.9 2.4-6.7Z"
        fill="#4285F4"
      />
      <path
        d="M12 20.5c2.4 0 4.4-.8 5.8-2.2l-2.9-2.2c-.8.5-1.8.8-2.9.8-2.2 0-4-1.5-4.7-3.5H4.3v2.3A8.8 8.8 0 0 0 12 20.5Z"
        fill="#34A853"
      />
      <path
        d="M7.3 13.4a5.3 5.3 0 0 1 0-3.4V7.7H4.3a8.8 8.8 0 0 0 0 8l3-2.3Z"
        fill="#FBBC05"
      />
      <path
        d="M12 6.5c1.3 0 2.4.4 3.3 1.3l2.5-2.5A8.4 8.4 0 0 0 12 2.5a8.8 8.8 0 0 0-7.7 5.2l3 2.3c.7-2 2.5-3.5 4.7-3.5Z"
        fill="#EA4335"
      />
    </svg>
  );
};
