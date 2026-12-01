/**
 * 极简 hash 路由：#/overview、#/targets/codex。
 * 监听 hashchange，天然支持浏览器前进/后退。
 */
import { useEffect, useState } from "react";

export const DEFAULT_ROUTE = "/overview";

export function readRoute(): string {
  if (typeof window === "undefined") return DEFAULT_ROUTE;
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash || !hash.startsWith("/")) return DEFAULT_ROUTE;
  return hash;
}

export function navigate(path: string): void {
  if (typeof window === "undefined") return;
  if (readRoute() === path) return;
  window.location.hash = path;
}

export function useRoute(): string {
  const [route, setRoute] = useState<string>(() => readRoute());

  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener("hashchange", sync);
    if (!window.location.hash || !window.location.hash.startsWith("#/")) {
      window.history.replaceState(null, "", "#" + DEFAULT_ROUTE);
      setRoute(DEFAULT_ROUTE);
    }
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  return route;
}
