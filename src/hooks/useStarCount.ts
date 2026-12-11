import { useEffect, useState } from 'react';

const CACHE_KEY = 'm68k-stars';
// Unauthenticated GitHub API allows only 60 req/h per IP, so don't refetch on every load.
const CACHE_TTL_MS = 60 * 60 * 1000;

function readCache(): number | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { count, at } = JSON.parse(raw) as { count: number; at: number };
    return Date.now() - at < CACHE_TTL_MS && Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
}

/** Star count for "owner/repo", or null while loading / when unavailable. The count is cosmetic, so failures stay silent. */
export function useStarCount(repo: string): number | null {
  const [count, setCount] = useState<number | null>(readCache);

  useEffect(() => {
    if (readCache() !== null || typeof fetch !== 'function') return;
    const controller = new AbortController();
    fetch(`https://api.github.com/repos/${repo}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { stargazers_count?: unknown }) => {
        if (typeof data.stargazers_count !== 'number') return;
        setCount(data.stargazers_count);
        try {
          window.localStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ count: data.stargazers_count, at: Date.now() }),
          );
        } catch {
          // storage unavailable: just skip caching
        }
      })
      .catch(() => {
        // offline, rate-limited or aborted: button works without the count
      });
    return () => controller.abort();
  }, [repo]);

  return count;
}
