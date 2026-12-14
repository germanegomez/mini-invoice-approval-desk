"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useEffect } from "react";
import { markDeskReturn } from "@/hooks/useListMetrics";

export function DeskLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} onNavigate={markDeskReturn} />;
}

export function DeskHistoryNavigation() {
  useEffect(() => {
    function onPopState() {
      if (location.pathname === "/") markDeskReturn();
    }
    window.addEventListener("popstate", onPopState, true);
    return () => window.removeEventListener("popstate", onPopState, true);
  }, []);
  return null;
}
