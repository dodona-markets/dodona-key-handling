/**
 * Kalshi API client — the signing half of Dodona's "your key never leaves the
 * browser" guarantee.
 *
 * Every authenticated request is signed HERE, in the browser, with the Web
 * Crypto API (RSA-PSS), using the key held in this tab's sessionStorage. The
 * signed request is then handed to a thin same-origin proxy
 * (app/api/kalshi/proxy/route.ts) that forwards ONLY the resulting signature to
 * Kalshi. The private key itself is never put into any request body, header,
 * URL, or cookie.
 *
 * This is the actual code Dodona runs. The README explains how to confirm the
 * claim in your own browser's DevTools.
 */

export interface KalshiCredentials {
  apiKeyId: string;
  privateKeyPem: string;
}

// Kalshi's public sandbox. The signature is computed over the request PATH, not
// the host, so the proxy can forward to whichever environment it's configured
// for and the signature still verifies.
const DEFAULT_BASE_URL = "https://demo-api.kalshi.co/trade-api/v2";

// ─── Signing (Web Crypto — runs in the browser, no Node APIs) ───────────────

async function signRequest(
  creds: KalshiCredentials,
  method: string,
  path: string,
): Promise<{ signature: string; timestamp: string }> {
  const timestamp = Date.now().toString();
  const pathForSig = path.split("?")[0];
  const message = `${timestamp}${method.toUpperCase()}${pathForSig}`;

  const keyData = pemToPkcs8ArrayBuffer(creds.privateKeyPem);
  const key = await globalThis.crypto.subtle.importKey(
    "pkcs8",
    keyData,
    { name: "RSA-PSS", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const data = new TextEncoder().encode(message);
  // Kalshi uses saltLength = digest length (SHA-256 → 32 bytes).
  const sigBuf = await globalThis.crypto.subtle.sign(
    { name: "RSA-PSS", saltLength: 32 },
    key,
    data,
  );
  return { signature: arrayBufferToBase64(sigBuf), timestamp };
}

function pemToPkcs8ArrayBuffer(pem: string): ArrayBuffer {
  const trimmed = pem.trim();
  if (trimmed.includes("BEGIN RSA PRIVATE KEY")) {
    // PKCS#1: wrap in a PKCS#8 PrivateKeyInfo envelope so Web Crypto's
    // importKey accepts it (Web Crypto only takes PKCS#8).
    const pkcs1 = base64ToBytes(stripPemHeaders(trimmed));
    return wrapPkcs1AsPkcs8(pkcs1).buffer as ArrayBuffer;
  }
  if (!trimmed.includes("BEGIN PRIVATE KEY")) {
    throw new Error(
      "Unrecognized PEM. Expected -----BEGIN PRIVATE KEY----- (PKCS#8) or " +
        "-----BEGIN RSA PRIVATE KEY----- (PKCS#1).",
    );
  }
  return base64ToBytes(stripPemHeaders(trimmed)).buffer as ArrayBuffer;
}

function stripPemHeaders(pem: string): string {
  return pem
    .replace(/-----BEGIN[^-]+-----/g, "")
    .replace(/-----END[^-]+-----/g, "")
    .replace(/\s/g, "");
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Wrap a PKCS#1 RSA private-key DER in a PKCS#8 PrivateKeyInfo envelope:
 *   PrivateKeyInfo ::= SEQUENCE {
 *     version    INTEGER (0),
 *     algorithm  AlgorithmIdentifier { rsaEncryption, NULL },
 *     privateKey OCTET STRING containing the PKCS#1 RSAPrivateKey
 *   }
 */
function wrapPkcs1AsPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algorithm = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01,
    0x01, 0x05, 0x00,
  ]);
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  const octetHeader = buildAsn1Header(0x04, pkcs1.length);
  const inner = version.length + algorithm.length + octetHeader.length + pkcs1.length;
  const seqHeader = buildAsn1Header(0x30, inner);

  const out = new Uint8Array(seqHeader.length + inner);
  let o = 0;
  out.set(seqHeader, o); o += seqHeader.length;
  out.set(version, o); o += version.length;
  out.set(algorithm, o); o += algorithm.length;
  out.set(octetHeader, o); o += octetHeader.length;
  out.set(pkcs1, o);
  return out;
}

function buildAsn1Header(tag: number, length: number): Uint8Array {
  if (length < 0x80) return new Uint8Array([tag, length]);
  if (length < 0x100) return new Uint8Array([tag, 0x81, length]);
  if (length < 0x10000) {
    return new Uint8Array([tag, 0x82, (length >> 8) & 0xff, length & 0xff]);
  }
  throw new Error("Key too large for ASN.1 wrapping.");
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.byteLength; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

// ─── Client ─────────────────────────────────────────────────────────────────

export interface KalshiClientOptions {
  baseUrl?: string;
  credentials?: KalshiCredentials;
  /**
   * When set, authenticated requests are signed locally and sent to this URL —
   * the key-blind proxy — instead of directly to Kalshi (which CORS blocks from
   * the browser anyway). Only the signature crosses the wire.
   */
  proxyUrl?: string;
}

export class KalshiClient {
  readonly baseUrl: string;
  readonly creds?: KalshiCredentials;
  readonly proxyUrl?: string;

  constructor(opts: KalshiClientOptions = {}) {
    this.baseUrl = (
      opts.baseUrl ||
      process.env.NEXT_PUBLIC_KALSHI_API_BASE_URL ||
      DEFAULT_BASE_URL
    ).replace(/\/$/, "");
    this.creds = opts.credentials;
    this.proxyUrl = opts.proxyUrl;
  }

  async request<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json",
    };

    if (this.creds) {
      // Sign in the browser. Only these three headers — never the key — leave.
      const apiPath = new URL(url).pathname;
      const { signature, timestamp } = await signRequest(this.creds, method, apiPath);
      headers["KALSHI-ACCESS-KEY"] = this.creds.apiKeyId;
      headers["KALSHI-ACCESS-SIGNATURE"] = signature;
      headers["KALSHI-ACCESS-TIMESTAMP"] = timestamp;
    }

    // Route through the key-blind proxy: it rebuilds the URL from its own base,
    // so we send just the API path. The private key never appears here.
    let target = url;
    if (this.proxyUrl && this.creds) {
      target = this.proxyUrl;
      headers["x-kalshi-path"] = path;
    }

    const res = await fetch(target, {
      method,
      headers,
      cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    const parsed = text ? safeJsonParse(text) : null;
    if (!res.ok) {
      throw new Error(`Kalshi ${method} ${path} → ${res.status}: ${text.slice(0, 200)}`);
    }
    return parsed as T;
  }

  getPortfolioBalance() {
    return this.request<{ balance: number; payout: number }>("GET", "/portfolio/balance");
  }

  getPositions() {
    return this.request<{ market_positions: unknown[]; event_positions: unknown[] }>(
      "GET",
      "/portfolio/positions?settlement_status=all&count_filter=position,total_traded&limit=100",
    );
  }
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Browser client for the user's own account calls. Signs each request locally
 * with the key held in sessionStorage and routes it through the key-blind
 * proxy. The private key never leaves the browser.
 */
export function kalshiBrowserClient(creds: KalshiCredentials): KalshiClient {
  return new KalshiClient({ credentials: creds, proxyUrl: "/api/kalshi/proxy" });
}
