import { useEffect, useState } from 'react';

export interface Me {
  email: string;
  name: string;
  given: string;
  picture?: string;
}

let cached: Promise<Me | null> | null = null;

/** The signed-in Google account, or null when sign-in is off (or in solo-only builds). */
export function fetchMe(): Promise<Me | null> {
  cached ??= fetch('/auth/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { user?: Me | null } | null) => d?.user ?? null)
    .catch(() => null);
  return cached;
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    void fetchMe().then((m) => live && setMe(m));
    return () => {
      live = false;
    };
  }, []);
  return me;
}

/** Send the browser to the sign-in page, coming back to where it was. */
export function goToSignIn() {
  location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
}
