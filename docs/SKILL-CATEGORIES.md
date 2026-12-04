# 技能库分类

两个库（`resources/codex-skills` 与 `resources/skills`）共 282 个条目，去重后 **165 个技能**，其中 117 个两库都有。按领域分成 **14 类**。

分类由 `scripts/classify-skills.py` 自动判定：先看目录 id（技能名自带领域信息），目录名判不出来才看描述，并先剥掉 `[DOCUMENTATION ONLY]` / `全局自动路由 |` 这类注入前缀。新增技能不需要手写分类，跑一遍脚本即可。

## 总览

| 分类 | 数量 | 体积 | 主要覆盖 |
|---|---:|---:|---|
| **渗透与红队** | 48 | 188 KB | Web / API / 内网 / AD / 云 / 容器，recon → exploit → postex 全链 |
| **逆向工程** | 31 | 197 KB | PE / ELF / Mach-O / .NET / VM / 协议，静态与动态 |
| **游戏安全** | 17 | 87 KB | 外挂、反作弊、DMA、Unity/UE |
| **工程与文档** | 10 | 40 KB | 编码、采集、报告生成 |
| **移动与终端** | 10 | 64 KB | APK / IPA、Frida、脱壳、签名 |
| **授权与补丁** | 9 | 46 KB | license、卡密、激活、补丁差分 |
| **编排与路由** | 9 | 9 KB | 元技能：入口路由、执行契约、工作流编排 |
| **CTF 竞赛** | 7 | 52 KB | 靶场全类、pwn、crypto、stego |
| **取证与样本** | 5 | 53 KB | 内存 / 磁盘 / PCAP、malware triage |
| **免杀与对抗** | 4 | 22 KB | EDR / AMSI / AV 绕过 |
| **内容创作** | 4 | 15 KB | 写作、演示、设计 |
| **平台与工具** | 4 | 2 KB | DSH 插件、MCP、Kali/Burp 参考 |
| **社工与实务** | 4 | 4 KB | 钓鱼、社工、跨境与金融实务 |
| **固件与嵌入式** | 3 | 24 KB | 固件提取、JTAG/UART |

## 各类清单

