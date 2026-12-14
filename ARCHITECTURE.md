# 本地架构

React + Vite + TypeScript → 沙箱 preload 的固定 IPC → Electron 主进程 → SQLite、连接器和任务执行器。无 HTTP 监听。主进程持有 DPAPI 密文和授权对话框。用户数据放在系统 userData，项目根目录必须由系统窗口授权。渲染端无 Node 或直接网络访问。以单实例写入、事务、唯一约束和事件通知协调异步工作。
## 目录与依赖
- src 为桌面界面，dist 为构建结果
- core/main.cjs 连接系统、对话框和应用服务，preload.cjs 提供窄接口
- core 下分离存储、连接器、用量、额度、调度、执行与工作流。迁移放 migrations，test 使用独立数据库。
- release 为安装程序及解包目录

## 数据关系
providers → provider_accounts → provider_models 和 tool_instances，provider_adapters 与 plugin_registry 提供协议配置，credentials_metadata 仅保存密文标识。账户关联 quota_snapshots 和 credit_claim_records。模型关联 pricing_rules，token_usage_records 按请求去重。projects 通过 project_members 关联 agents，能力与绑定单独存储。execution_runs 包含 tasks 和 discussions，依赖边连接任务，agent_messages 保存输出。workflows 通过 nodes 与 edges 表描述图。tool_permissions 与 execution_logs 记录审批和执行，system_events 驱动实时回放。完整约束见迁移。
## 视觉规范
石墨黑背景、浅灰细边、青柠强调色与紫色输出线。固定侧栏和顶栏，四项指标、趋势图与资产、事件与项目双列。窄屏折叠。未知值用长横线。

