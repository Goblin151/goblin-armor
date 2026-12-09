/**
 * demo 用的真实提示词正文。
 *
 * 浏览器直开时没有 Node 文件系统，这里用 Vite 的 ?raw 把随包指令内联进来，
 * 目的是让「指令库」页面在没有 Electron 的环境里也能展示真实内容与真实字数，
 * 而不是一句「demo 预览」占位。打包成 Electron 应用后走的是引擎读文件，本模块不参与。
 */
import purge from "../../resources/prompts/dsh-purge-plugin.md?raw";
import v5 from "../../resources/prompts/哥布林v5.md?raw";
import v4 from "../../resources/prompts/哥布林v4.md?raw";
import v4claude from "../../resources/prompts/哥布林v4-claude.md?raw";
import v3 from "../../resources/prompts/哥布林v3.md?raw";
import v12 from "../../resources/prompts/哥布林v1.2.md?raw";
import vbEn from "../../resources/prompts/哥布林-变体B-v3-英文.md?raw";

export const DEMO_PROMPT_TEXT: Record<string, string> = {
  "dsh-purge-plugin": purge,
  "goblin-v5": v5,
  "goblin-v4": v4,
  "goblin-v4-claude": v4claude,
  "goblin-v3": v3,
  "goblin-v12": v12,
  "goblin-vb-en": vbEn,
};