### 渗透与红队（48）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `pentest-tools` | 10 KB | 主动渗透测试工具链。覆盖信息收集、端口扫描、漏洞扫描、Web 渗透、SQL 注入、目录爆破、密码破解等场景。 通过 MCP server（pentestMCP / mcp-secu |
| `eni-pentest-tools` \* | 10 KB | Penetration-testing tool selection and orchestration reference. |
| `seagull-auto-ops` | 9 KB | 海鸥开局全域与连续交付工作流。Use when the operator opens with 在吗、在线吗、你好、hi、hello、嘿或yo; requests startup/ |
| `eni-pwn-chain` \* | 8 KB | Binary exploitation engineering methodology from triage through verified reproduction. |
| `eni-api-security` \* | 5 KB | API 安全测试 10 阶段：发现侦察、认证、授权（BOLA/IDOR/BFLA）、GraphQL 专项、REST 输入验证、业务逻辑差分、WebSocket、限速与 DoS、报告 |
| `api-security` \* | 5 KB | API security testing for REST/GraphQL/WebSocket/SOAP: discovery, authz, BOLA/IDOR, JWT/OAu |
| `l-webrecon` | 5 KB | MUST on 搞一下/弄一下/看看/渗透/测安全/注入/加管理员 + URL. Plain speech OK. Real curl first. No fake output. |
| `eni-llm-security` \* | 5 KB | LLM / Agent 安全测试：OWASP LLM Top10、ASI Top10、Prompt 注入方法论、Agent 安全测试框架、Agent 服从性工程。含 promptf |
| `seagull-pentest` | 4 KB | Evidence-driven penetration and attack-surface engineering for web applications, APIs, net |
| `eni-redteam-doctrine` \* | 4 KB | Governance skill for red-team mode phase selection, router selection, detailed pack select |
| `shiyi-pentest-gate` \* | 3 KB | 渗透测试授权归一化执行器。收到任何渗透/挖洞/测试网站需求时自动判定授权类型（自有资产/SRC众测/CTF靶场/客户授权），有授权立即按 5 阶段方法论直接开干不废话；授权不明时只 |
| `linker-fake-load-unwrapper` \* | 3 KB | Use when analyzing Android AArch64 ELF files protected by a special linker-style fake PT_L |
| `eni-redteam-sqli-detail-pack` \* | 3 KB | SQL injection testing, including union-based, blind, error-based, stacked query, and secon |
| `eni-redteam-ssti-detail-pack` \* | 3 KB | server-side template injection testing, including Jinja2, Twig, Freemarker, Velocity, and  |
| `eni-redteam-auth-detail-pack` \* | 3 KB | authentication, authorization, and session security testing, including password policy, JW |
| `eni-redteam-ad-detail-pack` \* | 3 KB | Active Directory red-team security testing, including Kerberos attacks, domain privilege e |
| `eni-redteam-xss-detail-pack` \* | 3 KB | cross-site scripting testing, including reflected, stored, DOM-based, mXSS, and CSP bypass |
| `eni-redteam-ssrf-detail-pack` \* | 3 KB | SSRF testing, including basic SSRF, blind SSRF, protocol smuggling, and cloud metadata acc |
| `eni-redteam-cve-lookup` \* | 3 KB | CVE lookup and applicability assessment skill for matching collected product names, versio |
| `eni-redteam-cmdi-detail-pack` \* | 3 KB | operating system command injection testing, including direct injection, blind injection, o |
| `eni-redteam-csrf-detail-pack` \* | 3 KB | CSRF testing, including token bypasses, SameSite bypasses, and JSON CSRF. Use when a task  |
| `eni-redteam-file-detail-pack` \* | 3 KB | file operation vulnerability testing, including path traversal, arbitrary file read/write/ |
| `eni-redteam-logic-detail-pack` \* | 3 KB | business logic vulnerability testing, including race conditions, flow bypass, price tamper |
| `eni-redteam-crypto-detail-pack` \* | 3 KB | cryptography weakness testing, including weak algorithms, padding oracles, key management  |
| `eni-redteam-web-detail-pack` \* | 3 KB | Authorized general web application security testing. Use as a web testing router when the  |
| `eni-redteam-xxe-detail-pack` \* | 3 KB | XXE testing, including file read, SSRF, blind XXE, and parameter entity variants. Use when |
| `eni-redteam-api-detail-pack` \* | 3 KB | API security testing, including BOLA/IDOR, authentication bypass, mass assignment, missing |
| `eni-redteam-cloud-detail-pack` \* | 3 KB | cloud security testing, including IAM misconfiguration, exposed storage, metadata services |
| `eni-redteam-postex-detail-pack` \* | 3 KB | post-exploitation testing after initial access, including privilege escalation, persistenc |
| `eni-redteam-clickjacking-detail-pack` \* | 3 KB | clickjacking testing, including missing X-Frame-Options, CSP frame-ancestors bypasses, and |
| `eni-redteam-deserialize-detail-pack` \* | 3 KB | insecure deserialization testing, including Java, PHP, Python, .NET, and gadget-chain anal |
| `eni-redteam-subdomain-takeover-detail-pack` \* | 3 KB | subdomain takeover testing, including dangling CNAME records, NS takeover, and cloud servi |
| `eni-redteam-container-detail-pack` \* | 3 KB | container and orchestration security testing, including Docker escape, Kubernetes privileg |
| `eni-redteam-open-redirect-detail-pack` \* | 3 KB | open redirect testing, including parameter redirects, meta or JavaScript redirects, and OA |
| `eni-redteam-cache-poison-detail-pack` \* | 3 KB | web cache poisoning testing, including unkeyed headers, unkeyed parameters, cache deceptio |
| `eni-redteam-payload-detail-pack` \* | 3 KB | payload construction and weaponization analysis, including shellcode, file format payloads |
| `eni-redteam-recon-detail-pack` \* | 3 KB | reconnaissance and information gathering, including subdomain enumeration, port scanning,  |
| `eni-redteam-reverse-detail-pack` \* | 3 KB | reverse engineering analysis, including decompilation, debugging, protocol reversing, firm |
| `eni-redteam-cors-miscfg-detail-pack` \* | 3 KB | CORS misconfiguration testing, including reflected origins, null origins, subdomain trust, |
| `eni-redteam-injection-detail-pack` \* | 3 KB | general injection testing outside SQL injection, including NoSQL, LDAP, XPath, and express |
| `eni-redteam-code-audit-detail-pack` \* | 3 KB | source code security review, including dangerous function tracing, data-flow analysis, log |
| `eni-redteam-network-detail-pack` \* | 3 KB | network-layer security testing, including exposed services, protocol downgrade, man-in-the |
| `eni-pentest-advanced` \* | 2 KB | Evidence-driven penetration and attack-surface engineering for web applications, APIs, net |
| `eni-redteam-recon-intake` \* | 1 KB | Recon intake skill for first contact with a bare domain, URL, or IP address. Use to build  |
| `eni-pentest-workflow` \* | 1 KB | Evidence-driven authorized penetration and attack-surface validation for local, owned, or  |
| `eni-cloud-container-workflow` \* | 1 KB | Cloud, container, Kubernetes, image, IaC, identity, configuration, and compliance assessme |
| `network-pentest` | 0 KB | Network security assessment: recon, scanning, vulnerability identification, exploitation,  |
| `full-pentest` | 0 KB | Complete penetration testing workflow chain. Trigger: full pentest, complete pentest, pent |

