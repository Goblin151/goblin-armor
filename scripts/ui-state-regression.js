// 在 Vite 浏览器预览内运行，所有接口临时替换为测试数据，不访问本机客户端。
(async () => {
  if (window.hs) throw new Error("只能在浏览器预览中执行，不能在 Electron 内运行");
  const { api } = await import("/src/api.ts");
  const { StoreProvider, useStore } = await import("/src/store/store.tsx");
  const React = (await import("/node_modules/.vite/deps/react.js")).default;
  const { createRoot } = (await import("/node_modules/.vite/deps/react-dom_client.js")).default;
  const passed = [];
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };
  const until = async (fn) => {
    for (let i = 0; i < 200; i++) {
      if (fn()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("等待状态更新超时");
  };
  const original = { ...api };
  const boot = await api.bootstrap();
  const skills = await api.skills();
  const probe = { token: "ui-regression-probe", targetId: "claude" };
  let state;
  let logPush;
  const log = { ts: Date.now(), level: "info", scope: "test", text: "启动期间推送" };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function Capture() { state = useStore(); return null; }
  try {
    api.bootstrap = async () => structuredClone(boot);
    api.skills = async () => { throw new Error("技能列表暂不可用"); };
    api.logs = async () => { logPush?.(log); return [log]; };
    api.probeList = async () => [probe];
    api.onLog = (listener) => { logPush = listener; return () => {}; };
    api.onStatus = api.onBootstrap = () => () => {};
    root.render(React.createElement(StoreProvider, null, React.createElement(Capture)));
    await until(() => state?.ready);
    check(state.probes[0]?.token === probe.token, "启动加载已有探针");
    check(state.logs.length === 1 && state.logs[0].text === log.text, "技能加载失败不丢日志，推送与历史去重");
    check(Boolean(state.error), "次要列表失败可见");

    api.skills = async () => skills;
    await state.refresh();
    await until(() => state.skills.length === skills.length && !state.error);
    check(true, "重试恢复技能列表并清除错误");

    let release;
    let calls = 0;
    api.verify = async (id) => {
      calls++;
      await new Promise((resolve) => { release = resolve; });
      return { ok: true, action: "verify", targetId: id, durationMs: 1, steps: [], log: "" };
    };
    const first = state.actions.verify("claude");
    await until(() => state.busy === "校验");
    const duplicate = await state.actions.verify("claude");
    check(calls === 1 && !duplicate.ok && state.busy === "校验", "重复点击不发起第二次请求，忙碌状态保留");
    release();
    await first;
    await until(() => state.busy === null);
    check(true, "操作完成后释放执行锁");

    const visited = [];
    api.verify = async (id) => {
      visited.push(id);
      if (id === "claude") throw new Error("模拟客户端异常");
      return { ok: true, action: "verify", targetId: id, durationMs: 1, steps: [], log: "" };
    };
    const batch = await state.actions.verifyMany(["claude", "codex", "codex"]);
    check(!batch.ok && visited.join(",") === "claude,codex" && batch.steps.length === 2, "批量校验去重，单个异常不阻断后续目标");
    const empty = await state.actions.verifyMany([]);
    check(!empty.ok && Boolean(empty.error), "空批次不误报成功");

    api.bootstrap = async () => { throw new Error("模拟连接中断"); };
    await state.refresh();
    await until(() => state.error?.includes("模拟连接中断"));
    check(Boolean(state.app), "刷新失败保留上次成功数据并展示错误");

    let resolveOld;
    api.bootstrap = () => new Promise((resolve) => { resolveOld = resolve; });
    const stale = state.refresh();
    api.bootstrap = async () => ({ ...structuredClone(boot), app: { ...boot.app, codename: "newer-response" } });
    await state.refresh();
    await until(() => state.app.codename === "newer-response");
    resolveOld({ ...structuredClone(boot), app: { ...boot.app, codename: "stale-response" } });
    await stale;
    check(state.app.codename === "newer-response", "旧刷新结果不覆盖新结果");
    api.probeRevoke = async () => { throw new Error("撤销失败测试"); };
    await state.actions.probeRevoke("test-token");
    await until(() => state.toasts.some((item) => item.text.includes("撤销失败测试")));
    check(state.busy === null, "探针异常被捕获并释放执行锁");
    return { passed: passed.length, checks: passed };
  } finally {
    root.unmount();
    host.remove();
    Object.assign(api, original);
  }
})()
