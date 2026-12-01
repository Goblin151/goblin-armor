const path = require("node:path");
const os = require("node:os");
const f = require("./electron/engine/fsafe.cjs");
const { createTargets } = require("./electron/engine/targets.cjs");

const home = os.homedir();
const targets = createTargets({ home, platform: "win32", env: process.env });
const wb = targets.filter((t) => t.id.startsWith("workbuddy"));

for (const t of wb) {
  console.log("=".repeat(60));
  console.log(t.id, "|", t.name);
  for (const p of t.points) {
    const exists = f.exists(p.file);
    const text = f.readText(p.file);
    console.log("  point:", p.label);
    console.log("    file  :", p.file);
    console.log("    exists:", exists, "| readText:", text === null ? "null" : text.length + " 字符");
  }
  console.log("  cloudDir:", t.cloudDir, "| exists:", f.exists(t.cloudDir));
  console.log("  skillsDir:", t.skillsDir);
}
