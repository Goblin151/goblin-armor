#!/usr/bin/env node
/*
  截图工具（WebDriver over HTTP，不引入任何 npm 依赖）。

  Firefox 自带的 --screenshot 只等 load 事件，页面还在异步初始化时就会拍到骨架屏；
  这里用 geckodriver 起会话，等到 .app-shell 渲染完成、骨架消失后再截，
  顺便支持「浅色主题预览」「窄屏断点」两种验收视角。

  用法：
    geckodriver --port 4444 &
    node scripts/shots.mjs http://127.0.0.1:8100 docs/screenshots
*/
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://127.0.0.1:8100";
const outDir = process.argv[3] || "docs/screenshots";
const WD = process.env.WEBDRIVER_URL || "http://127.0.0.1:4444";

const ROUTES = [
  ["overview", "#/overview"],
  ["targets", "#/targets"],
  ["detail", "#/targets/claude"],
  ["prompts", "#/prompts"],
  ["skills", "#/skills"],
  ["mcp", "#/mcp"],
  ["patches", "#/patches"],
  ["diagnostics", "#/diagnostics"],
  ["logs", "#/logs"],
  ["settings", "#/settings"],
  ["about", "#/about"],
  ["tutorial", "#/tutorial"],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(method, url, body) {
  const res = await fetch(WD + url, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(method + " " + url + " -> " + res.status + " " + JSON.stringify(json).slice(0, 200));
  return json.value;
}

async function startSession() {
  const v = await req("POST", "/session", {
    capabilities: {
      alwaysMatch: {
        browserName: "firefox",
        "moz:firefoxOptions": {
          args: ["-headless", "--width=1440", "--height=900"],
          prefs: { "dom.webnotifications.enabled": false },
        },
      },
    },
  });
  return v.sessionId;
}

async function waitReady(sid, timeout = 9000) {
  const started = Date.now();
  const probe = "return !!(document.querySelector('.app') && !document.querySelector('.skeleton, .boot'));";
  while (Date.now() - started < timeout) {
    const ok = await req("POST", "/session/" + sid + "/execute/sync", { script: probe, args: [] });
    if (ok) return true;
    await sleep(150);
  }
  return false;
}

async function shoot(sid, name, hash, size, theme) {
  await req("POST", "/session/" + sid + "/window/rect", { width: size[0], height: size[1], x: 0, y: 0 });
  await req("POST", "/session/" + sid + "/url", { url: base + "/" + hash });
  const ready = await waitReady(sid);
  if (!ready) console.warn("! wait timeout, screenshot may show skeleton: " + name);
  if (theme) {
    // 走界面上的主题切换按钮（真实交互），而不是直接改 dataset —— 后者会留下未重绘的图层
    const label = theme === "light" ? "浅色" : "深色";
    await req("POST", "/session/" + sid + "/execute/sync", {
      script: "const b=document.querySelector('[aria-label=\\'' + arguments[0] + '\\']'); if(b){b.click(); return true;} return false;",
      args: [label],
    });
    await sleep(350);
  }
  await sleep(280);
  const b64 = await req("GET", "/session/" + sid + "/screenshot");
  const file = path.join(outDir, name + ".png");
  fs.writeFileSync(file, Buffer.from(b64, "base64"));
  console.log("saved " + file + " " + size[0] + "x" + size[1] + (theme ? " " + theme : ""));
}

const sid = await startSession();
try {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, hash] of ROUTES) await shoot(sid, name, hash, [1440, 900]);
  await shoot(sid, "overview-light", "#/overview", [1440, 900], "light");
  await shoot(sid, "targets-light", "#/targets", [1440, 900], "light");
  await shoot(sid, "overview-1180", "#/overview", [1180, 820]);
  await shoot(sid, "skills-900", "#/skills", [900, 900]);
} finally {
  await req("DELETE", "/session/" + sid).catch(() => {});
}