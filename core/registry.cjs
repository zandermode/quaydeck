const fs = require('node:fs'),
  path = require('node:path')
const catalog = {
  OpenAI: ['openai', 'https://api.openai.com/v1'],
  Anthropic: ['anthropic', 'https://api.anthropic.com/v1'],
  Gemini: ['gemini', 'https://generativelanguage.googleapis.com/v1beta'],
  DeepSeek: ['openai', 'https://api.deepseek.com'],
  GLM: ['openai', 'https://open.bigmodel.cn/api/paas/v4'],
  '百炼 · 通义千问': ['openai', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
  豆包: ['openai', 'https://ark.cn-beijing.volces.com/api/v3'],
  Moonshot: ['openai', 'https://api.moonshot.cn/v1'],
  MiniMax: ['openai', 'https://api.minimaxi.com/v1'],
  SiliconFlow: ['openai', 'https://api.siliconflow.cn/v1'],
  OpenRouter: ['openai', 'https://openrouter.ai/api/v1'],
  Groq: ['openai', 'https://api.groq.com/openai/v1'],
  'NVIDIA NIM': ['openai', 'https://integrate.api.nvidia.com/v1'],
  Ollama: ['local', 'http://127.0.0.1:11434/v1'],
  'LM Studio': ['local', 'http://127.0.0.1:1234/v1'],
  ChatGPT: ['web', 'https://chatgpt.com'],
  Claude: ['web', 'https://claude.ai'],
  'Gemini Web': ['web', 'https://gemini.google.com'],
  Perplexity: ['web', 'https://www.perplexity.ai'],
}
// 桌面版 Codex（MSIX）自带命令行核心，目录名含版本号，更新后会变化
function codexDesktop() {
  let root = path.join(process.env.ProgramFiles || 'C:/Program Files', 'WindowsApps')
  try {
    return fs
      .readdirSync(root)
      .filter((d) => /^OpenAI\.Codex_[\d.]+_x64__\w+$/.test(d))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((d) => path.join(root, d, 'app', 'resources', 'codex.exe'))
  } catch {
    return []
  }
}
// 启动脚本不能直接运行，解析它指向的真实 .exe（可经同目录的另一脚本转发）
function realExe(cmd, depth = 0) {
  try {
    let text = fs.readFileSync(cmd, 'utf8'),
      exe = text.match(/%~dp0([^"%\r\n]+\.exe)/i)
    if (exe) return path.resolve(path.dirname(cmd), exe[1])
    let next = text.match(/%~dp0([^"%\r\n]+\.cmd)/i)
    if (next && depth < 2) return realExe(path.resolve(path.dirname(cmd), next[1]), depth + 1)
  } catch {}
  return ''
}
function registry(s) {
  const { run, one, event } = s
  for (let k of [
    'openai',
    'local',
    'anthropic',
    'gemini',
    'cli',
    'mcp',
    'web',
    'http',
    'ide',
    'newapi',
    'trained',
  ])
    run('insert or ignore into provider_adapters values(?,?)', k, '{}')
  function add({
    name,
    adapter,
    url = '',
    config = {},
    permissions = {},
    auto = false,
    exe,
    provider = name,
  }) {
    if (!name?.trim()) throw Error('请输入名称')
    run('insert or ignore into providers(name,adapter) values(?,?)', provider, adapter)
    let p = one('select * from providers where name=?', provider)
    if (p.adapter !== adapter) throw Error('同名平台协议不一致，请更换名称')
    let id = run(
      'insert into provider_accounts(provider_id,name,url,config,permissions,auto) values(?,?,?,?,?,?)',
      p.id,
      name,
      url.trim().replace(/\/$/, ''),
      JSON.stringify(config),
      JSON.stringify(permissions),
      +auto
    ).lastInsertRowid
    if (exe) run('insert into tool_instances values(?,?)', id, exe)
    event('资产', name + ' 已添加')
    return id
  }
  function scan() {
    const roots = [
      process.env.LOCALAPPDATA + '/Programs',
      process.env.ProgramFiles,
      process.env.LOCALAPPDATA,
      'D:/',
      'C:/',
    ].filter(Boolean)
    let count = 0
    for (let name of [
      'Codex',
      'Claude',
      'Gemini',
      'Aider',
      'OpenCode',
      'Ollama',
      'Cursor',
      'Trae',
      'Trae CN',
      'TRAE SOLO',
      'TRAE SOLO CN',
      'Qoder',
      'Qoder CN',
      'Windsurf',
      'Doubao',
      'WorkBuddy',
      'Yuanbao',
      'MiniMax Code',
      'StepClaw',
      'AionUi',
      'LM Studio',
    ]) {
      let options = [
        ...process.env.PATH.split(';')
          .filter((x) => path.isAbsolute(x))
          .flatMap((x) => ['.exe', '.cmd'].map((ext) => path.join(x, name + ext))),
        ...roots.map((r) => path.join(r, name, name + '.exe')),
      ]
      if (name === 'OpenCode')
        options.unshift(path.join(process.env.APPDATA, 'npm/node_modules/opencode-ai/bin/opencode.exe'))
      if (name === 'Codex') options.push(...codexDesktop())
      let [adapter, url] =
        catalog[name]?.[0] === 'local'
          ? catalog[name]
          : [['Codex', 'Claude', 'Gemini', 'Aider', 'OpenCode'].includes(name) ? 'cli' : 'ide', '']
      let exe = options.find((x) => fs.existsSync(x))
      if (!exe) continue
      if (adapter === 'ide' && exe.endsWith('.cmd')) exe = realExe(exe) || exe
      exe = fs.realpathSync(exe)
      if (one('select * from tool_instances where path=? collate nocase', exe)) continue
      // 桌面版 Codex 更新后路径变化；启动脚本解析出真实 .exe 后也要更新已有账户，避免重复
      let old = one(
        'select i.account_id,i.path from tool_instances i join provider_accounts a on a.id=i.account_id join providers p on p.id=a.provider_id where a.name=? and p.name=?',
        name,
        name + ' (本机)'
      )
      if (old && (name === 'Codex' || old.path.toLowerCase().endsWith('.cmd'))) {
        if (old.path !== exe) run('update tool_instances set path=? where account_id=?', exe, old.account_id)
        continue
      }
      let id = add({
        name,
        adapter,
        exe,
        url,
        provider: name + ' (本机)',
        config: {
          args:
            name === 'Codex'
              ? [
                  'exec',
                  '--ignore-user-config',
                  '--ephemeral',
                  '--skip-git-repo-check',
                  '--sandbox',
                  'read-only',
                  '--json',
                  '-',
                ]
              : name === 'OpenCode'
                ? ['run', '--format', 'json']
                : [],
          codex: name === 'Codex',
        },
      })
      run("update provider_accounts set status='已发现' where id=?", id)
      count++
    }
    event('扫描', '本机扫描完成，新增 ' + count + ' 个工具')
    return count
  }
  return { add, scan, catalog }
}
module.exports = { registry, realExe }