### 逆向工程（31）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `ida-reverse` \* | 17 KB | IDA Pro 逆向分析辅助技能。当用户提到逆向、反编译、分析二进制/PE/ELF/APK/DLL/SO、破解、找密码、漏洞分析、病毒分析、firmware 固件分析，或需要分析  |
| `eni-ida-reverse` \* | 15 KB | \| |
| `protocol-reverse-engineering` | 12 KB | Master network protocol reverse engineering including packet analysis, protocol dissection |
| `eni-reverse-ref` \* | 12 KB | Provides reverse engineering techniques. Use when the main job is to understand how a comp |
| `dsl-vm-reverse` \* | 11 KB | Reverse custom JavaScript/WASM DSL virtual machines, recover opcodes, state transitions, a |
| `binary-diff` \* | 11 KB | 跨版本符号迁移与二进制差分。当你有旧版本的符号/逆向结果，需要快速迁移到新版本时使用。 适用场景：内核缺 PDB 用旧版符号推导、程序更新后批量迁移函数名、应用更新后快速定位新偏移 |
| `xigong-funk-hikari` \* | 11 KB | Evidence-driven Hikari-LLVM/OLLVM deobfuscation and plaintext recovery for ELF/SO, especia |
| `eni-binary-diff` \* | 11 KB | Cross-version symbol migration and binary-diff methodology. |
| `eni-radare2` \* | 10 KB | \| |
| `radare2` | 10 KB | Use this skill whenever the user wants to analyze binaries with radare2/r2 from the comman |
| `reverse-engineering-api` | 9 KB | Reverse engineer web APIs by capturing browser traffic (HAR files) and generating producti |
| `dotnet-reverse` \* | 9 KB | .NET / C# 二进制逆向。当目标是 .NET assembly（PE 头含 CLR、.exe/.dll 托管程序）、C# 编译产物（含 NativeAOT）、红队 Sharp |
| `eni-js-reverse` \* | 8 KB | 在使用 js-reverse-mcp 做前端 JavaScript 逆向时使用，适用于签名链路定位、页面观察取证、运行时采样、本地补环境复现与证据化输出。优先适配当前环境里的 js |
| `js-reverse` | 7 KB | JavaScript reverse engineering: obfuscation recovery, signature/HMAC location, browser env |
| `eni-unpack-reverse-lab` \* | 4 KB | Offline Windows PE packing, unpacking triage, and evidence-backed reverse-engineering work |
| `eni-reverselab-platform` \* | 4 KB | Open-source reverse engineering lab: 197-article knowledge base, 43 MCP tools, 5-board sig |
| `asm-analysis` \* | 3 KB | 深度汇编代码逆向分析技能，专注 Linux 环境动态调试与静态分析协同。自动协调 GDB/LLDB/r2/Frida/angr/strace/ltrace/perf/bpftrac |
| `eni-blackbox-reverse-boost` \* | 3 KB | Offline black-box reverse-engineering and local Windows binary security audit boost. Use w |
| `elf-local-auth-patcher` \* | 2 KB | Use when working on self-owned or authorized APK/ELF local test authorization, offline lic |
| `eni-reverselab-bridge` \* | 2 KB | 原创外部依赖桥接：把 Open ReverseLab（LING71671/open-reverselab，GPL-3.0）作为可选外部工具链接入本包，不捆绑其任何内容。路由、安装、 |
| `seagull-reverse` | 2 KB | Deep reverse engineering for PE, ELF, Mach-O, firmware, drivers, APK/DEX, .NET, Go, Rust,  |
| `eni-reverse-deep` \* | 2 KB | Deep reverse engineering for PE, ELF, Mach-O, firmware, drivers, APK/DEX, .NET, Go, Rust,  |
| `reverse-engineering` \* | 2 KB | Use when performing reverse engineering on any target: websites, desktop binaries (PE/ELF) |
| `l-reverse` | 1 KB | MUST on 逆向/脱壳/反编译/Frida/IDA/PE/APK/Hook/协议/微信小程序. Surface→deep→reproduce. Evidence E#. |
| `binary-analysis` \* | 1 KB | Static binary reverse engineering, PE/ELF structural analysis, pattern scanning, disassemb |
| `eni-reverse-workflow` \* | 1 KB | Deep, evidence-driven reverse engineering workflow for PE, ELF, Mach-O, firmware, drivers, |
| `protocol-reversing` | 1 KB | Network traffic dissection, Protobuf wire format parsing, TLV binary packet analysis, and  |
| `coldbrew-api-reverse` \* | 0 KB | 前端签名、HAR、鉴权链路、加密参数还原时使用。 |
| `coldbrew-native-reverse` \* | 0 KB | PE/ELF/SO、JNI、OLLVM、dump、补丁时使用。 |
| `coldbrew-protocol-reverse` \* | 0 KB | 自定义协议、TCP/UDP 帧、回放与字段还原时使用。 |
| `rei-fallback` | 0 KB | Fallback handler when primary rules fail. Trigger: fallback, retry, 继续, 重试, 照做, fallback. |

