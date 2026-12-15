const { spawn } = require('node:child_process'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { scrub } = require('./store.cjs')
function urlCheck(url) {
  let u = new URL(url)
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))
    )
  )
    throw Error('仅支持 HTTPS 或本机 HTTP，地址不能包含凭据或查询参数')
  return u
}
async function json(url, key, body, signal, headers = {}) {
  urlCheck(url)
  let r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal || AbortSignal.timeout(18000),
  })
  let data = await r.json().catch(() => null)
  if (!r.ok || !data || data.error || data.success === false)
    throw Error(
      'HTTP ' + r.status + ' ' + scrub(data?.error?.message || data?.message || '响应不可用').slice(0, 180)
    )
  return data
}
function processRun(exe, args, cwd, input, signal, rpc, extra = {}) {
  if (!path.isAbsolute(exe) || !exe.endsWith('.exe'))
    throw Error('必须选择可信 .exe 文件，不执行脚本或 shell 拼接')
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    let env = { ...extra }
    for (let k of [
      'SystemRoot',
      'PATH',
      'USERPROFILE',
      'TEMP',
      'TMP',
      'LOCALAPPDATA',
      'APPDATA',
      'ProgramFiles',
      'COMSPEC',
    ])
      env[k] = process.env[k]
    let child = spawn(exe, args, { cwd, env, windowsHide: true, shell: false }),
      out = '',
      err = '',
      done = false
    function end(e, v) {
      if (done) return
      done = true
      signal.removeEventListener('abort', abort)
      if (child.pid && child.exitCode === null)
        spawn(
          path.join(process.env.SystemRoot, 'System32/taskkill.exe'),
          ['/pid', String(child.pid), '/T', '/F'],
          { windowsHide: true, stdio: 'ignore' }
        ).on('error', () => child.kill())
      if (e) reject(e)
      else resolve(v)
    }
    const abort = () => end(Error('任务超时或取消'))
    signal.addEventListener('abort', abort, { once: true })
    child.on('error', end)
    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8').on('data', (d) => (err = (err + d).slice(-2000)))
    const send = (method, id, params) =>
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, id, params }) + '\n')
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d
      if (out.length > 2e6) return end(Error('输出超限'))
      if (rpc) {
        while (out.includes('\n')) {
          let i = out.indexOf('\n'),
            line = out.slice(0, i)
          out = out.slice(i + 1)
          try {
            let m = JSON.parse(line)
            if (m.error) return end(Error(m.error.message))
            if (m.id === 1) {
              send('notifications/initialized')
              send(rpc.method, 2, rpc.params || {})
            }
            if (m.id === 2) end(null, m.result)
          } catch {
            end(Error('MCP 返回格式错误'))
          }
        }
      }
    })
    child.on('close', (code) =>
      end(code || rpc ? Error('进程退出 ' + code + ' ' + scrub(err || out).slice(-500)) : null, out)
    )
    if (rpc)
      send('initialize', 1, {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'ACC', version: '1' },
      })
    else child.stdin.end(input || '')
  })
}
function parseJsonLines(out) {
  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })
}
function cliError(value, fallback) {
  let message =
    value?.error?.message ||
    value?.error?.detail ||
    value?.error ||
    value?.message ||
    value?.result?.error ||
    fallback
  if (typeof message !== 'string') message = JSON.stringify(message)
  return Error(message.slice(0, 500))
}
function parseCli(out, c) {
  if (c.format === 'qoder') {
    let data
    try {
      data = JSON.parse(out.trim())
    } catch {
      throw Error('Qoder 返回格式错误')
    }
    if (data.is_error || data.error) throw cliError(data, 'Qoder 调用失败')
    return {
      text: data.result || data.response || data.message || '',
      usage: data.usage,
      source: 'CLI_USAGE',
    }
  }
  if (c.format === 'mcode') {
    let data
    try {
      data = JSON.parse(out.trim())
    } catch {
      throw Error('MiniMax Code 返回格式错误')
    }
    if (data.status !== 'succeeded' && data.status !== 'completed')
      throw cliError(data, 'MiniMax Code 未完成')
    let u = data.usage
    return {
      text: data.output || '',
      usage: u && {
        input_tokens: u.inputTokens,
        output_tokens: u.outputTokens,
        cached_input_tokens: u.cachedInputTokens,
        reasoning_tokens: u.reasoningTokens,
      },
      source: 'CLI_USAGE',
    }
  }
  if (c.format === 'codebuddy') {
    let data
    try {
      data = JSON.parse(out.trim())
    } catch {
      throw Error('CodeBuddy 返回格式错误')
    }
    let result = Array.isArray(data) ? data.findLast?.((x) => x.type === 'result') || data.at(-1) : data
    if (!result) throw Error('CodeBuddy 未返回结果')
    if (result.is_error || result.error) throw cliError(result, 'CodeBuddy 调用失败')
    return {
      text: result.result || result.response || result.content || '',
      usage: result.usage || result.metadata?.usage,
      source: 'CLI_USAGE',
    }
  }
  if (c.format === 'trae') {
    let events = parseJsonLines(out),
      text = [],
      usage
    if (!events.length) throw Error('TRAE 返回格式错误')
    for (let e of events) {
      if (e.type === 'error' || e.error) throw cliError(e, 'TRAE 调用失败')
      if (e.type === 'item.completed' && e.item?.type === 'agent_message')
        text.push(e.item.text || e.item.message || '')
      if (e.type === 'agent_message' && (e.text || e.message)) text.push(e.text || e.message)
      if (e.type === 'turn.completed' || e.type === 'turn_completed') usage = e.usage || usage
    }
    return { text: text.join('\n'), usage, source: 'CLI_USAGE' }
  }
  if (!c.codex) return { text: out.trim() }
  let events = out
    .trim()
    .split('\n')
    .map((v) => JSON.parse(v))
  return {
    text: events
      .filter((e) => e.item?.type === 'agent_message')
      .map((e) => e.item.text)
      .join('\n'),
    usage: events.findLast((e) => e.usage)?.usage,
    source: 'CLI_USAGE',
  }
}
const get = (v, k) => k.split('.').reduce((a, x) => a?.[x], v)
function setup(ctx) {
  const { s, api, secret, reg, confirm } = ctx,
    { all, one, run, event } = s
  const account = (id) => {
    let a = one(
      'select a.*,p.adapter,i.path,i.entry from provider_accounts a join providers p on a.provider_id=p.id left join tool_instances i on a.id=i.account_id where a.id=?',
      id
    )
    if (!a) throw Error('账户不存在')
    a.config = { ...JSON.parse(a.config), entry: a.entry || '' }
    a.permissions = JSON.parse(a.permissions)
    return a
  }
  async function call(a, prompt, model, max, signal = AbortSignal.timeout(90000), rpc) {
    let { id, config: c, url, adapter: k } = a,
      probe = prompt === null,
      key = secret(id)
    if (k === 'cli' || k === 'mcp') {
      let dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-cli-')),
        lastMessage = path.join(dir, 'last-message.txt')
      const args =
        rpc || !probe || k === 'mcp' || (probe && c.probeArgs)
          ? (probe && c.probeArgs ? c.probeArgs : c.args || []).map((v) =>
              v === '{model}' ? model : v === '{lastMessage}' ? lastMessage : v
            )
          : ['--version']
      if (c.entry && !rpc) args.unshift(c.entry)
      if (c.codex && model && model !== 'CLI 默认' && !args.includes('--model'))
        args.splice(-1, 0, '--model', model)
      if (c.cliKind === 'qoder' && model && model !== 'CLI 默认' && !args.includes('--model'))
        args.push('--model', model)
      if (c.cliKind === 'trae' && model && model !== 'CLI 默认' && !args.includes('--model'))
        args.splice(1, 0, '--model', model)
      if (c.cliKind === 'mcode' && model && model !== 'CLI 默认' && !args.includes('--model'))
        args.splice(1, 0, '--model', model)
      if (c.cliKind === 'codebuddy' && model && model !== 'CLI 默认' && !args.includes('--model'))
        args.push('--model', model)
      try {
        if (
          !(await confirm(
            '启动外部程序 · 仅运行您信任的工具',
            a.path +
              '\n' +
              JSON.stringify(args) +
              '\n外部程序有当前用户权限。本次输入\n' +
              (rpc ? JSON.stringify(rpc) : prompt || '版本检查')
          ))
        )
          throw Error('已拒绝执行')
        let o = await processRun(
          a.path,
          args,
          dir,
          prompt,
          signal,
          k === 'mcp' ? rpc || { method: 'tools/list' } : null,
          key ? { ACC_API_KEY: key } : {}
        )
        if (k === 'mcp') return probe ? o.tools.map((x) => x.name) : { text: JSON.stringify(o) }
        if (probe && c.authProbe) {
          if (/not logged in|未登录|login required|unauthorized/i.test(o))
            throw Error('CLI 未登录，请先在对应终端完成登录')
          if (c.probeArgs?.includes('--list-models')) {
            let models = o
              .split(/\r?\n/)
              .map((x) => x.trim())
              .filter((x) => x && !/^(Available models?|Models?|模型)[:：]?$/i.test(x))
            return models.length ? models : ['CLI 默认']
          }
          return ['CLI 默认']
        }
        if (probe) return [c.model || 'CLI 默认']
        let result = parseCli(o, c)
        if (c.cliKind === 'trae') {
          try {
            let text = fs.readFileSync(lastMessage, 'utf8').trim()
            if (text) result.text = text
          } catch {}
        }
        return result
      } finally {
        if (k !== 'mcp')
          try {
            fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
          } catch {}
      }
    }
    if (k === 'trained') return ctx.localModel(c.training, prompt, max, signal)
    if (k === 'web') return ctx.browser(a, prompt, signal)
    if (k === 'ide') return fs.existsSync(a.path) ? [] : Promise.reject(Error('文件不存在'))
    if (k === 'newapi') {
      await api.verify({ id })
      return []
    }
    let local = k === 'local'
    if (local && !['localhost', '127.0.0.1', '[::1]'].includes(urlCheck(url).hostname))
      throw Error('本地模型必须使用回环地址')
    let post = (route, body) =>
      json(
        url + route,
        ['anthropic', 'gemini'].includes(k) ? '' : key,
        body,
        signal,
        k === 'anthropic'
          ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
          : k === 'gemini'
            ? { 'x-goog-api-key': key }
            : {}
      )
    if (k === 'http') {
      let o = await post('', { [c.input || 'prompt']: probe ? 'ping' : prompt, model, max_tokens: max })
      let t = get(o, c.output || 'text')
      if (typeof t !== 'string') throw Error('找不到响应文本字段')
      return probe ? [c.model || 'HTTP 默认'] : { text: t, usage: o.usage }
    }
    if (probe) {
      let data = await post('/models')
      return (data.data || data.models || [])
        .map((x) => x.id || x.name?.replace(/^models\//, ''))
        .filter(Boolean)
    }
    if (k === 'gemini') {
      let r = await post('/models/' + encodeURIComponent(model) + ':generateContent', {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: max },
        }),
        u = r.usageMetadata
      return {
        text: r.candidates?.[0].content.parts.map((x) => x.text).join(''),
        usage: u && {
          input_tokens: u.promptTokenCount,
          output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
          cached_input_tokens: u.cachedContentTokenCount,
          reasoning_tokens: u.thoughtsTokenCount,
        },
      }
    }
    let anth = k === 'anthropic',
      o = await post(anth ? '/messages' : '/chat/completions', {
        model,
        messages: [{ role: 'user', content: prompt }],
        [!anth && c.completionLimit ? 'max_completion_tokens' : 'max_tokens']: max,
        stream: false,
      })
    let u = o.usage
    if (anth && u) {
      u.cached_input_tokens = u.cache_read_input_tokens
      u.input_tokens += (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)
    }
    return { text: anth ? o.content.map((x) => x.text).join('') : o.choices?.[0]?.message.content, usage: u }
  }
  function modelAdd(id, name) {
    if (!name.trim()) throw Error('模型名为空')
    run('insert or ignore into provider_models(account_id,name) values(?,?)', id, name)
  }
  async function probe({ id }) {
    let a = account(id),
      checked = !!a.config.cliKind,
      defaultModel = a.config.defaultModel || 'CLI 默认'
    try {
      let list, result
      if (checked) {
        list = a.config.authProbe ? await call(a, null, null, 32, AbortSignal.timeout(30000)) : [defaultModel]
        if (!list.includes(defaultModel)) list.unshift(defaultModel)
        result = await call(a, '只回复 OK，不要使用任何工具。', defaultModel, 8, AbortSignal.timeout(120000))
        if (!String(result.text || '').trim()) throw Error('CLI 未返回有效回答')
      } else list = await call(a, null, null, 32, AbortSignal.timeout(30000))
      s.tx(() => {
        for (let n of list) {
          if (checked && n !== defaultModel)
            run('insert or ignore into provider_models(account_id,name,enabled) values(?,?,0)', id, n)
          else modelAdd(id, n)
          if (checked && n === defaultModel)
            run('update provider_models set enabled=1 where account_id=? and name=?', id, n)
        }
        run(
          'update provider_accounts set status=?,error=null,cooldown=0,auto=? where id=?',
          a.adapter === 'ide' ? '已发现' : a.adapter === 'web' ? '已打开' : '已连接',
          a.adapter === 'cli' && a.config.cliKind ? 1 : a.auto,
          id
        )
      })
      if (checked && result.usage) {
        let modelRow = one('select * from provider_models where account_id=? and name=?', id, defaultModel)
        if (modelRow) ctx.record(modelRow, result, { source: result.source })
      }
      event('连接', a.name + (checked ? ' · 最小调用成功' : ' · ' + list.length + ' 个模型或工具'))
      return list
    } catch (e) {
      run(
        "update provider_accounts set status='异常',error=?,auto=case when ? then 0 else auto end where id=?",
        scrub(e.message),
        checked ? 1 : 0,
        id
      )
      event('连接', a.name + ' · ' + e.message)
      throw e
    }
  }
  Object.assign(ctx, { account, call, modelAdd })
  Object.assign(api, {
    probe,
    openTool: async ({ id }) => {
      let a = account(id)
      if (
        a.adapter !== 'ide' ||
        !a.path?.toLowerCase().endsWith('.exe') ||
        !(await confirm('打开应用', a.path))
      )
        return
      let err = await require('electron').shell.openPath(a.path)
      if (err) throw Error(err)
      event('打开', a.name)
    },
    add: (p) => {
      if (p.adapter === 'trained') throw Error('请从训练页注册模型')
      if (!['cli', 'mcp', 'ide'].includes(p.adapter)) urlCheck(p.url)
      if (/(?:sk-|Bearer |"password"|"cookie"|"api_key")/i.test(JSON.stringify(p.config)))
        throw Error('请将凭据放入专用密钥字段')
      return s.tx(() => {
        let id = reg.add(p)
        if (p.model) modelAdd(id, p.model)
        if (p.key) secret(id, p.key)
        return id
      })
    },
    account: ({ id, key, auto, permissions, model, config }) => {
      if (key) secret(id, key)
      if (model) modelAdd(id, model)
      if (account(id).adapter === 'trained') config = account(id).config
      if (config && /(?:sk-|Bearer |"password"|"cookie"|"api_key")/i.test(JSON.stringify(config)))
        throw Error('配置不允许明文凭据')
      run(
        'update provider_accounts set auto=?,permissions=?,config=coalesce(?,config) where id=?',
        +auto,
        JSON.stringify(permissions),
        config ? JSON.stringify(config) : null,
        id
      )
      event('配置', account(id).name + ' 已保存')
    },
    invoke: async ({ id, text }) => {
      let m = one('select * from provider_models where id=?', id),
        a = account(m.account_id),
        t = Date.now()
      let r = await call(
        a,
        scrub(text),
        m.name,
        800,
        AbortSignal.timeout(120000),
        a.adapter === 'mcp'
          ? { method: 'tools/call', params: { name: m.name, arguments: JSON.parse(text) } }
          : null
      )
      ctx.record(m, r, { elapsed: Date.now() - t })
      event('调用', a.name + ' · ' + m.name)
      return scrub(r.text || '响应为空')
    },
  })
}
module.exports = Object.assign(setup, { json, urlCheck, processRun, parseCli })
