/**
 * 颜色工具：在任意用户强调色下维持可读性。
 * - accentInk：强调色底上的文字色（按钮）；
 * - accentText：浅色主题里把强调色压暗，作为小号文字/图标色，满足 4.5:1。
 */

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): Rgb {
  const raw = hex.trim().replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 61, g: 220, b: 132 };
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: Rgb): string {
  const part = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** 亮底用深墨、暗底用白字。 */
export function accentInk(hex: string): string {
  return luminance(hex) > 0.25 ? "#062316" : "#ffffff";
}

/**
 * 浅色主题的小号强调文字：按亮度逐步压暗到 0.105 以下。
 * 该阈值保证在白色与 bg-3 的淡色底上都至少 4.5:1。
 */
export function accentText(hex: string): string {
  if (luminance(hex) <= 0.105) return toHex(parseHex(hex));
  let factor = 0.95;
  while (factor > 0.3) {
    const base = parseHex(hex);
    const candidate = toHex({ r: base.r * factor, g: base.g * factor, b: base.b * factor });
    if (luminance(candidate) <= 0.105) return candidate;
    factor -= 0.02;
  }
  return toHex({ r: parseHex(hex).r * 0.35, g: parseHex(hex).g * 0.35, b: parseHex(hex).b * 0.35 });
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}
