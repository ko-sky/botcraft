"use client";

import { useEffect, useState } from "react";

import { fetchHealth } from "../lib/api";

type ApiConnectionStatus = "checking" | "online" | "offline";

const HEALTH_CHECK_INTERVAL_MS = 3000;

export function ApiStatus() {
  const [status, setStatus] = useState<ApiConnectionStatus>("checking");

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const checkHealth = async (): Promise<void> => {
      try {
        await fetchHealth();
        if (!cancelled) {
          setStatus("online");
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = undefined;
          }
        }
      } catch {
        if (!cancelled) {
          setStatus("offline");
        }
      }
    };

    void checkHealth();
    intervalId = setInterval(() => {
      void checkHealth();
    }, HEALTH_CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, []);

  const label =
    status === "checking" ? "API: checking…" : status === "online" ? "API: online" : "API: offline";

  return (
    <div className={`status-pill status-pill--${status}`} aria-live="polite">
      <span className="status-pill__dot" aria-hidden="true" />
      {label}
    </div>
  );
}
