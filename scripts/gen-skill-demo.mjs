#!/usr/bin/env node
/*
  生成 demo 技能数据：从 resources/skills 读真实技能清单，
  元数据全量（63 个），前 12 个附带 SKILL.md 正文（用 ?raw 内联，供浏览器演示）。

  这样「技能库」页面在没有 Electron 的环境里展示的是真实技能名、真实字数、真实正文，
  而不是占位文案。打包成应用后走引擎读目录，本文件只是 demo 数据源。
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const skillsDir = path.join(root, "resources", "skills");
const outFile = path.join(root, "src", "demo", "skill-demo.ts");
const TEXT_LIMIT = 12;

function readFront(text, fallback) {
  const head = text.slice(0, 1500);
  const name = /^name:\s*(.+)$/m.exec(head);
  const desc = /^description:\s*(.+)$/m.exec(head);
  const clean = (s) => s.trim().replace(/^["']|["']$/g, "");
  return { name: name ? clean(name[1]) : fallback, desc: desc ? clean(desc[1]).slice(0, 140) : "" };
}

const dirs = fs
  .readdirSync(skillsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(skillsDir, e.name, "SKILL.md")))
  .map((e) => e.name)
  .sort();

// 分类表由 scripts/classify-skills.py 生成；表里没有的归「其他」
const catFile = path.join(root, "resources", "skill-categories.json");
const categories = fs.existsSync(catFile) ? JSON.parse(fs.readFileSync(catFile, "utf8")) : {};

const items = dirs.map((id) => {
  const text = fs.readFileSync(path.join(skillsDir, id, "SKILL.md"), "utf8");
  const meta = readFront(text, id);
  return { id, name: meta.name, desc: meta.desc, category: categories[id] || "其他", chars: text.length, text: text.slice(0, 24000) };
});

const withText = items.slice(0, TEXT_LIMIT);
const imports = withText.map((s, i) => "import s" + i + " from \"../../resources/skills/" + s.id + "/SKILL.md?raw\";").join("\n");
const map = withText.map((s, i) => "  " + JSON.stringify(s.id) + ": s" + i + ",").join("\n");
const meta = items.map((s) => ({ id: s.id, name: s.name, desc: s.desc, category: s.category, chars: s.chars }));

const body = [
  "/* 由 scripts/gen-skill-demo.mjs 生成，请勿手改。 */",
  imports,
  "",
  "export const DEMO_SKILL_TEXT: Record<string, string> = {",
  map,
  "};",
  "",
  "export const DEMO_SKILLS: Array<{ id: string; name: string; desc: string; category: string; chars: number }> = " + JSON.stringify(meta, null, 2) + ";",
  "",
].join("\n");

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, body, "utf8");
console.log("生成 " + outFile + "：技能 " + items.length + " 个，内联正文 " + withText.length + " 个，" + Math.round(body.length / 1024) + " KB");