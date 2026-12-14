# 角色与工具

## 角色
内置 11 个角色，ID 固定，能力标签用于调度匹配。

| ID | 角色 | 英文 | 能力 |
|---|---|---|---|
| 1 | 项目经理 | Project Manager | Reasoning |
| 2 | 架构师 | Architect | Architecture |
| 3 | 研究员 | Researcher | Research |
| 4 | 开发工程师 | Developer | Coding |
| 5 | 前端工程师 | Frontend Engineer | Coding |
| 6 | 后端工程师 | Backend Engineer | Coding |
| 7 | 数据库工程师 | Database Engineer | Coding |
| 8 | 测试工程师 | Tester | Testing |
| 9 | 审查员 | Reviewer | Debugging |
| 10 | 安全审计员 | Security Auditor | Debugging |
| 11 | 文档工程师 | Documentation Writer | Writing |

角色可在「Agent 团队」绑定多个候选模型，绑定后调度只在该角色的候选中选择。开发工程师在没有能力标签或标签为 Coding 时，按提示前 250 字推断 Translation、Writing、Mathematics、Debugging、Architecture、Research、Reasoning。

## 任务模式
内置 SINGLE、REVIEW、TEAM、DEBATE、CONSENSUS、COMPETITION 六种模式。识别到训练意图且未勾选「只讨论方案」时改用 TRAIN，工作流运行使用「工作流」模式。

| 模式 | 步骤 |
|---|---|
| SINGLE | 开发工程师直接完成目标 |
| REVIEW | 开发 → 审查员审查 → 项目经理汇总 |
| TEAM | 项目经理拆解 → 架构师方案 → 开发与文档并行 → 审查员审查 → 测试工程师测试 → 项目经理汇总 |
| DEBATE | 研究员与开发各自给出结果 → 项目经理比较并裁决 |
| CONSENSUS | 同上，裁决步骤改为提炼共识与争议 |
| COMPETITION | 同上，裁决步骤比较质量并选出最佳成果，不进入复审循环 |
| TRAIN | 单个 Train 节点执行项目已保存的训练配置 |

## 任务图规则
- 节点 1 到 80 个，ID 唯一，依赖必须存在且无环。
- 父步骤全部完成或跳过后才执行。同一项目同一角色同一时刻只跑一步，每轮最多并行 3 步。
- 依赖边带分支值时，父步骤结果与分支值不同则跳过该子步骤。
- Start、Merge、Parallel、End 节点只汇总上游摘要，Condition 节点判断摘要是否包含指定文本。
- 默认超时 240 秒（1 到 3600），训练任务 86400 秒。
- 审查节点返回 REVISE: 开头的内容时，插入「根据审查修复」和「复审修复结果」两步。复审轮次上限默认 2（1 到 4），达到上限标记「需核实」。
- 补充要求写入配置，在下一次模型调用生效。没有等待或失败步骤时追加「处理用户补充要求」步骤。工作流与 TRAIN 模式不接受补充。
- 暂停后可人工接管失败、需核实或等待的步骤并恢复，取消只影响等待中的步骤。

## 工具
任务启用工具且账户授予对应权限后，每步最多解析一个 JSON 工具请求。每次调用弹出审批框，显示项目根目录和完整请求，并写入执行日志与授权记录。

| 工具 | 权限 | 允许范围 |
|---|---|---|
| File | 文件 | 写入项目内相对路径，单文件不超过 512000 字节；覆盖前备份，可查看前后差异并回滚 |
| Read | 文件 | 读取项目内不超过 512000 字节的文本文件 |
| Search | 文件 | 按子串列出项目文件，最多 500 个，最多 5 层 |
| Context | 文件 | Git 差异加关键词命中的两段源码，内容会发送给项目允许的模型 |
| Terminal | 代码 | 仅 node --test、--check、--version，可带一个项目内文件参数 |
| Git | 代码 | 仅 status、diff、log，只读 |
| MCP | 代码 | 调用 MCP 账户的 tools/call |
| Browser | 浏览器 | 读取网页账户的页面文本 |
| HTTP | 网络 | 仅公网 HTTPS GET，不跟随跳转，最多 12000 字符 |
| Human Approval | 人工 | 只记录批准 |

路径限制：拒绝 .env、.git、.ssh、.npmrc、.aws、credentials、含 secret、password、cookie 的名称，以及 .key、.pem、.pfx、.sqlite、.db 文件；拒绝绝对路径、保留设备名、符号链接和硬链接；项目根目录被改动后拒绝执行。回滚前校验当前文件摘要，发现后续修改会停止。

## 模型调度
- 七种策略：BALANCED、QUALITY_FIRST、COST_FIRST、SPEED_FIRST、FREE_QUOTA_FIRST、MANUAL、CUSTOM，CUSTOM 使用项目自定义权重。
- 硬性步骤（能力为 Architecture 或 Debugging，或提示含架构、安全审查、复杂、算法、深度推理、重构）默认要求质量分 75 并具备对应能力标签。
- 候选必须启用模型、账户开启自动调度且状态为已连接或已打开，协议不能是 mcp、ide、newapi。角色绑定和项目白名单优先，MANUAL 只用指定模型。
- 项目与运行的 Token、费用上限在调用前预留。价格未知、币种不一致，或 cli、web、http 协议无法保证上限时，在受限预算下排除。
- 评分按策略加权质量（质量分、成功率、能力标签）、经济与速度。免费额度、首选模型和高优先级加分，避免模型与网页账户扣分。
- 依次尝试得分最高的 6 个候选。失败后记录失败次数并冷却：余额或额度不足 1 小时，429 限流 1 分钟，其他 15 秒。cli、web、http 不切换。
- 开启复用时，24 小时内相同提示与模型的缓存结果直接返回，不请求服务商。
