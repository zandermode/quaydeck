# Quaydeck · 交付记录

按可复现证据验收。自动化夹具只进入临时库。未实测的账户能力保持待验。
## Phase 0 · 工程评估
2026-12-14，D:\ai工具台 为空，git init 成功。Windows x64，Node 22.23.1、Python 3.14.6、Codex 0.177.4、Ollama 可执行，ollama list 初始为空。无 Rust 工具链，无已配置的常用 API Key 环境变量。npm init -y 无法推断中文包名，改用显式英文包名。采用 Electron 自带 Node 和 SQLite，避免额外本地端口及 Python 打包。设计见 ARCHITECTURE.md。
## 计划
1. 桌面、目录选择、迁移、实时事件与资产注册
2. 协议与真实连接
3. 可追溯用量及费用
4. 快照、领取、验证
5. 路由、限额、恢复
6. 角色、项目、讨论、依赖队列
7. 审批和执行
8. 工作流和扩展
9. 真实场景、隔离测试和 Windows 交付
每节追加进展、缺口及下一步。

## Phase 1 · 基础可用，桌面集成待复测
已建主进程、IPC、目录选择、导航骨架、凭据接口、数据库、事件、资产扫描。node --test test/store.test.cjs 通过 1/1。实机扫描 13 个工具，重扫新增 0。npm 下载 Playwright 元数据卡住，改用本地已缓存运行时并单独安装界面依赖。下一步实测连接器，待安装后验证窗口。

## Phase 2 · 已实现协议，部分待实测
OpenAI 兼容、Anthropic、Gemini、HTTP 路径映射、CLI、MCP stdio，模型列表、连接测试、手工模型和独立账户。node --test test/connect.test.cjs 通过 1/1（本地 HTTP 夹具和真实 Node 子进程）。首次 Vite 构建通过。无云密钥，真实模型和 MCP 留到集成。下一步统一计量。

## Phase 3 · 计量通过，图表待集成
真实用量与未知值分离、缓存定价、分币种、按时间及项目等筛选、Codex 本机会话增量。node --test test/usage.test.cjs 通过 1/1，输入100含缓存50、输出20合计120，估算0.00023，重复请求未累计。暂无自动同步价格和完整第三方工具遥测。下一步核对额度。

## Phase 4 · 框架通过，真实签到待验
New API 及自定义同源 JSON 规则、定时发现、选择性自动领取、批量、快照与重入保护。node --test test/quota.test.cjs 通过 2/2，Mock 100→105 只记奖励 5，第二次无 POST。无已授权的签到账号，不能确认真实到账。Codex 首个累计点改用 last_token_usage。下一步路由与预算。

## Phase 5 · 调度单测通过
七种策略、能力门槛、价格与健康记录、限额过滤、项目和运行预算预留、冷却切换。node --test test/router.test.cjs 通过 2/2，复杂任务不降级到低分模型，免费优先与低预算阻断符合预期。评分需使用者校准，费用按手工价格预估，非供应商硬限额。下一步编排与故障注入。

## Phase 6 · 编排主链路通过
11 角色、6 模式、依赖、项目角色锁、并行、有限复审、人工接管、暂停恢复。首次发现复审沿用初审提示造成重复要求修复，修复节点命名后 node --test test/team.test.cjs 通过 2/2，Mock 故障切换、峰值并行 2、9 步完成。任务图使用模板，未实现完全自主规划。下一步执行工具。

## Phase 7 · 受控执行通过
系统审批、目录边界、文件备份、只读 Git、Node 测试、HTTP GET、MCP、独立浏览器分区与网页选择器。node --test test/execute.test.cjs 通过 3/3，修复混合分隔符后，真实文件、Node 测试、回滚、越界拒绝通过。外部可信程序在当前用户级运行，非系统虚拟机隔离。浏览器第三方站点待验。下一步工作流及插件。

## Phase 8 · 工作流后端通过，界面集成中
图校验、连线、分支、定时、可复制工作流、声明式连接器。node --test test/flow.test.cjs 通过 3/3。node test/live-cli.cjs 真实 Codex 只读响应 ACC_OK，输入 19836，输出 6，缓存 11136。还需拖拽界面与 Windows 包。下一步联调、验收、记录实际限制。

## Phase 9 · 改名开源，文档与验收补齐
项目改名 Quaydeck，包名、产品名、窗口标题、安装包和更新文件名同步。补齐 AGENT_SPEC.md、DEVELOPMENT.md、ACCEPTANCE.md 和 MIT LICENSE，README 链接全部可用。改名后重新构建通过，npm test 16/16 通过，界面冒烟通过。仓库 github.com/zandermode/quaydeck 公开，只发布源码，不含安装包、构建结果和运行时。缺口：改名后未重新执行 npm run pack，release 目录仍是旧文件名产物。
