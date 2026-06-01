# Your Kalshi key stays in your browser

This is how [Dodona](https://dodonamarkets.com) handles your Kalshi API key — published so you don't have to take our word for it.

**The claim:** your Kalshi private key is signed *in your browser* and is **never sent to our servers**. Only the resulting signature is forwarded to Kalshi through a proxy that is structurally incapable of seeing the key.

This repo is a tiny, runnable version of that exact mechanism. Run it, connect a key, and watch the network yourself.

## Why a proxy at all?

Kalshi's API doesn't allow direct calls from a browser (CORS). The usual workaround is to send the key to your own server and sign there — which means the key leaves the browser. We don't do that. Instead:

1. The browser signs each request locally with the Web Crypto API (RSA-PSS), using the key held only in `sessionStorage`.
2. It sends the request to a thin same-origin **proxy** carrying only the three `KALSHI-ACCESS-*` headers (key id, signature, timestamp).
3. The proxy forwards those to Kalshi. It never receives the private key.

Kalshi signs over the request *path* (not the host), so the proxy can rebuild the URL against its own trusted base and the signature still verifies. The proxy only relays `/portfolio/*` calls, and the signature is bound to one exact path — so it can't be repurposed.

```
browser (holds key, signs)  ──signature only──▶  /api/kalshi/proxy  ──▶  Kalshi
        sessionStorage                            (never sees the key)
```

## The whole thing is ~4 files

| File | Role |
|------|------|
| [`lib/kalshi-client.ts`](lib/kalshi-client.ts) | Signs requests in the browser (Web Crypto, RSA-PSS). This is where the key is used — and the only place. |
| [`lib/credentials-store.ts`](lib/credentials-store.ts) | Reads/writes the key to `sessionStorage` only. |
| [`app/api/kalshi/proxy/route.ts`](app/api/kalshi/proxy/route.ts) | The key-blind relay. Forwards signatures; cannot see a key. |
| [`app/page.tsx`](app/page.tsx) | The demo UI. |

## Run it

```bash
npm install
npm run dev
# open http://localhost:3000
```

Defaults to Kalshi's **demo** sandbox, so use a demo key. To point at another environment, set `KALSHI_API_BASE_URL` (e.g. `https://api.elections.kalshi.com/trade-api/v2`).

## Verify the claim yourself

1. Open DevTools → **Network**, then connect a key in the page.
2. Click the `POST`/`GET` to `/api/kalshi/proxy`. In **Headers** you'll see `KALSHI-ACCESS-SIGNATURE` and `KALSHI-ACCESS-TIMESTAMP`.
3. Search the entire request — body, headers, URL, cookies — for `BEGIN` or `PRIVATE KEY`. **It isn't there.** Only a base64 signature is.
4. Open **Application → Session Storage**: your key is here, scoped to this tab, and disappears when you close it. It's in no cookie and no `localStorage`.

What you're confirming: the signature is derived from your key but can't be reversed into it, and it's bound to a single request path + timestamp — so even the proxy operator only ever holds throwaway signatures, never your key.

> Want to confirm the **live** site matches this code? Do the same Network-tab check on the real app — you'll see the identical `/api/kalshi/proxy` shape with no key on the wire.

## License

[MIT](LICENSE) — © Dodona. Use it, audit it, copy the pattern.