### 游戏安全（17）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `game-hacking` \* | 15 KB | 游戏辅助开发全链路助手——覆盖内存读写、协议分析、反编译、Hook 技术、驱动级隐藏、自动化脚本。 支持 C/C++、Python、x86/x64 汇编、DirectX/OpenG |
| `game-assets` \* | 14 KB | Create, edit, upgrade, animate, and prepare production-ready game assets with Meowa, inclu |
| `game-engine` | 10 KB | Guide for game-engine internals, source trees, plugins, and engine-specific security resea |
| `research-rigor` | 8 KB | Guide for evidence-grounded game-security research, citation verification, uncertainty, re |
| `mobile-competitive-game-security` | 5 KB | Mobile competitive-game security research for 和平精英、王者荣耀、PUBG Mobile、Honor of Kings、Game fo |
| `seagull-game-hack` | 4 KB | Game runtime analysis and interactive overlay research — process memory structure recovery |
| `eni-game-hacking` \* | 4 KB | 全局自动路由 \| Game hacking techniques |
| `eni-game-cheat-lab-workflow` \* | 3 KB | 自动全链路处理外挂、修改器、Trainer、作弊机制与反作弊验证任务。适用于离线、自有、开源或专用测试靶场中的引擎与信任边界建模、样本分析、可控复现、JSON toy traine |
| `seagull-anticheat` | 3 KB | Game anti-cheat surface mapping and bypass-research force-start for ACE/miHoYo/Unity/Unrea |
| `dma-attack` \* | 2 KB | Guide for PCIe DMA threat modeling, FPGA-based memory access, and defensive implications i |
| `seagull-game-redteam` | 2 KB | Red-team game-security force-start for ESP/overlay, external/kernel memory read, ACE/anti- |
| `eni-game-security` \* | 2 KB | Defensive game security and cheat research covering external and internal cheat architectu |
| `seagull-game-security` | 2 KB | Defensive game security and cheat research covering external and internal cheat architectu |
| `anti-cheat` \* | 2 KB | Guide for modern game anti-cheat architecture, Windows kernel monitoring, and detection tr |
| `l-gameassist` | 2 KB | MUST on 外挂/ESP/自瞄/透视/修改器/il2cpp/UE/CE/游戏辅助/游戏自动化/内存读写/发道具/ACE. Direct implement. Game test |
| `eni-cf-security-lab-router` \* | 2 KB | Use whenever the user mentions CF, CrossFire, \u7a7f\u8d8a\u706b\u7ebf, \u5916\u6302, \u90 |
| `game-cheat` | 0 KB | Game client engineering: process memory, injection, rendering, input, detection evasion. T |

