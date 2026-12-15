"use client";

import { useEffect } from "react";
import { trackException } from "@/lib/analytics";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    trackException(error, { surface: "global", digest: error.digest ?? null });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0a0a0c",
          color: "#f5f5f7",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 500 }}>Something went wrong</h1>
          <p style={{ color: "#8b8a96", fontSize: 14, lineHeight: 1.6 }}>{error.message}</p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 16,
              background: "#ff3ea5",
              color: "#0a0a0c",
              border: 0,
              padding: "10px 18px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
