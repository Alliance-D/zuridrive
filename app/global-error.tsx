"use client";

/**
 * app/global-error.tsx — the last error boundary.
 *
 * app/[locale]/error.tsx catches errors inside a page. It cannot catch one
 * thrown by app/[locale]/layout.tsx itself, because it renders inside that
 * layout; without this file such an error shows Next's unstyled default. It
 * replaces the whole document, so it renders <html> and <body> itself and,
 * like app/not-found.tsx, depends on nothing from the [locale] tree — there
 * are no translations here, because the providers that serve them may be
 * what failed.
 */

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global error]", error);
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#F7F3EC",
          color: "#1C1917",
          padding: "16px",
        }}
      >
        <div style={{ maxWidth: 480, textAlign: "center" }}>
          <h1 style={{ fontSize: 28, fontWeight: 500, margin: "0 0 12px" }}>
            That didn&apos;t work.
          </h1>
          <p style={{ lineHeight: 1.7, margin: "0 0 24px", color: "#57534E" }}>
            Something went wrong on our side. No payment was taken and no booking
            was changed. Trying again usually works.
          </p>
          <button
            onClick={reset}
            style={{
              background: "#1B4332",
              color: "#fff",
              border: 0,
              borderRadius: 999,
              padding: "12px 24px",
              fontSize: 16,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {error.digest && (
            <p style={{ marginTop: 32, fontFamily: "monospace", fontSize: 12, color: "#78716C" }}>
              Reference: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
