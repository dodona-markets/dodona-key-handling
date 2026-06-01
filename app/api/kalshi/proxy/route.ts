import { NextRequest } from "next/server";

// Web Crypto only (no node:crypto) — runs at edge. This route does no signing
// of its own; it just relays already-signed requests.
export const runtime = "edge";
export const dynamic = "force-dynamic";

// The trusted Kalshi base. The client CANNOT choose the host — we always
// forward to this origin — so the proxy can't be turned into an open relay.
// `||` (not `??`) so an empty-string env value falls back to the default.
const KALSHI_BASE = (
  process.env.KALSHI_API_BASE_URL || "https://demo-api.kalshi.co/trade-api/v2"
).replace(/\/$/, "");

/**
 * Key-blind proxy for the user's Kalshi account (`/portfolio/*`) calls.
 *
 * The browser signs each request locally — RSA-PSS over `timestamp+METHOD+path`
 * via Web Crypto (see lib/kalshi-client.ts) — and sends ONLY the resulting
 * KALSHI-ACCESS-* signature headers here. This route forwards them to Kalshi
 * verbatim.
 *
 * It NEVER receives the private key: the key lives in the tab's sessionStorage
 * and is used only inside the browser's crypto.subtle. That's the whole point —
 * this file is deliberately tiny so anyone can read it and confirm the proxy is
 * structurally incapable of seeing a key.
 *
 * Contract from the client:
 *   - the real HTTP method (GET/POST/DELETE/PATCH)
 *   - a JSON body, if any
 *   - KALSHI-ACCESS-KEY / -SIGNATURE / -TIMESTAMP  (the signature, not the key)
 *   - x-kalshi-path: the API path starting at `/portfolio/...` (query included)
 *
 * Kalshi signs only the pathname (not the host or query), so rebuilding the URL
 * from our own base keeps the signature valid while pinning the destination.
 */
async function handle(req: NextRequest): Promise<Response> {
  const path = req.headers.get("x-kalshi-path");
  const accessKey = req.headers.get("KALSHI-ACCESS-KEY");
  const signature = req.headers.get("KALSHI-ACCESS-SIGNATURE");
  const timestamp = req.headers.get("KALSHI-ACCESS-TIMESTAMP");

  if (!path || !accessKey || !signature || !timestamp) {
    return Response.json(
      { error: "Missing x-kalshi-path or KALSHI-ACCESS-* signature headers" },
      { status: 400 },
    );
  }

  // Scope guard: only the user's own account endpoints. The signature is bound
  // to this exact path, so even within /portfolio the request can't be altered.
  const pathOnly = path.split("?")[0];
  if (pathOnly !== "/portfolio" && !pathOnly.startsWith("/portfolio/")) {
    return Response.json({ error: "Only /portfolio/* paths are proxied" }, { status: 400 });
  }

  const init: RequestInit = {
    method: req.method,
    headers: {
      "KALSHI-ACCESS-KEY": accessKey,
      "KALSHI-ACCESS-SIGNATURE": signature,
      "KALSHI-ACCESS-TIMESTAMP": timestamp,
      "content-type": "application/json",
      accept: "application/json",
    },
    cache: "no-store",
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const body = await req.text();
    if (body) init.body = body;
  }

  const res = await fetch(`${KALSHI_BASE}${path}`, init);
  const text = await res.text();
  return new Response(text, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") ?? "application/json" },
  });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const PATCH = handle;
