"use client";

/**
 * Credentials live in THIS TAB's sessionStorage only:
 *   - wiped automatically when you close the tab,
 *   - never written to localStorage,
 *   - never sent to a server (the signing in lib/kalshi-client.ts reads them
 *     here and signs in the browser; only the signature is transmitted).
 *
 * sessionStorage is same-origin + same-tab sandboxed. An in-memory-only key
 * would be marginally stricter but is defeated by XSS just the same and
 * wouldn't survive a reload — not worth the friction for this threat model.
 */

export interface KalshiCreds {
  apiKeyId: string;
  privateKeyPem: string;
}

const STORAGE_KEY = "dodona.kalshi.creds";

export function readCreds(): KalshiCreds | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KalshiCreds;
    return parsed.apiKeyId && parsed.privateKeyPem ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCreds(c: KalshiCreds | null): void {
  if (typeof window === "undefined") return;
  if (c) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(c));
  else window.sessionStorage.removeItem(STORAGE_KEY);
}
