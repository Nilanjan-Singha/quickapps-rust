import { useEffect, useState } from 'react';
import { ShortcutCategory, ShortcutItem } from '../types';

const LOGO_CACHE_STORAGE_KEY = 'edgedrop_logo_cache_v1';
const MAX_LOCAL_CACHE_ENTRIES = 250;

// Synchronous in-memory cache hydrated at module load for 0ms first-paint rendering
const memoryLogoCache = new Map<string, string>();
const failedUrls = new Set<string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Hydrate memoryLogoCache synchronously from localStorage
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const raw = window.localStorage.getItem(LOGO_CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.length > 0) {
          memoryLogoCache.set(k, v);
        }
      }
    }
  }
} catch {
  // Ignore storage parse errors
}

function scheduleStorageFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      // Keep most recent entries if over limit
      if (memoryLogoCache.size > MAX_LOCAL_CACHE_ENTRIES) {
        const keys = Array.from(memoryLogoCache.keys());
        const toDelete = keys.slice(0, memoryLogoCache.size - MAX_LOCAL_CACHE_ENTRIES);
        for (const k of toDelete) {
          memoryLogoCache.delete(k);
        }
      }
      const obj: Record<string, string> = {};
      for (const [k, v] of memoryLogoCache.entries()) {
        // Only persist data: URLs or compact strings
        if (v.startsWith('data:') && v.length < 65000) {
          obj[k] = v;
        }
      }
      window.localStorage.setItem(LOGO_CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Ignore quota errors
    }
  }, 400);
}

export function getCachedLogoSync(url?: string): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('data:')) return url;
  return memoryLogoCache.get(url);
}

export function setCachedLogo(key: string, dataUrl: string): void {
  if (!key || !dataUrl) return;
  memoryLogoCache.set(key, dataUrl);
  if (dataUrl.startsWith('data:')) {
    scheduleStorageFlush();
  }
}

export function isValidDomainForFavicon(domain: string): boolean {
  if (!domain || domain.length < 3) return false;
  const parts = domain.split('.');
  if (parts.length < 2) return false;
  const tld = parts[parts.length - 1];
  return tld.length >= 2 && /^[a-z0-9-]+$/i.test(tld);
}

export async function resolveLogoUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  if (failedUrls.has(url)) return null;

  const cached = memoryLogoCache.get(url);
  if (cached) return cached;

  const existing = inFlightRequests.get(url);
  if (existing) return existing;

  const promise = (async () => {
    try {
      // 1. In Electron, use main process disk + memory cache (bypasses CORS and persists dataUrl)
      if (typeof window !== 'undefined' && window.electronAPI?.resolveLogo) {
        const dataUrl = await window.electronAPI.resolveLogo(url);
        if (dataUrl) {
          setCachedLogo(url, dataUrl);
          return dataUrl;
        }
      }

      // 2. Browser / Web Preview: preload image in browser memory cache
      const loadedUrl = await new Promise<string | null>((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(url);
        img.onerror = () => resolve(null);
        img.src = url;
      });

      if (loadedUrl) {
        memoryLogoCache.set(url, loadedUrl);
        return loadedUrl;
      }

      failedUrls.add(url);
      return null;
    } catch {
      failedUrls.add(url);
      return null;
    } finally {
      inFlightRequests.delete(url);
    }
  })();

  inFlightRequests.set(url, promise);
  return promise;
}

export async function resolveNativeFileIcon(targetPath?: string): Promise<string | null> {
  if (!targetPath) return null;
  const cacheKey = `native:${targetPath.toLowerCase()}`;
  const cached = memoryLogoCache.get(cacheKey);
  if (cached) return cached;

  if (typeof window === 'undefined' || !window.electronAPI?.getFileIcon) {
    return null;
  }

  const existing = inFlightRequests.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const dataUrl = await window.electronAPI!.getFileIcon(targetPath);
      if (dataUrl) {
        setCachedLogo(cacheKey, dataUrl);
        return dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export function prefetchShortcutLogos(shortcuts: ShortcutItem[]): void {
  if (typeof window === 'undefined') return;

  const runPrefetch = () => {
    for (const item of shortcuts) {
      if (item.logoUrl && !item.logoUrl.startsWith('data:') && !memoryLogoCache.has(item.logoUrl)) {
        void resolveLogoUrl(item.logoUrl);
      } else if (
        !item.logoUrl &&
        item.category === 'apps' &&
        (item.target.endsWith('.lnk') || item.target.endsWith('.exe'))
      ) {
        void resolveNativeFileIcon(item.target);
      }
    }
  };

  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(runPrefetch, { timeout: 1200 });
  } else {
    setTimeout(runPrefetch, 120);
  }
}

export function useCachedLogo(
  logoUrl?: string,
  targetPath?: string,
  category?: ShortcutCategory
): { src: string | undefined; onError: () => void } {
  const nativeKey = targetPath ? `native:${targetPath.toLowerCase()}` : undefined;

  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(() => {
    if (logoUrl) {
      return getCachedLogoSync(logoUrl) ?? logoUrl;
    }
    if (nativeKey) {
      return memoryLogoCache.get(nativeKey);
    }
    return undefined;
  });

  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    setHasFailed(false);

    if (logoUrl) {
      const syncHit = getCachedLogoSync(logoUrl);
      if (syncHit) {
        setResolvedSrc(syncHit);
        return;
      }
      // Show URL immediately while resolving/caching to dataUrl in background
      setResolvedSrc(logoUrl);
      let cancelled = false;
      void resolveLogoUrl(logoUrl).then((cachedUrl) => {
        if (cancelled) return;
        if (cachedUrl) {
          setResolvedSrc(cachedUrl);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    if (
      category === 'apps' &&
      targetPath &&
      (targetPath.toLowerCase().endsWith('.lnk') || targetPath.toLowerCase().endsWith('.exe'))
    ) {
      const syncNative = nativeKey ? memoryLogoCache.get(nativeKey) : undefined;
      if (syncNative) {
        setResolvedSrc(syncNative);
        return;
      }
      let cancelled = false;
      void resolveNativeFileIcon(targetPath).then((dataUrl) => {
        if (!cancelled && dataUrl) {
          setResolvedSrc(dataUrl);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    setResolvedSrc(undefined);
  }, [logoUrl, targetPath, category, nativeKey]);

  const handleError = () => {
    if (logoUrl) {
      failedUrls.add(logoUrl);
    }
    setHasFailed(true);
  };

  return {
    src: hasFailed ? undefined : resolvedSrc,
    onError: handleError,
  };
}
