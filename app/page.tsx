"use client";

import { useEffect, useState } from "react";
import { readCreds, writeCreds, type KalshiCreds } from "@/lib/credentials-store";
import { kalshiBrowserClient } from "@/lib/kalshi-client";

const box: React.CSSProperties = {
  maxWidth: 760,
  margin: "0 auto",
  padding: "48px 20px 80px",
};
const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#161618",
  border: "1px solid #2a2a2e",
  borderRadius: 6,
  color: "#e7e7e9",
  padding: "10px 12px",
  fontFamily: "inherit",
  fontSize: 13,
};
const btn: React.CSSProperties = {
  background: "#c9a14a",
  color: "#0b0b0c",
  border: "none",
  borderRadius: 6,
  padding: "10px 16px",
  fontFamily: "inherit",
  fontWeight: 600,
  cursor: "pointer",
};

export default function Home() {
  const [creds, setCreds] = useState<KalshiCreds | null>(null);
  const [keyId, setKeyId] = useState("");
  const [pem, setPem] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setCreds(readCreds()), []);

  async function connectAndFetch() {
    setError(null);
    setResult(null);
    if (!keyId.trim() || !pem.includes("PRIVATE KEY")) {
      setError("Enter your API key ID and a PEM private key block.");
      return;
    }
    const c: KalshiCreds = { apiKeyId: keyId.trim(), privateKeyPem: pem };
    setBusy(true);
    try {
      // Signs in THIS browser, sends only the signature to /api/kalshi/proxy.
      const balance = await kalshiBrowserClient(c).getPortfolioBalance();
      writeCreds(c); // persist to sessionStorage only after Kalshi accepts it
      setCreds(c);
      setResult(JSON.stringify(balance, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function fetchPositions() {
    if (!creds) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const pos = await kalshiBrowserClient(creds).getPositions();
      setResult(JSON.stringify(pos, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    writeCreds(null);
    setCreds(null);
    setKeyId("");
    setPem("");
    setResult(null);
    setError(null);
  }

  return (
    <main style={box}>
      <h1 style={{ fontSize: 22, marginBottom: 6 }}>
        Your Kalshi key stays in your browser
      </h1>
      <p style={{ color: "#9a9aa0", lineHeight: 1.6, marginTop: 0 }}>
        Paste a Kalshi API key below. It is signed locally with the Web Crypto
        API and stored only in this tab&rsquo;s <code>sessionStorage</code>. The
        request that goes out carries a <em>signature</em>, never the key — see
        for yourself.
      </p>

      <div
        style={{
          background: "#161618",
          border: "1px solid #2a2a2e",
          borderRadius: 8,
          padding: 16,
          margin: "20px 0",
          fontSize: 13,
          lineHeight: 1.6,
        }}
      >
        <strong style={{ color: "#c9a14a" }}>Verify it yourself</strong>
        <ol style={{ margin: "8px 0 0", paddingLeft: 20, color: "#c9c9cf" }}>
          <li>Open DevTools → <b>Network</b> before you connect.</li>
          <li>Connect with a key, then inspect the <code>/api/kalshi/proxy</code> request.</li>
          <li>
            Its headers contain <code>KALSHI-ACCESS-SIGNATURE</code> — and{" "}
            <b>nowhere</b> does <code>-----BEGIN&hellip;PRIVATE KEY-----</code>{" "}
            appear, in any request body, header, URL, or cookie.
          </li>
          <li>
            Check <b>Application → Session Storage</b>: the key sits there, and is
            gone the moment you close the tab.
          </li>
        </ol>
      </div>

      {!creds ? (
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ fontSize: 12, color: "#9a9aa0" }}>API Key ID</label>
          <input
            style={input}
            value={keyId}
            onChange={(e) => setKeyId(e.target.value)}
            placeholder="0123abcd-…"
            autoComplete="off"
            spellCheck={false}
          />
          <label style={{ fontSize: 12, color: "#9a9aa0" }}>Private key (PEM)</label>
          <textarea
            style={{ ...input, minHeight: 130, resize: "vertical" }}
            value={pem}
            onChange={(e) => setPem(e.target.value)}
            placeholder={"-----BEGIN RSA PRIVATE KEY-----\n…\n-----END RSA PRIVATE KEY-----"}
            autoComplete="off"
            spellCheck={false}
          />
          <button style={btn} onClick={connectAndFetch} disabled={busy}>
            {busy ? "Signing & fetching…" : "Connect & fetch balance"}
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button style={btn} onClick={fetchPositions} disabled={busy}>
            {busy ? "Fetching…" : "Fetch positions"}
          </button>
          <button
            style={{ ...btn, background: "#2a2a2e", color: "#e7e7e9" }}
            onClick={disconnect}
            disabled={busy}
          >
            Disconnect (clear sessionStorage)
          </button>
        </div>
      )}

      {error && (
        <pre style={{ color: "#e0696b", whiteSpace: "pre-wrap", marginTop: 18 }}>
          {error}
        </pre>
      )}
      {result && (
        <pre
          style={{
            background: "#161618",
            border: "1px solid #2a2a2e",
            borderRadius: 8,
            padding: 16,
            marginTop: 18,
            overflow: "auto",
            fontSize: 12.5,
          }}
        >
          {result}
        </pre>
      )}

      <p style={{ color: "#6a6a70", fontSize: 12, marginTop: 40, lineHeight: 1.6 }}>
        Runs against Kalshi&rsquo;s demo sandbox by default. The full source is{" "}
        ~4 files — read <code>lib/kalshi-client.ts</code> (signing) and{" "}
        <code>app/api/kalshi/proxy/route.ts</code> (the key-blind relay). Built
        by{" "}
        <a href="https://dodonamarkets.com" style={{ color: "#c9a14a" }}>
          Dodona
        </a>
        .
      </p>
    </main>
  );
}