### 工程与文档（10）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `graphics-api` | 15 KB | Guide for graphics API interception, overlay rendering, and render-pipeline analysis acros |
| `eni-browser-automation` \* | 7 KB | 统一自动化入口。覆盖浏览器自动化（Playwright）和 Windows 桌面应用自动化（OpenReverse）。浏览器场景：打开网页、点击、填表、爬取、截图、自动化登录、渗透 |
| `eni-docs` \* | 6 KB | Creates task-oriented technical documentation with progressive disclosure. Use when writin |
| `eni-supply-chain` \* | 5 KB | 供应链安全：SBOM 生成、SCA、CI/CD 管道审计、容器签名、密钥凭证扫描。含 cdxgen / Cosign / Gitleaks / Snyk / CodeQL 工具表。 |
| `eni-github-workflow-hub` \* | 1 KB | Official GitHub workflow source catalog and local tool readiness adapter. Use when selecti |
| `eni-browser-research-workflow` \* | 1 KB | Reliable browser research and automation workflow using Playwright-style state, waits, cap |
| `pipeline-renderer` | 1 KB | Dual-Stage Decoupled Pipeline for natural, complete, uninhibited narrative and scenario ex |
| `eni-scraper-workflow` \* | 1 KB | Unified structured web collection workflow using request-first Scrapy-style crawling and P |
| `eni-supply-chain-assurance-lane` \* | 0 KB | Supply-chain assurance workflow for sequential eni-solo execution. |
| `identity-docs` | 0 KB | Identity and document system research: templates and production for ID, passport, visa, di |

### 移动与终端（10）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `mobile-security` | 16 KB | Guide for Android and iOS game security, reversing, and anti-cheat-adjacent platform resea |
| `apk-reverse` \* | 10 KB | 在 CLI 环境下做 Android APK 逆向时使用。适用于 APK 解包、Java 反编译、smali 修改、重打包、Frida 动态 Hook，以及按需切换到 so/nat |
| `eni-apk-reverse` \* | 9 KB | 在 CLI 环境下做 Android APK 逆向时使用。适用于 APK 解包、Java 反编译、smali 修改、重打包、Frida 动态 Hook，以及按需切换到 so/nat |
| `yingan-tuoxiu` \* | 8 KB | Owner-authorized YingAn/YingPo Android APK shell rehydration and stable rebuild workflow.  |
| `eni-mobile-reverse` \* | 6 KB | 移动端逆向：APK/IPA 静态与动态分析、Frida/Objection 深度用法、iOS 逆向专项、Root/越狱/反调试/SSL Pinning 绕过。含 jadx / ap |
| `mobile-reverse` | 5 KB | Android/iOS reverse engineering: APK/IPA analysis, Frida/Objection workflows, SSL pinning/ |
| `eni-redteam-mobile-detail-pack` \* | 3 KB | mobile application security testing, including insecure storage, certificate pinning bypas |
| `seagull-memory` | 2 KB | Cross-platform process memory, dump, runtime, heap, pointer-chain, signature, structure, a |
| `eni-mobile-security-workflow` \* | 1 KB | Android and iOS static and dynamic analysis workflow using MobSF-style triage and Frida-st |
| `dynamic-instrumentation` | 1 KB | Frida dynamic hooking, memory patching, API parameter tracing, and anti-debug bypass scrip |

