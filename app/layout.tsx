import type { ReactNode } from "react";

export const metadata = {
  title: "Dodona — your Kalshi key stays in your browser",
  description:
    "Demonstration: your Kalshi API key is signed in your browser and never sent to a server. Only the signature is forwarded through a key-blind proxy.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          background: "#0b0b0c",
          color: "#e7e7e9",
        }}
      >
        {children}
      </body>
    </html>
  );
}
