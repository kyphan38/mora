import { useEffect, useState } from 'react';
import { cachedObjectUrl, saveForLater } from '../platform/mediaCache';

/**
 * The URL to play: the device copy when there is one, otherwise the network
 * URL (and a copy is saved in the background for next time).
 * Returns null while checking, so the player does not start a download twice.
 */
export function useCachedMedia(url: string | null): string | null {
  // Keyed by url, so a new url reads as null until its own copy is found.
  const [found, setFound] = useState<{ url: string; src: string } | null>(null);
  // Drop it as soon as the url moves on: the cleanup below revokes its blob URL.
  if (found && found.url !== url) setFound(null);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    let objectUrl: string | null = null;
    void cachedObjectUrl(url).then((local) => {
      if (!alive) {
        if (local) URL.revokeObjectURL(local);
        return;
      }
      objectUrl = local;
      setFound({ url, src: local ?? url });
      if (!local) void saveForLater(url);
    });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  return found && found.url === url ? found.src : null;
}
