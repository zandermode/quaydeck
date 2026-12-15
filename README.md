<div align="center">

# Quaydeck

**把本机 AI 账户、订阅 CLI 和本地模型，放进一个可审计的 Windows 工作台。**

统一发现与接入 · 多 Agent 任务编排 · 自动路由 · Token / 额度 / 预算 · 文件审查

[![下载 Windows 安装包](https://img.shields.io/badge/下载-Windows%20安装包-b8e62e?style=for-the-badge&logo=windows&logoColor=black)](https://github.com/zandermode/quaydeck/releases/latest)
[![Release](https://img.shields.io/github/v/release/zandermode/quaydeck?style=flat-square)](https://github.com/zandermode/quaydeck/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
[![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D4?style=flat-square&logo=windows)](https://github.com/zandermode/quaydeck)
[![测试](https://img.shields.io/badge/tests-22%20passed-brightgreen?style=flat-square)](DEVELOPMENT.md)

[下载最新版](https://github.com/zandermode/quaydeck/releases/latest) · [五分钟上手](#五分钟起步) · [支持工具](#支持工具) · [安全边界](#安全与隐私) · [English](README.en.md)

</div>

![Quaydeck 控制台](docs/screenshots/dashboard.png)

> 截图使用独立演示数据库和虚构数据；实际账户、额度与用量来自你的本机环境。

## 为什么使用 Quaydeck

你的 AI 能力可能分散在 Codex、Qoder、CodeBuddy、Ollama 和多个网页订阅中。Quaydeck 把它们集中到一个桌面应用：

- **统一资产视图**：发现本机工具，查看连接状态、可用模型、订阅剩余额度和刷新时间。
- **按任务选择模型**：根据质量、能力标签、费用、预算和额度自动路由，而不是手动来回切换。
- **多 Agent 协作**：支持 SINGLE、REVIEW、TEAM、DEBATE、CONSENSUS、COMPETITION 等执行模式。
- **用量与成本可见**：汇总本机 CLI 与平台调用的 Token、缓存、推理、费用和项目消耗。
- **执行过程可核查**：文件写入前后差异、命令审批、执行日志、人工接管和断点恢复。
- **数据留在本机**：本地数据库、Windows 用户加密密钥；不上传对话内容，不导入系统浏览器 Cookie。

## 支持工具

| 类型     | 已支持                                                                         | 说明                                                         |
| -------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| 订阅 CLI | Codex、Qoder CLI 全球版 / CN、CodeBuddy CLI、OpenCode、Claude Code、Gemini CLI | 使用各 CLI 自己的登录态；测试连接会进行最小真实调用          |
| 本地模型 | Ollama、LM Studio，以及 OpenAI 兼容 / Anthropic / Gemini / New API 端点        | 本地服务模型发现、协议适配、密钥加密                         |
| 桌面 IDE | Cursor、Qoder、Trae、WorkBuddy、MiniMax Code 等                                | 可发现、检查和启动；**IDE 内部聊天不能直接作为无头模型后端** |
| 网页 AI  | Claude、Gemini、Perplexity 等                                                  | 独立浏览器会话；选择器和站点流程可能随网页改版失效           |
| 扩展     | MCP stdio、自定义连接器、工作流与本地训练                                      | 按权限运行，详见连接器和 Agent 文档                          |

TRAE CLI、MiniMax Code CLI 已完成接入，但仍需有效登录和可用额度；WorkBuddy 内置 CLI 入口不完整时不会作为可用后端导入。

| 资产与额度                                   | 账户与模型                                       | 任务调度                                |
| -------------------------------------------- | ------------------------------------------------ | --------------------------------------- |
| ![资产与额度](docs/screenshots/accounts.png) | ![账户详情](docs/screenshots/account-detail.png) | ![任务调度](docs/screenshots/tasks.png) |

## 下载与安装

1. 前往 [Releases](https://github.com/zandermode/quaydeck/releases/latest) 下载 `Quaydeck-*-Setup.exe`。若该版本提供的是 `.part01of06` 等分卷，请按 Release 顶部的合并说明生成安装包，并核对 SHA-256。
2. 运行安装程序，或下载 release 资产中的免安装压缩包（如提供）。
3. 打开 Quaydeck，进入 **AI 资产中心 → 同步本机登录**，或先 **扫描本机**。
4. 对目标 CLI 点击 **测试连接**。成功后会启用默认模型并开启自动调度；失败则不会参与路由。

**环境要求：** Windows 10 / 11 x64。桌面主程序自带运行环境，无需 Node.js、浏览器开发服务器或付费 API；外部 CLI、MCP、Python、Git 和训练功能仍需各自的本机程序。

**安全提示：** 安装包尚未代码签名，Windows 可能显示发布者未知。请仅从本仓库 Releases 下载，并核对 `update.json` 中的 SHA-256。校验和只能验证文件一致性，不能证明发布者身份。

## 五分钟起步

1. 打开「AI 资产中心」→「同步本机登录」。同步会先扫描本机，再自动接入已登录的工具：订阅制命令行工具（Codex、Claude Code、Gemini CLI、OpenCode）凭据文件存在即视为已登录，接入后开启自动调度；运行中的 Ollama、LM Studio 导入模型并开启自动调度；网页站点若没有已登录的官方 CLI，则建好账户、填入默认选择器并弹出登录窗口，在应用内登录一次后长期复用。同步不启动外部程序、不读取凭据内容、不读取系统浏览器；网页默认选择器与登录 Cookie 名称为待实测值。「扫描本机」只发现候选工具，找不到的可手动添加。已发现仅指存在可执行文件。IDE 支持检查与启动，无法读取其内部聊天或接管任意插件。
2. 进入 Codex、Qoder CLI、CodeBuddy CLI 或 Ollama → 测试连接。外部 CLI 会弹出系统确认。Codex 使用当前用户登录、临时工作目录和只读执行模式；Qoder、TRAE、MiniMax Code、CodeBuddy 使用各自的官方 CLI 登录态，不导入浏览器 Cookie 或读取令牌内容。Ollama 需要本地服务和至少一个已拉取的模型。CLI 版本检测成功仍需直接调用确认可推理；新版 CLI 的测试连接会执行一次最小对话，成功后才启用默认模型并开启自动调度。Qoder 默认使用 `Auto`，其他 CLI 使用 `CLI 默认`；列表中的其他模型默认关闭，可在“能力与定价”中手动启用。未登录、余额不足或调用失败的账户会退出自动调度。测试调用不受项目预算控制，可能消耗少量订阅额度。
3. 在账户详情中勾选自动调度并保存。再次打开详情，选择模型 → 能力与定价。用于开发团队时按实际水平填写质量分和 Coding, Architecture, Debugging, Testing, Writing, Reasoning 等标签。复杂步骤默认要求 75 分并匹配能力。未校准的模型默认为 50 分，遥测导入的型号默认禁用调度。小模型适合基本验证。价格为空代表未知，按每百万 Token 填写，输入输出均为零表示不计 API 费用。
4. 在「项目管理」新建项目，用系统文件夹选择器选一个独立目录，设置目标、预算、模型白名单和策略。项目根不可重叠。可在项目详情编辑预算及模型范围。0 表示此项不设上限。费用预算与项目币种一致，未提供价格的模型在费用受限时不会入选。
5. Ctrl N 新建任务。预览首选模型与费用只针对单步参考，实际分配会逐个角色重算。先用 SINGLE 运行简单任务。REVIEW 加入审查和汇总，TEAM 使用固定的经理、架构、实现和文档并行、复审、测试及汇总流程。DEBATE、CONSENSUS、COMPETITION 分别用于质疑、达成共识和比较答案。各角色可以在「Agent 团队」绑定多个候选模型。
6. 「任务调度」→ 查看进度。补充要求在下一步模型调用生效，当前只有最后一步时会追加处理步骤。暂停后可人工完成等待或失败的步骤并恢复。需核实意味着可能已产生副作用，请先检查文件或外部平台。每项可执行操作都需要显式允许。退出会中断本地工作，下次启动可恢复未完成步骤。
7. Ctrl K 搜索功能、项目、任务和角色。设置中心有 4 个深色主题及 3 个浅色主题，选择后即时保存。

## 执行与文件

允许模型请求工具时，先在对应账户勾选文件、代码、网络或浏览器权限，再在任务页启用工具。每一步解析最多一个 JSON 工具请求。模型也可能仅返回文字，应在执行日志里核实是否真正运行。审批框显示项目、命令和内容。通过统一 File 工具写入的文件可以查看修改前后差异、添加多行批注，并发送给项目 Agent。完成后的任务会新建审查任务。选中行内容会随意见发出。

- 终端目前允许 Node 22.23.1 已验证的 node --test、--check 和 --version。测试文件应使用内置 node:test。Git 为项目根已有仓库的 status、log 和 diff。禁止任意 shell、自动提交和推送。回滚先校验文件摘要，发现后续修改会停止。
- 批注只针对本应用的文件写入快照。不同项目有不同目录，同一项目共享目录。尚无 Agent 独立 worktree、手机端和跨设备会话同步。
- 浏览器按账户独立会话。添加网页后测试连接，登录、MFA、验证码、上传文件、风控及付费确认需自行操作。自动填入和读取依赖自定义 CSS 选择器及单次授权。网页改版可能失效。禁止在平台不允许的情况下运行。
- 项目内文件过滤及 Node 权限参数不构成完整的操作系统安全隔离。外部 CLI、MCP、Python 与 Git 以当前用户权限运行，只使用可信目录和程序。不要授权包含密钥的项目或未知代码。网络 GET 逐次确认且不跟随跳转，应用未实施全局网络防火墙。

## Token 与额度

启动后及每 5 分钟从本机 Codex 会话和 OpenCode 数据库读取可识别的用量字段，也可点「同步本机用量」。不采集外部工具的对话内容。Codex 使用会话累计差值，首个可见点优先用单次报告。OpenCode 只接受总量与细项相符的记录。已轮转历史、其他设备、缺少报告的工具、文件副本和多种重复采集路径可能造成缺口或重叠。历史总量是本机捕获值，不能视作供应商账单。

- 合计使用输入加输出。已计入的缓存、推理不可再次累加。训练 Token 单列。调用次数仅统计已落库的调用结果，外部增量不当作 API 次数。失败尝试主要见事件日志。费率按记录当时的配置核算，默认不回溯。各币种单独显示。上下文压缩节省按截断字符数粗估，缓存命中比例不能当作省钱比例。
- 免费额度页可录入余额、每日请求数、订阅、到期时间或刷新时间。手工值会标明来源。余额变化按已知单位扣减，过期或耗尽需要核验。New API 在允许签到的部署上提供专用适配器。添加 AI 时协议选 newapi，地址填实例根地址，密钥框填写用户授权访问令牌，配置填写 userId。仅对明确允许自动签到的账户开启 autoClaim。刷新后显示可领取才可提交。只把签到成功、奖励数和余额变化三者一致的部分计为到账。每小时发现，仅应用运行时生效。验证失败请登录官方页面核实。资产卡片与账户详情同步显示剩余额度与刷新时间，本机无法获取的显示未知。

## 训练、扩展及验收

- 训练手册见 [TRAINING.md](TRAINING.md)，支持手动操作和任务触发。
- 插件与协议见 [CONNECTOR_SPEC.md](CONNECTOR_SPEC.md)，角色与工具见 [AGENT_SPEC.md](AGENT_SPEC.md)。
- [架构](ARCHITECTURE.md) · [开发计划](DEVELOPMENT_PLAN.md) · [本地 API](API_SPEC.md) · [开发者指南](DEVELOPMENT.md) · [验收记录](ACCEPTANCE.md)。

## 数据、更新与安全边界

设置中心可打开数据目录。关闭应用后备份整个目录与项目文件夹。凭据由 Windows 用户加密，跨用户复制后可能需要重新填写。应用的普通日志、项目正文、训练数据和备份没有全盘加密。卸载保留用户数据。新版安装程序和 update.json 放在同一目录，选择「从安装包更新」，核验版本和 SHA-256 后确认。清单校验仅检测文件一致性，必须独立确认来源可信。

- 本项目是本地优先的预览版，**不是完整的操作系统安全沙箱或企业级权限隔离**。
- 外部 CLI、MCP、Python 与 Git 以当前用户权限运行；只使用可信程序、目录和项目。
- 文件、代码、网络与浏览器能力需要按账户授权，工具执行还需要逐次审批。
- 不导入系统浏览器 Cookie，不读取或展示 CLI 令牌内容；网页登录、MFA、验证码和风控由用户本人完成。
- 用量来自本机可识别记录和实际平台调用，可能因轮转历史、多设备、重复采集或字段缺失而不完整，不能替代供应商账单。
- 目前主要面向 Windows；尚无 Agent 独立 worktree、手机端和跨设备会话同步。

## 参与贡献

欢迎提交 Issue、复现记录、CLI 输出夹具、文档改进和 PR。开发与测试说明见 [DEVELOPMENT.md](DEVELOPMENT.md)，连接器协议见 [CONNECTOR_SPEC.md](CONNECTOR_SPEC.md)。提交前请运行：

```powershell
npm test
npm run build
```

如果 Quaydeck 对你有帮助，欢迎给仓库一个 Star，或在讨论区分享你的使用场景。

## License

本项目以 MIT 协议开源，见 [LICENSE](LICENSE)。
