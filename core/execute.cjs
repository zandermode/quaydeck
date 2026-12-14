const path = require('node:path'),
  fs = require('node:fs'),
  crypto = require('node:crypto'),
  { scrub } = require('./store.cjs'),
  { processRun, urlCheck } = require('./connect.cjs')
const sensitive =
  /(^|[\\/])(\.env.*|\.git|\.ssh|\.npmrc|\.aws|credentials.*|.*(?:secret|password|cookie).*|.*\.(?:key|pem|pfx|sqlite|db))($|[\\/])/i
function resolve(root, name) {
  if (
    !name ||
    sensitive.test(name) ||
    path.isAbsolute(name) ||
    /[:*?"<>|\x00-\x1f]/.test(name) ||
    name.split(/[\\/]/).some((x) => !x || /[. ]$/.test(x) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x))
  )
    throw Error('拒绝访问敏感或越界路径')
  if (fs.realpathSync(root).toLowerCase() !== path.resolve(root).toLowerCase()) throw Error('项目目录已改变')
  let file = root
  for (let part of name.split(/[\\/]/)) {
    file = path.join(file, part)
    let stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (stat && (stat.isSymbolicLink() || (stat.isFile() && stat.nlink !== 1))) throw Error('拒绝链接')
  }
  return file
}
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex')
function binary(name) {
  let file = process.env.PATH.split(';')
    .filter((x) => path.isAbsolute(x))
    .map((x) => path.join(x, name + '.exe'))
    .find((x) => fs.existsSync(x))
  if (!file) throw Error('未找到 ' + name)
  return file
}
function files(root, rel = '', out = []) {
  for (let f of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (out.length >= 500) break
    let p = path.join(rel, f.name)
    if (
      sensitive.test(p) ||
      f.isSymbolicLink() ||
      /^(node_modules|dist|release|build|target|\.runtime)$/.test(f.name)
    )
      continue
    if (f.isDirectory() && p.split(path.sep).length < 5) files(root, p, out)
    else if (f.isFile() && /\.(js|ts|tsx|py|rs|md|css|html|json|cjs|txt|go|java)$/.test(p)) out.push(p)
  }
  return out
}
function setup(ctx) {
  const { s, confirm, api } = ctx,
    { run, one, event } = s
  const backups = path.join(s.dir, 'backups')
  fs.mkdirSync(backups, { recursive: true })
  async function tool(project, t, a, signal, permissions) {
    let k = a.type,
      root = project.root,
      value = a.value || '',
      args = a.args || []
    const perm = {
      File: 'files',
      Read: 'files',
      Search: 'files',
      Context: 'files',
      Terminal: 'code',
      Git: 'code',
      Browser: 'browser',
      HTTP: 'network',
      MCP: 'code',
      'Human Approval': 'human',
    }[k]
    if (!perm || (permissions && !permissions[perm])) throw Error('工具未授权 ' + k)
    let log = run(
      "insert into execution_logs values(NULL,?,?,'审批中',?,?,NULL)",
      t.id,
      k,
      scrub(JSON.stringify(a)).slice(0, 3000),
      Date.now()
    ).lastInsertRowid
    try {
      signal.throwIfAborted()
      let ok = await confirm(
        '审批 · ' + project.name + ' / ' + k,
        root +
          '\n' +
          (k === 'Context'
            ? '检索相关源码片段和 Git 差异，可能发送至本项目允许的模型'
            : JSON.stringify(a, null, 2)) +
          '\n结果可能用于后续模型输入。仅执行可信项目和工具。'
      )
      run('insert into tool_permissions values(NULL,?,?,?,?)', t.id, k, +ok, Date.now())
      if (!ok) throw Error('用户拒绝')
      signal.throwIfAborted()
      run("update execution_logs set status='执行中' where id=?", log)
      let out = '',
        backup = null
      if (k === 'Read' || k === 'File') {
        let file = resolve(root, a.path || value)
        if (fs.existsSync(file) && fs.statSync(file).size > 512000) throw Error('文件过大')
        if (k === 'Read') out = fs.readFileSync(file, 'utf8')
        else {
          if (typeof a.content !== 'string' || Buffer.byteLength(a.content) > 512000)
            throw Error('写入内容为空或过大')
          let old = fs.existsSync(file)
          if (old) fs.copyFileSync(file, path.join(backups, String(log)), fs.constants.COPYFILE_EXCL)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          backup = JSON.stringify({ path: a.path || value, old, hash: hash(a.content) })
          run('update execution_logs set backup=? where id=?', backup, log)
          fs.writeFileSync(file, a.content, { flag: old ? 'w' : 'wx' })
          fs.writeFileSync(path.join(backups, log + '.after'), scrub(a.content))
          out = '已写入 ' + (a.path || value)
        }
      } else if (k === 'Terminal') {
        if (
          value !== 'node' ||
          !Array.isArray(args) ||
          !['--test', '--version', '--check'].includes(args[0]) ||
          args.length > 2
        )
          throw Error('仅允许 node --test、--check 或 --version')
        if (args[1]) resolve(root, args[1])
        if (args[1]?.startsWith('-')) throw Error('不允许附加选项')
        let flags =
          args[0] === '--test'
            ? [
                '--permission',
                '--allow-fs-read=' + root,
                '--test',
                '--experimental-test-isolation=none',
                ...args.slice(1),
              ]
            : args
        out = await processRun(binary('node'), flags, root, '', signal)
      } else if (k === 'Git') {
        if (!['status', 'diff', 'log'].includes(value)) throw Error('只允许只读 Git')
        out = await git(root, value, signal)
      } else if (k === 'Search')
        out = files(root)
          .filter((n) => n.toLowerCase().includes(value.toLowerCase()))
          .join('\n')
      else if (k === 'Context') {
        let diff = await git(root, 'diff', signal).catch(() => '')
        let terms = value.toLowerCase().match(/[a-z0-9_]{3,}|[\u4e00-\u9fff]{2,4}/g) || []
        let chunks = []
        for (let f of files(root).slice(0, 120)) {
          let file = resolve(root, f),
            stat = fs.statSync(file)
          if (stat.size > 100000) continue
          let key = f + ':' + stat.mtimeMs + ':' + stat.size
          let cached = one('select value from cache where project_id=? and key=?', project.id, key)
          let text = cached?.value ?? scrub(fs.readFileSync(file, 'utf8'))
          if (!cached) run('insert or replace into cache values(?,?,?)', project.id, key, text)
          for (let i = 0; i < text.length; i += 800) {
            let chunk = f + '\n' + text.slice(i, i + 800),
              score = terms.reduce((z, w) => z + Number(chunk.toLowerCase().includes(w)), 0)
            if (score) chunks.push({ chunk, score })
          }
        }
        out =
          diff.slice(0, 1000) +
          '\n' +
          chunks
            .sort((a, b) => b.score - a.score)
            .slice(0, 2)
            .map((c) => c.chunk)
            .join('\n')
      } else if (k === 'HTTP') {
        let u = urlCheck(value)
        if (u.protocol !== 'https:') throw Error('仅允许公网 HTTPS GET')
        let r = await fetch(u, { redirect: 'error', signal })
        if (!r.ok) throw Error('HTTP ' + r.status)
        let data = ''
        for await (let part of r.body) {
          data += Buffer.from(part).toString()
          if (data.length > 12000) break
        }
        out = data
      } else if (k === 'MCP') {
        let m = ctx.account(+a.account)
        if (m.adapter !== 'mcp') throw Error('请选择 MCP 账户')
        out = (
          await ctx.call(m, '', null, 0, signal, {
            method: 'tools/call',
            params: { name: value, arguments: a.arguments || {} },
          })
        ).text
      } else if (k === 'Browser') {
        let m = ctx.account(+a.account)
        if (m.adapter !== 'web') throw Error('请选择网页账户')
        out = (await ctx.browser(m, value, signal)).text
      } else out = '用户已批准'
      run("update execution_logs set status='完成' where id=?", log)
      event('工具', k + ' · 完成', t.id)
      return scrub(out || '执行成功，无文本输出').slice(0, 15000)
    } catch (e) {
      run('update execution_logs set status=? where id=?', e.message === '用户拒绝' ? '拒绝' : '失败', log)
      event('工具', k + ' · ' + e.message, t.id)
      throw e
    }
  }
  function git(root, k, signal) {
    if (!fs.existsSync(path.join(root, '.git'))) throw Error('项目不是 Git 根目录')
    return processRun(
      binary('git'),
      [
        '--no-pager',
        '-c',
        'core.fsmonitor=false',
        k,
        ...(k === 'log'
          ? ['-5', '--oneline']
          : k === 'diff'
            ? ['--no-ext-diff', '--no-textconv']
            : ['--short']),
      ],
      root,
      '',
      signal,
      { GIT_OPTIONAL_LOCKS: '0' }
    )
  }
  api.change = ({ id }) => {
    let l = one('select * from execution_logs where id=? and backup is not null', id)
    if (!l) throw Error('未记录变更')
    let b = JSON.parse(l.backup),
      after = path.join(backups, l.id + '.after')
    if (!fs.existsSync(after)) throw Error('此记录没有变更快照')
    return {
      path: b.path,
      before: b.old ? scrub(fs.readFileSync(path.join(backups, String(l.id)), 'utf8')) : '',
      after: fs.readFileSync(after, 'utf8'),
    }
  }
  api.rollback = async ({ id }) => {
    let l = one(
      "select l.*,p.root from execution_logs l join tasks t on t.id=l.task_id join execution_runs r on r.id=t.run_id join projects p on r.project_id=p.id where l.id=? and l.status='完成'",
      id
    )
    if (!l?.backup) throw Error('无可用备份')
    let b = JSON.parse(l.backup)
    if (!(await confirm('回滚本次文件修改', path.join(l.root, b.path)))) throw Error('取消回滚')
    let f = resolve(l.root, b.path)
    if (hash(fs.readFileSync(f)) !== b.hash) throw Error('文件已被修改，不能覆盖后续变更')
    if (b.old) fs.copyFileSync(path.join(backups, String(id)), f)
    else fs.unlinkSync(f)
    run("update execution_logs set status='已回滚' where id=?", id)
    event('回滚', b.path, l.task_id)
  }
  ctx.tool = tool
  ctx.context = (p, t, value, signal) => tool(p, t, { type: 'Context', value }, signal)
}
module.exports = Object.assign(setup, { resolve })
