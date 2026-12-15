# 开发者指南

## 环境

Windows x64。开发与测试使用系统 Node 22，运行时使用 Electron 自带 Node。打包脚本需要 PowerShell 7（pwsh）。不需要 Rust 或本地端口，训练功能另需 Python 与对应框架。

## 命令

| 命令            | 作用                                                    |
| --------------- | ------------------------------------------------------- |
| npm install     | 安装前端构建依赖                                        |
| npm run runtime | 下载并校验 Electron 40.10.2 与 NSIS 3.0.4.1 到 .runtime |
| npm run build   | tsc --noEmit 类型检查，再用 Vite 构建到 dist            |
| npm start       | 准备运行时、构建并启动 .runtime\electron.exe .          |
| npm test        | 运行 node --test test/*.test.cjs                        |
| npm run ui      | 启动 Electron 并执行界面冒烟测试                        |
| npm run pack    | 构建并生成 release/win-x64、安装包和 update.json        |

## 目录

- src：React 界面；dist：构建结果
- core：主进程模块，main、store、registry、connect、usage、quota、router、team、execute、browser、workflows、training、sync
- migrations：SQLite 迁移，按 user_version 顺序执行
- scripts：运行时准备、图标、NSIS 安装器和打包
- test：单元测试、真实程序联调脚本和界面测试
- training：Python 训练实现与自托管训练节点
- assets：应用图标

## 测试

npm test 运行 16 个测试文件，覆盖存储与 v2→v3 迁移、连接器、Qoder/TRAE/MiniMax/CodeBuddy 的 CLI 参数与 JSON 解析、计量、额度、调度、编排、执行、工作流、训练、远程节点、安全、本机登录同步和启动脚本解析。测试只写入临时目录和临时数据库，不触碰正式数据。真实联调脚本（live-cli、live-ollama、live-team、live-claim、browser）需要本机安装对应程序，不在 npm test 中运行。界面测试用 Playwright 驱动 Electron，需要可用的 playwright 模块。

## 环境变量

| 变量                                            | 用途                               |
| ----------------------------------------------- | ---------------------------------- |
| ACC_TEST_DIR                                    | 开发模式下把 userData 指向临时目录 |
| ACC_API_KEY                                     | 传给外部 CLI 的密钥                |
| ACC_WORKER_DIR、ACC_WORKER_KEY、ACC_WORKER_PORT | 自托管训练节点                     |
| ACC_BASE_MODELS、ACC_TINY_MODEL                 | 训练节点的基座映射与已完成小模型   |

## 数据与构建产物

用户数据在系统 userData 目录，数据库为 center.sqlite。node_modules、dist、release、.runtime、_.log、_.sqlite*、.env* 和训练数据目录不进入版本库。格式化使用 Prettier：单引号、无分号、行宽 110、ES5 尾逗号。

## 发布

npm run pack 生成 release/win-x64/Quaydeck.exe、release/Quaydeck-版本-Setup.exe 和 release/update.json（含 SHA-256）。安装包未签名。应用内「从安装包更新」只接受文件名与版本匹配且校验和一致的安装包。
