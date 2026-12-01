import type { HsBridge } from "./types";

/**
 * 应用唯一的后端入口。
 *
 * - Electron 打包运行时：window.hs 由 preload.cjs 通过 contextBridge 注入；
 * - 浏览器直开（开发 / 静态验收）：动态加载 demo 桥，界面可以完整点一遍。
 *
 * demo 桥是独立 chunk，Electron 里根本不会被下载（也就不占启动路径）；
 * 顶层 await 在 Electron 33（Chromium 130）与 Vite es2022 目标下都成立。
 */
const injected = typeof window !== "undefined" ? (window as unknown as { hs?: HsBridge }).hs : undefined;

export const isDemo = !injected;

export const api: HsBridge = injected ?? (await import("./api.demo")).demoBridge;
