"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_CONTROL,
  FALLBACK_MODELS,
  FALLBACK_PLANS,
  type AppControl,
  type BootstrapPayload,
} from "./control/types";

const FALLBACK: BootstrapPayload = {
  ready: false,
  control: DEFAULT_CONTROL,
  models: FALLBACK_MODELS,
  plans: FALLBACK_PLANS,
  userPlan: {
    planId: FALLBACK_PLANS[0].id,
    planSlug: "free",
    planName: "Free",
    priceMonthly: 0,
    currency: "BDT",
    status: "active",
    rank: 0,
  },
};

export function useBootstrap(enabled: boolean) {
  const [data, setData] = useState<BootstrapPayload>(FALLBACK);
  const [loading, setLoading] = useState(enabled);

  const apply = useCallback((payload: BootstrapPayload) => {
    setData(payload);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const response = await fetch("/api/bootstrap");
      if (!response.ok) {
        apply(FALLBACK);
        return;
      }
      apply((await response.json()) as BootstrapPayload);
    } catch {
      apply(FALLBACK);
    }
  }, [apply, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/bootstrap");
        if (cancelled) return;
        if (!response.ok) {
          apply(FALLBACK);
          return;
        }
        apply((await response.json()) as BootstrapPayload);
      } catch {
        if (!cancelled) apply(FALLBACK);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apply, enabled]);

  return { bootstrap: data, loading, refresh, control: data.control as AppControl };
}
