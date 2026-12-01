/**
 * 纯函数格式化工具：字节、字数、时间、路径、错误文本。
 */

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function formatBytes(n?: number | null): string {
  if (!n || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function formatChars(n?: number | null): string {
  if (!n || n <= 0) return "0 字";
  return `${n.toLocaleString("zh-CN")} 字`;
}

export function formatDuration(ms?: number | null): string {
  if (ms === undefined || ms === null) return "—";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 45_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.round(diff / 86_400_000)} 天前`;
  return formatDateTime(ts);
}

/** 把长路径压成「…/尾部」形式，保留可辨识信息。 */
export function shortPath(path: string, max = 52): string {
  if (!path) return "—";
  if (path.length <= max) return path;
  const parts = path.split(/[\\/]/).filter(Boolean);
  let tail = "";
  for (let i = parts.length - 1; i >= 0; i--) {
    const next = parts[i] + (tail ? "/" + tail : "");
    if (next.length + 2 > max) break;
    tail = next;
  }
  return tail ? "…/" + tail : "…" + path.slice(-(max - 1));
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return clamp(Math.round((part / total) * 100), 0, 100);
}

export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message || err.name;
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    try {
      return JSON.stringify(err);
    } catch {
      return "未知错误";
    }
  }
  return "未知错误";
}

export function sum(list: number[]): number {
  return list.reduce((a, b) => a + b, 0);
}

/** 列表按 key 分组，保持首次出现顺序。 */
export function groupBy<T>(list: T[], key: (item: T) => string): Array<{ key: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    const bucket = map.get(k);
    if (bucket) bucket.push(item);
    else map.set(k, [item]);
  }
  return Array.from(map, ([k, items]) => ({ key: k, items }));
}