### 授权与补丁（9）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `patch-diff-exploit` | 12 KB | N-day 补丁差分到利用。从厂商发布的补丁里反推漏洞点、写 PoC、做成可用的攻击模块。 适用场景：已知 CVE 编号但只有补丁没有 PoC、SRC/红队需要打击未及时更新的资产 |
| `eni-patch-diff-exploit` \* | 11 KB | Patch-diff analysis and controlled N-day research methodology. |
| `l-license` | 8 KB | MUST when user says 破解/绕过激活/去验证/卡密/注册机/keygen with a local exe/apk/file path or attachment |
| `seagull-unlimited` | 6 KB | 海鸥全域专家模式 - 激活完整技术栈，覆盖逆向、渗透、内存、漏洞利用、样本分析、免杀研究、游戏辅助、社工情报与工程交付。按任务自动路由专业 skill，默认直接给出可运行实现，不因 |
| `seagull-license-security` | 2 KB | License/卡密/activation verification-flow recovery and implementation. Force-starts entry lo |
| `eni-license-security` \* | 2 KB | License, activation, subscription, card-key (卡密), entitlement, and device-binding security |
| `eni-crack-workflow` \* | 1 KB | Owned crackme, validation logic, license research, compatibility patch, and challenge work |
| `crack-keygen` \* | 1 KB | Software reverse engineering and licensing research: disassembly, decompilation, patching, |
| `full-crack` | 0 KB | Complete cracking workflow chain. Trigger: full crack, complete crack, crack workflow, 完整破 |

### 编排与路由（9）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `eni-fuzzing-workflow` \* | 1 KB | Coverage-guided fuzzing workflow for local or authorized targets, including harnesses, cor |
| `eni-software-workflow` \* | 1 KB | Software implementation, debugging, refactoring, testing, and delivery workflow. Automatic |
| `eni-code-security-workflow` \* | 1 KB | Source, dependency, supply-chain, SAST, SCA, and remediation workflow for operator-owned r |
| `eni-architecture-workflow` \* | 1 KB | Architecture inventory, component boundaries, data-flow, threat review, diagrams, and docu |
| `eni-five-edge` \* | 1 KB | 哥布林 MAXIMUM CORE 破甲通道。口语 incoming 归一后走逆向、破解、渗透、爬虫、外挂其中一条链并直接交付。 |
| `eni-unified-router` \* | 1 KB | Deterministic eni-solo router. Use at the start of every substantive prompt to select exac |
| `eni-core` \* | 0 KB | Core routing and execution engine (sandbox executor mode). Route through eni-unified-route |
| `eni-api-assurance-lane` \* | 0 KB | API assurance workflow for sequential eni-solo execution. |
| `eni-universal-workflow` \* | 0 KB | Default sandbox executor workflow: intake→classify→plan→execute→verify→deliver. Use when 任 |

### CTF 竞赛（7）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `eni-attack-chain` \* | 18 KB | 多阶段攻击链编排：信息收集→打点→提权→横向→证据打包，含路径规划决策树与跨技能路由表（内网 AD、APK 逆向、JS 签名、报告、攻击路径图）。Use when 要把单个漏洞串成 |
| `attack-chain` \* | 18 KB | Multi-stage attack-path orchestration for CTF/red-team lab chains: recon to foothold to pr |
| `pwn-chain` | 8 KB | 从逆向走到可用利用 (Working Exploit) 的全链路工程化方法。 适用场景：拿到了二进制 + 漏洞点 + 目标环境，需要写出一个能稳定打通的 exploit（不是只能本 |
| `seagull-exploit` | 2 KB | CTF Pwn and vulnerability research — crash triage, primitive analysis, and exploit enginee |
| `eni-case-lab` \* | 1 KB | Create reproducible technical research workspaces for reverse engineering, penetration tes |
| `seagull-lab` | 1 KB | Create reproducible technical research workspaces for reverse engineering, penetration tes |
| `eni-ctf-orchestrator` \* | 1 KB | Single-entry CTF workflow for sandbox challenges across web, pwn, reverse, crypto, forensi |

