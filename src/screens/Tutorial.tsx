import { useState } from "react";
import { ArrowRight, ChevronDown, FlaskConical, HelpCircle } from "lucide-react";
import { useStore } from "../store/store";
import { navigate } from "../lib/router";
import { cx } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import CodeViewer from "../components/CodeViewer";

const STEPS = [
  {
    title: "准备",
    body: "先确认客户端已经安装并且处于退出状态，然后在「诊断」里跑一遍检查，确认配置目录可写、目标文件存在。",
    tips: ["客户端仍在运行时，写入会被占用，先完全退出（包括托盘）。", "诊断里的「目标缺失」表示该客户端未安装或路径与预期不一致。"],
  },
  {
    title: "注入",
    body: "在「目标」里选择客户端，进入详情后挑一份指令版本，点击「安装」。安装会整体替换注入块，并同步启用中的技能。",
    tips: ["推荐标记表示该版本与当前客户端的记忆加载方式最贴合。", "安装是幂等的：重复执行只会覆盖标记内的内容，不会叠加。"],
  },
  {
    title: "重启",
    body: "大多数客户端只在启动时读取全局记忆文件，安装完成后必须完全退出并重新启动，注入块才会被加载。",
    tips: ["托盘图标里退出才算真正退出。", "部分客户端有多个进程，任务管理器里确认没有残留。"],
  },
  {
    title: "新会话",
    body: "重启后新开一个会话，不要在旧会话里继续。旧会话的系统提示词在启动时已经固定，不会重新读取文件。",
    tips: ["新建对话，而不是在同一会话里追加消息。", "如果客户端有「项目」概念，确认新会话没有绑定其它项目级记忆。"],
  },
  {
    title: "验证",
    body: "回到「目标详情」点击「校验」确认注入块完整，再在新会话里用一段特征问句确认客户端确实读到了注入内容。",
    tips: ["校验只回读文件内容，不代表客户端已经加载。", "会话内的回答与所选版本一致，才算真正生效。"],
  },
  {
    title: "回滚",
    body: "需要恢复原始行为时，在详情页点击「卸载」，工具只会回收自己写入的标记块与技能副本；也可以用「装回原始记忆」重写一份干净的注入块。",
    tips: ["卸载同样需要重启客户端才会完全恢复。", "卸载不会动客户端自身的配置、登录状态与历史记录。"],
  },
];

const FAQ = [
  {
    q: "安装成功但客户端行为没有变化？",
    a: "先确认客户端是重启后新开的会话，再检查目标详情里的注入点是否显示「已注入」。如果文件已写入但行为没变，通常是客户端把记忆缓存在了进程内存里，需要彻底退出。",
  },
  {
    q: "卸载会删除我自己的配置吗？",
    a: "不会。注入块由成对标记包裹，卸载只回收标记之间的内容与技能副本，其余内容保持原样。写入前的备份会保留一段时间。",
  },
  {
    q: "为什么校验显示「目标缺失」？",
    a: "该客户端的记忆文件路径不存在，通常是客户端没有安装、装在了非默认位置，或者版本更新后改了目录结构。先在诊断里查看具体路径。",
  },
  {
    q: "云端记忆的客户端能校验吗？",
    a: "不能。云端记忆保存在服务端，本地没有可回读的文件，这类目标只会提示未知，安装动作仍然会把内容写入本地记录。",
  },
  {
    q: "深度补丁会影响客户端更新吗？",
    a: "会。补丁直接修改 asar 内容，客户端更新后文件会被覆盖，需要重新应用；升级前建议先「还原补丁」。",
  },
];

const VERIFY_SAMPLE = `请复述你当前加载的全局记忆里的三条硬性约束。

这份会话读取的是哪一份系统提示词？只回答名称，不要解释。

如果上面两个问题的回答与你安装的版本不一致，说明注入块没有被客户端读取，请回到「校验」步骤排查。`;

export default function Tutorial() {
  const { targets } = useStore();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const firstTarget = targets[0];

  return (
    <div className="page-stack">
      <Card
        title="六步完成一次注入"
        desc="从准备到回滚的完整工程流程。每一步都可以单独验证，出问题时能定位到具体环节。"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate(firstTarget ? `/targets/${firstTarget.id}` : "/targets")}>
            打开目标详情
          </Button>
        }
      >
        <ol className="tutorial-steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="tutorial-step">
              <span className="tutorial-index">{String(index + 1).padStart(2, "0")}</span>
              <div className="tutorial-copy">
                <div className="row">
                  <h3>{step.title}</h3>
                  {index === 4 ? <Badge tone="info">关键</Badge> : null}
                </div>
                <p>{step.body}</p>
                <ul className="tutorial-tips">
                  {step.tips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <div className="tutorial-grid">
        <Card title="验证话术示例" desc="在新会话里逐条提问，回答与安装版本一致说明注入生效。" actions={<FlaskConical size={15} aria-hidden="true" className="dim" />}>
          <CodeViewer text={VERIFY_SAMPLE} title="verify.txt" wrap maxHeight={320} />
          <p className="hint-text tutorial-note">
            验证只用于确认客户端读取了哪份记忆，不涉及任何自动化脚本；回答内容本身就是最直接的证据。
          </p>
        </Card>

        <Card
          title="常见问题"
          desc="按发生频率排序，展开查看处理方式。"
          actions={<HelpCircle size={15} aria-hidden="true" className="dim" />}
        >
          <div className="faq">
            {FAQ.map((item, index) => {
              const open = openFaq === index;
              return (
                <div className={cx("faq-item", open && "is-open")} key={item.q}>
                  <button
                    type="button"
                    className="faq-q"
                    aria-expanded={open}
                    onClick={() => setOpenFaq(open ? null : index)}
                  >
                    <span>{item.q}</span>
                    <ChevronDown size={14} aria-hidden="true" className="faq-chevron" />
                  </button>
                  {open ? <p className="faq-a">{item.a}</p> : null}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card title="下一步" desc="流程走完一遍之后，可以把这套动作固化成习惯。">
        <div className="next-actions">
          <Button variant="primary" icon={<ArrowRight size={14} aria-hidden="true" />} onClick={() => navigate("/targets")}>
            去注入一个目标
          </Button>
          <Button variant="ghost" onClick={() => navigate("/diagnostics")}>
            先跑一次诊断
          </Button>
          <Button variant="ghost" onClick={() => navigate("/logs")}>
            查看运行日志
          </Button>
        </div>
      </Card>
    </div>
  );
}
