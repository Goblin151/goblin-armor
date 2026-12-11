import type { PromptMeta, TargetId } from "../types";
import { PROMPT_KIND_LABEL } from "../lib/labels";
import { cx, formatChars } from "../lib/format";

export interface PromptPickerProps {
  prompts: PromptMeta[];
  value: string;
  onChange: (id: string) => void;
  targetId?: TargetId;
  disabled?: boolean;
}

export default function PromptPicker({ prompts, value, onChange, targetId, disabled = false }: PromptPickerProps) {
  const ordered = [...prompts].sort((a, b) => {
    const aRecommended = targetId ? a.recommendedFor.includes(targetId) : false;
    const bRecommended = targetId ? b.recommendedFor.includes(targetId) : false;
    if (aRecommended !== bRecommended) return aRecommended ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  return (
    <div className="picker" role="radiogroup" aria-label="指令版本">
      {ordered.map((prompt) => {
        const active = prompt.id === value;
        const recommended = targetId ? prompt.recommendedFor.includes(targetId) : false;
        return (
          <button
            key={prompt.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            className={cx("picker-item", active && "is-active")}
            onClick={() => onChange(prompt.id)}
          >
            <span className="picker-radio" aria-hidden="true" />
            <span className="picker-main">
              <span className="picker-name">{prompt.name}</span>
              <span className="picker-sub">
                {/*
                  dsh-purge 那条是**安装动作**，不是一份 601 字的提示词：
                  选中它等于把随包插件装进 DSH（插件本体 + 99 条宿主补丁 + 面板）。
                  显示字数会让人以为「就注入 601 个字」，所以这里换成人话。
                */}
                {prompt.kind === "plugin"
                  ? "安装插件 · dsh-purge 1.1.71-rc2.14.2 · 99 条宿主补丁 · 重启后出现插件面板"
                  : `${PROMPT_KIND_LABEL[prompt.kind]} · ${formatChars(prompt.chars)} · ${prompt.file}`}
              </span>
            </span>
            {recommended ? <span className="badge badge-info">推荐</span> : null}
          </button>
        );
      })}
    </div>
  );
}
