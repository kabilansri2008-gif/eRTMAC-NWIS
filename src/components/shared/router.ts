"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

export interface HashRoute {
  path: string[];
  query: URLSearchParams;
  raw: string;
}

/** Tiny hash router enabling a full SPA inside the single `/` route. */
export function parseHash(): HashRoute {
  if (typeof window === "undefined") return { path: [], query: new URLSearchParams(), raw: "" };
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart] = raw.split("?");
  const path = pathPart.split("/").filter(Boolean);
  return { path, query: new URLSearchParams(queryPart ?? ""), raw };
}

export function useHashRoute(): [HashRoute, (to: string, opts?: { replace?: boolean }) => void] {
  const [route, setRoute] = React.useState<HashRoute>(() => parseHash());

  React.useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const navigate = React.useCallback((to: string, opts?: { replace?: boolean }) => {
    const target = to.startsWith("#") ? to : `#${to}`;
    if (opts?.replace) {
      window.history.replaceState(null, "", target);
      setRoute(parseHash());
    } else {
      window.location.hash = target.slice(1);
    }
  }, []);

  return [route, navigate];
}

export function navigateTo(to: string) {
  window.location.hash = to.replace(/^#/, "");
}
