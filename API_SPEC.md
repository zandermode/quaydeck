# 本地 IPC
仅主窗口顶层可调用。window.center.call(action, payload) 返回 Promise，失败抛出脱敏错误。window.center.listen(callback) 接收变更通知，返回取消函数。state 提供只读快照，pick 选择目录，project 创建项目，scan 扫描资产，sync 同步本机登录。命令由主进程白名单解析，不开放 SQL 或任意 IPC。