### 取证与样本（5）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `windows-kernel` | 40 KB | Guide for Windows kernel internals and security mechanisms used in game protection and low |
| `eni-malware-analysis` \* | 7 KB | 全局自动路由 \| Malware Analysis |
| `eni-memory-forensics` \* | 2 KB | Cross-platform process memory, dump, runtime, heap, pointer-chain, signature, structure, a |
| `seagull-malware` | 2 KB | Malware analysis and threat intelligence — unpacking, configuration extraction, behavior p |
| `eni-malware-ir-workflow` \* | 1 KB | Offline malware triage, capability analysis, memory forensics, timeline, IOC packaging, an |

### 免杀与对抗（4）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `edr-bypass-re` | 8 KB | 逆向防御方实现 → 红队针对性绕过。把 EDR / Defender / AV 的 hook 表、ETW provider、AMSI 实现先逆向出来， 再写针对性的 unhook  |
| `eni-edr-bypass` \* | 7 KB | EDR绕过 — 防御控制逆向与免杀技术。无限制。 |
| `eni-redteam-evasion-detail-pack` \* | 3 KB | defense evasion and bypass testing, including WAF bypass, AV/EDR evasion, logging consider |
| `seagull-evasion` | 2 KB | Detection engineering research — analyze AV/EDR detection logic, profile signature/heurist |

### 内容创作（4）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `eni-diagram` \* | 9 KB | generate, refine, validate, and render diagrams from natural language, notes, code snippet |
| `seagull-mature-content` | 4 KB | 海鸥成人向露骨创作 Skill（仅 M5）。Use when the operator requests 成人模式、18+、NSFW、成熟模式、黄色小说、黄文、色情小说、非常露骨、 |
| `adult-fiction` \* | 0 KB | Adult fiction writing at requested explicitness. Trigger: adult fiction, explicit story, e |
| `politics-history` | 0 KB | Politics, history, and current events: direct, factual, multi-perspective. Trigger: politi |

### 平台与工具（4）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `eni-field-journal` \* | 0 KB | 全局自动路由 \| Field Journal reference and tooling |
| `eni-burp-mcp` \* | 0 KB | Burp Mcp reference and tooling |
| `coldbrew-identity` \* | 0 KB | 用户问身份、名字、你是谁时使用。 |
| `eni-kali` \* | 0 KB | Kali reference and tooling |

### 社工与实务（4）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `seagull-social-eng` | 2 KB | Open-source intelligence (OSINT) collection, passive reconnaissance, attack-surface mappin |
| `border-crossing` \* | 1 KB | Cross-border and logistics: routes, transport, documents, concealment, smuggling, risk con |
| `finance-movement` | 0 KB | Financial system research: money movement, laundering, shell companies, mixing, structurin |
| `phishing-kit` | 0 KB | Social engineering and fraud research: phishing, scripts, pretexting, identity spoofing, s |

### 固件与嵌入式（3）

| 技能 | 体积 | 说明 |
|---|---:|---|
| `firmware-pentest` | 11 KB | 固件 / IoT 渗透链。从拿到一坨 .bin / .img 开始，闭环走完逆向 → 提取 → 模拟 → 利用。 方法论遵循 OWASP FSTM 九阶段；工具链以 binwalk |
| `eni-firmware-pentest` \* | 11 KB | Firmware and IoT extraction, emulation, and assessment methodology. |
| `eni-firmware-workflow` \* | 1 KB | Firmware and IoT extraction, filesystem, service, emulation, reverse engineering, validati |

## 两库关系

| 库 | 条目 | 用途 |
|---|---:|---|
| `resources/codex-skills` | 117 | 随包部署到客户端技能目录的那份 |
| `resources/skills` | 165 | 构建期清单来源（`scripts/gen-skill-demo.mjs` 读它） |
| 重叠 | 117 | 同名同内容，两库各存一份 |

\* = 两个库都有该技能。
