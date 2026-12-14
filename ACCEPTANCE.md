# 验收记录

按可复现证据验收。自动化夹具只进入临时库。未实测的账户能力保持待验。证据来自仓库根目录的 *.log，最新一批为 tests.log、packaged-ui2.log、final-pack.log 和 ollama.log。

## 改名后复测
改名 Quaydeck 后重新执行 npm run build（1608 个模块，JS 290.10 kB）、npm test（16 项全部通过，耗时 36927 毫秒）和 npm run ui（UI OK，pageerror 数组为空，训练与审查批注通过）。安装包未重新生成，release 目录仍是改名之前的产物。

## 单元测试
tests.log 运行 11 个测试文件共 16 项，全部通过，耗时 21065 毫秒。regression.log 早 92 秒运行同批测试，15 通过 1 失败：safety.test.cjs 第 12 项「人工补充仅进入后续调用，纯文本缓存不重复扣费」，断言 3 不等于 2。该项在 tests.log 中已通过。

## 打包
final-pack.log 记录 Vite 7.3.7 构建成功，1608 个模块，dist/index.html 0.61 kB、CSS 13.12 kB、JS 290.12 kB。NSIS 生成 0.1.0 安装包，SHA-256 7C0A7BAC31EA7F70EF1469EBFDE7C31CE97602A3E9FB469B520A176D896D3383。pack.log 是更早一次打包，哈希不同。安装包未签名。以上产物在项目改名之前生成，改名后需要重新执行 npm run pack 才会得到 Quaydeck-0.1.0-Setup.exe。

## 界面实测
ui.log、ui2.log、ui3.log 和 packaged-ui2.log 均输出 UI OK，pageerror 数组为空。packaged-ui.log 对打包版首次运行失败，项目根目录输入框未回填，35 秒后 packaged-ui2.log 通过。覆盖标题、项目创建、12 个导航页、训练到完成、主题持久化、工作流保存和审查批注。

## 真实程序联调
- Codex CLI：live-cli.log 返回 ACC_OK，输入 19836、输出 6、缓存 11136，调用 1 次。
- Ollama：ollama.log 调用 qwen2.5:0.5b，输入 44、输出 29、缓存 0。
- 多角色编排：team3.log 完成 7 次调用，输入 99959、输出 407、缓存 71296、推理 185，无缺失。注入减法缺陷后经审查 REVISE、修复、复审和平台测试，结论为加法测试 1 项通过、0 项失败。team.log 和 team2.log 是更早的失败记录，分别因首步拒绝执行和修复文件缺失停在暂停与需核实。
- 私有训练节点：remote.log 无密钥请求 /v1/models 返回 401，带密钥返回 200。微调 2880 Token，推理返回 blue。
- 本机训练：train.log 使用 torch 2.12.1+cpu 和 numpy 2.5.0，GPU 不可用，peft、transformers、bitsandbytes、accelerate 均未安装。60 步训练损失从 5.702964 降到 0.001927。

## 凭据与安全
final-browser.log 记录 safeStorage 持久化并使用凭据，IPC 快照和数据库无明文。浏览器夹具使用两个独立 profile，有实际输入和响应，用量未知。tests.log 中「禁止读取凭据、链接和项目外文件」通过。结论来自夹具输出，不是全链路审计。

## 仍待验证
- 安装包签名与公证。
- New API 额度与签到真实到账：newapi.log 只有一次未完成的下载，无签到调用。
- GPU 训练：uv-plan.log 记录依赖安装失败，本机只有 CPU 版 torch。
- 浏览器第三方站点自动化、登录、MFA、验证码和付费确认。
- MCP 连接器的真实工具调用。
- 完整第三方工具遥测与价格自动同步。
- 外部可信程序在当前用户级运行，非系统虚拟机隔离。
- 任务图使用模板，未实现完全自主规划。
