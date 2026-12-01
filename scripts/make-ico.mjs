#!/usr/bin/env node
/*
  生成 Windows 图标（build/icon.ico）。

  ICO 允许直接内嵌 PNG（Vista+），所以不需要额外的图像库：
  读 256×256 的 PNG，写一个单条目的 ICO 头即可。Electron 打包与
  BrowserWindow 的 icon 都能直接用。
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = path.join(root, "assets", "icon.png");
const out = path.join(root, "build", "icon.ico");

const png = fs.readFileSync(src);
if (png.readUInt32BE(0) !== 0x89504e47) throw new Error("不是 PNG：" + src);
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // count

const entry = Buffer.alloc(16);
entry.writeUInt8(width >= 256 ? 0 : width, 0);
entry.writeUInt8(height >= 256 ? 0 : height, 1);
entry.writeUInt8(0, 2); // palette
entry.writeUInt8(0, 3); // reserved
entry.writeUInt16LE(1, 4); // planes
entry.writeUInt16LE(32, 6); // bpp
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(22, 12); // offset

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([header, entry, png]));
console.log("icon.ico 生成：" + out + " (" + width + "×" + height + ", " + png.length + " 字节)");
