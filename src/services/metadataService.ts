export interface UrlMetadata {
  url: string;
  domain: string;
  title: string;
  logoUrl: string;
  fallbackIcon: string;
}

// Well-known domain brand directory for instant, zero-latency accurate metadata & clean titles
const BRAND_DIRECTORY: Record<string, { title: string; logoUrl?: string; tags: string[] }> = {
  'youtube.com': {
    title: 'YouTube',
    tags: ['video', 'media', 'streaming'],
  },
  'youtu.be': {
    title: 'YouTube',
    tags: ['video', 'media'],
  },
  'github.com': {
    title: 'GitHub',
    tags: ['code', 'git', 'developer'],
  },
  'gitlab.com': {
    title: 'GitLab',
    tags: ['code', 'devops', 'git'],
  },
  'linear.app': {
    title: 'Linear',
    tags: ['issues', 'projects', 'tasks'],
  },
  'chatgpt.com': {
    title: 'ChatGPT',
    tags: ['ai', 'assistant', 'chat'],
  },
  'openai.com': {
    title: 'OpenAI',
    tags: ['ai', 'research'],
  },
  'claude.ai': {
    title: 'Claude AI',
    tags: ['ai', 'anthropic'],
  },
  'notion.so': {
    title: 'Notion',
    tags: ['workspace', 'wiki', 'notes'],
  },
  'figma.com': {
    title: 'Figma',
    tags: ['design', 'ui', 'creative'],
  },
  'spotify.com': {
    title: 'Spotify',
    tags: ['music', 'audio', 'streaming'],
  },
  'discord.com': {
    title: 'Discord',
    tags: ['chat', 'voice', 'community'],
  },
  'slack.com': {
    title: 'Slack',
    tags: ['team', 'work', 'chat'],
  },
  'reddit.com': {
    title: 'Reddit',
    tags: ['community', 'news', 'forum'],
  },
  'twitter.com': {
    title: 'X / Twitter',
    tags: ['social', 'news'],
  },
  'x.com': {
    title: 'X (Twitter)',
    tags: ['social', 'news'],
  },
  'dribbble.com': {
    title: 'Dribbble',
    tags: ['design', 'inspiration'],
  },
  'news.ycombinator.com': {
    title: 'Hacker News',
    tags: ['tech', 'news', 'discussion'],
  },
  'stackoverflow.com': {
    title: 'Stack Overflow',
    tags: ['dev', 'q&a', 'code'],
  },
  'netflix.com': {
    title: 'Netflix',
    tags: ['video', 'movies', 'streaming'],
  },
  'twitch.tv': {
    title: 'Twitch',
    tags: ['gaming', 'live', 'stream'],
  },
  'amazon.com': {
    title: 'Amazon',
    tags: ['shopping', 'store'],
  },
  'google.com': {
    title: 'Google',
    tags: ['search', 'workspace'],
  },
  'docs.google.com': {
    title: 'Google Docs',
    tags: ['docs', 'office', 'documents'],
  },
  'sheets.google.com': {
    title: 'Google Sheets',
    tags: ['spreadsheet', 'data', 'office'],
  },
  'drive.google.com': {
    title: 'Google Drive',
    tags: ['cloud', 'storage', 'files'],
  },
  'canva.com': {
    title: 'Canva',
    tags: ['design', 'graphics'],
  },
  'vercel.com': {
    title: 'Vercel',
    tags: ['deploy', 'cloud', 'hosting'],
  },
};

/**
 * Automatically fetch high-res logo & clean metadata from any URL or domain input
 */
export function extractUrlMetadata(input: string): UrlMetadata {
  let cleanInput = input.trim();
  if (!cleanInput) {
    return {
      url: '',
      domain: '',
      title: '',
      logoUrl: '',
      fallbackIcon: 'globe',
    };
  }

  // Prepend https:// if missing
  if (!/^https?:\/\//i.test(cleanInput)) {
    cleanInput = `https://${cleanInput}`;
  }

  let domain = '';
  let pathname = '';
  try {
    const parsed = new URL(cleanInput);
    domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    pathname = parsed.pathname;
  } catch {
    domain = cleanInput.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  }

  // Check known brand directory
  const knownBrand = BRAND_DIRECTORY[domain];

  let title = '';
  if (knownBrand) {
    title = knownBrand.title;
  } else {
    // Generate clean human-readable title from domain name
    const namePart = domain.split('.')[0] || domain;
    title = namePart.charAt(0).toUpperCase() + namePart.slice(1);
    if (pathname && pathname.length > 2 && pathname !== '/') {
      const sub = pathname.split('/').filter(Boolean)[0];
      if (sub) {
        title = `${title} (${sub})`;
      }
    }
  }

  // High-resolution logo via Google Favicon API (supports 128px high-res icons)
  const logoUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;

  return {
    url: cleanInput,
    domain,
    title,
    logoUrl,
    fallbackIcon: 'globe',
  };
}
