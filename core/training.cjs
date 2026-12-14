const fs = require('node:fs'),
  path = require('node:path'),
  { spawn } = require('node:child_process'),
  readline = require('node:readline')
const { processRun, urlCheck, json } = require('./connect.cjs'),
  { scrub } = require('./store.cjs')
const script = path.join(__dirname, '../training/train.py')
const intent = (text) =>
  !/(不要|禁止|无需|不需要).{0,5}(训练|微调)/i.test(text) &&
  /(训练.{0,8}模型|模型.{0,5}训练|微调|训练任务|开始训练|fine[- ]?tun(?:e|ing)|train (?:the |a )?model|qlora|lora训练)/i.test(
    text
  )
const pyEnv = () => {
  const env = { PYTHONUTF8: '1' }
  for (let k of [
    'PATH',
    'SystemRoot',
    'USERPROFILE',
    'TEMP',
    'TMP',
    'APPDATA',
    'LOCALAPPDATA',
    'ProgramFiles',
    'CUDA_PATH',
    'COMSPEC',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
  ])
    if (process.env[k]) env[k] = process.env[k]
  return env
}
function setup(ctx) {
  const { s, api, chosen, confirm, account, secret } = ctx,
    { one, run, all, event } = s
  const envRoot = path.join(s.dir, 'environments')
  fs.mkdirSync(envRoot, { recursive: true })
  const tasks = new Map(),
    pending = new Set()
  let installation = null,
    installLog = ''
  run(
    "update training_runs set status='中断',error='程序上次中断，保留已写出的权重' where status='运行' and remote_id is null"
  )
  function environments() {
    let list = process.env.PATH.split(';')
      .filter((x) => path.isAbsolute(x))
      .map((p) => path.join(p, 'python.exe'))
      .filter((p) => !p.includes('WindowsApps') && fs.existsSync(p))
    let base = path.join(process.env.LOCALAPPDATA, 'Programs/Python')
    if (fs.existsSync(base)) for (let f of fs.readdirSync(base)) list.push(path.join(base, f, 'python.exe'))
    for (let f of fs.readdirSync(envRoot)) list.push(path.join(envRoot, f, 'Scripts/python.exe'))
    return [...new Set(list.filter((p) => fs.existsSync(p)).map((p) => fs.realpathSync(p)))]
  }
  function python(p) {
    p = p || environments()[0]
    if (
      !p ||
      path.basename(p).toLowerCase() !== 'python.exe' ||
      (!environments().includes(p) && !chosen.has(p))
    )
      throw Error('请选择可信 python.exe')
    return p
  }
  function validate(c, prev = {}) {
    if (!['tiny', 'lora', 'peft', 'qlora', 'numpy', 'remote', 'worker'].includes(c.engine))
      throw Error('请选择训练模式')
    if (!c.name?.trim()) throw Error('请输入作业名称')
    let remote = ['remote', 'worker'].includes(c.engine)
    for (let k of [
      'dataset',
      ...(remote ? [] : ['out']),
      ...(['peft', 'qlora', 'lora'].includes(c.engine) ? ['base'] : []),
    ]) {
      if (!c[k] || (!chosen.has(c[k]) && prev[k] !== c[k])) throw Error('请通过系统对话框选择训练文件与目录')
      if (!fs.existsSync(c[k]) || fs.realpathSync(c[k]).toLowerCase() !== c[k].toLowerCase())
        throw Error('目录或文件已变更，请重新选择')
    }
    if (!/\.(txt|jsonl)$/i.test(c.dataset) || fs.statSync(c.dataset).size > 32 * 1024 * 1024)
      throw Error('请选择 32 MB 以内的 TXT 或 JSONL')
    if (remote) {
      let a = account(+c.account)
      if (!['openai', 'http', 'local'].includes(a.adapter) || !c.model)
        throw Error('请选择远程账号及基础模型')
      if (c.engine === 'remote' && !/\.jsonl$/i.test(c.dataset)) throw Error('远程微调需要 JSONL 文件')
      urlCheck(a.url)
    } else if (prev.python !== c.python || !c.python) c.python = python(c.python)
    for (let [k, min, max] of [
      ['rank', 1, 128],
      ['batch', 1, 64],
      ['length', 8, 4096],
      ['steps', 1, 100000],
      ['lr', 1e-8, 1],
      ['epochs', 1, 100],
    ]) {
      c[k] = +c[k]
      if (!(c[k] >= min && c[k] <= max) || (k !== 'lr' && !Number.isInteger(c[k])))
        throw Error(k + ' 参数超出范围')
    }
    c.gpu = c.device !== 'cpu'
    if (c.engine === 'numpy') c.steps = 1
    return c
  }
  function update(id, status, error = null) {
    run(
      'update training_runs set status=?,error=? where id=?',
      status,
      error ? scrub(error).slice(-900) : null,
      id
    )
    event('训练', '#' + id + ' ' + status + (error ? ' · ' + error : ''))
  }
  function progress(id, o) {
    if (o.event === 'ready')
      event('训练', o.device + ' · ' + o.samples + ' 个片段 · ' + o.params + ' 个可训练参数')
    if (o.event === 'step') {
      run('insert or replace into training_metrics values(?,?,?,?)', id, o.step, o.loss, o.tokens)
      run('update training_runs set step=?,loss=?,tokens=? where id=?', o.step, o.loss, o.tokens, id)
      if (o.step === 1 || o.step % 10 === 0)
        event('训练', '#' + id + ' 第 ' + o.step + ' 步 · loss ' + o.loss)
    }
  }
  function local(id, c, signal) {
    return new Promise((resolve, reject) => {
      let proc = spawn(c.python, ['-I', '-X', 'utf8', '-u', script, 'train'], {
          windowsHide: true,
          env: pyEnv(),
          cwd: c.output,
        }),
        err = '',
        done = false
      let stop = () => proc.kill()
      signal.addEventListener('abort', stop, { once: true })
      proc.on('error', reject)
      proc.stdin.on('error', () => {})
      proc.stdin.end(JSON.stringify(c) + '\n')
      proc.stderr.setEncoding('utf8').on('data', (d) => (err = (err + d).slice(-1200)))
      readline.createInterface({ input: proc.stdout }).on('line', (line) => {
        try {
          let o = JSON.parse(line)
          progress(id, o)
          if (o.event === 'done') done = true
        } catch {
          err = line.slice(-500)
        }
      })
      proc.on('close', (code) => {
        signal.removeEventListener('abort', stop)
        if (!code && done) resolve(c.output)
        else reject(Error(signal.aborted ? '已停止本地训练' : err || '训练进程退出 ' + code))
      })
    })
  }
  async function remote(id, c, signal) {
    let a = account(+c.account),
      key = secret(a.id),
      worker = c.engine === 'worker'
    if (!key) throw Error('远程账户未设置 Key')
    let form = new FormData()
    form.set('purpose', 'fine-tune')
    form.set('file', new Blob([fs.readFileSync(c.dataset)]), path.basename(c.dataset))
    let upload = await fetch(a.url + '/files', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      body: form,
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
    })
    let file = await upload.json().catch(() => null)
    if (!upload.ok || !file?.id)
      throw Error('上传失败 ' + upload.status + ' ' + scrub(file?.error?.message || ''))
    run('update training_runs set file_id=? where id=?', file.id, id)
    let job = await json(
      a.url + '/fine_tuning/jobs',
      key,
      {
        model: c.model,
        training_file: file.id,
        ...(worker
          ? { steps: c.steps, rank: c.rank, batch: c.batch, lr: c.lr, length: c.length }
          : { method: { type: 'supervised', supervised: { hyperparameters: { n_epochs: c.epochs } } } }),
      },
      AbortSignal.any([signal, AbortSignal.timeout(60000)])
    )
    if (!job.id) throw Error('缺少远程作业 ID，请登录平台核实')
    run("update training_runs set remote_id=?,status='远程运行' where id=?", job.id, id)
    event('训练', '已提交远程作业 ' + job.id)
    for (;;) {
      signal.throwIfAborted()
      let job = await poll(id)
      if (job.status === 'succeeded') return job.fine_tuned_model || job.id
      if (['failed', 'cancelled', 'canceled'].includes(job.status))
        throw Error(job.error?.message || job.status)
      await require('timers/promises').setTimeout(10000, null, { signal })
    }
  }
  async function poll(id, cancel = false) {
    let row = one('select * from training_runs where id=?', id),
      c = JSON.parse(row.config),
      a = account(+c.account)
    if (!row.remote_id) throw Error('作业未提交')
    let result = await json(
      a.url + '/fine_tuning/jobs/' + encodeURIComponent(row.remote_id) + (cancel ? '/cancel' : ''),
      secret(a.id),
      cancel ? {} : null
    )
    if (result.trained_tokens != null)
      run('update training_runs set tokens=? where id=?', result.trained_tokens, id)
    if (result.status === 'succeeded') {
      run('update training_runs set output=? where id=?', result.fine_tuned_model || row.remote_id, id)
      update(id, '完成')
    } else if (['failed', 'cancelled', 'canceled'].includes(result.status))
      update(id, result.status === 'failed' ? '失败' : '取消', result.error?.message)
    else update(id, '远程运行')
    return result
  }
  async function begin(c, task, external) {
    let isRemote = ['worker', 'remote'].includes(c.engine)
    if (!isRemote && [...tasks.values()].some((x) => !x.remote)) throw Error('本机已有训练任务')
    let desc =
      c.name +
      '\n' +
      c.engine +
      ' · ' +
      c.dataset +
      '\n' +
      (isRemote
        ? '上传至 ' + account(+c.account).url + ' · ' + c.model + '，可能产生费用，远程保留数据。'
        : c.python + '\n输出至 ' + c.out) +
      '\n' +
      (c.engine === 'remote' ? c.epochs + ' 轮' : c.steps + ' 步')
    if (!(await confirm(isRemote ? '确认上传并启动远程训练' : '启动本地训练', desc)))
      throw Error('已拒绝训练')
    external?.throwIfAborted()
    if (!isRemote && [...tasks.values()].some((x) => !x.remote)) throw Error('本机已有训练任务')
    let id = run(
      "insert into training_runs(name,engine,created,config,status,task_id) values(?,?,?,?,'运行',?)",
      c.name,
      c.engine,
      Date.now(),
      JSON.stringify(c),
      task?.id || null
    ).lastInsertRowid
    let ctrl = new AbortController(),
      signal = external ? AbortSignal.any([ctrl.signal, external]) : ctrl.signal
    tasks.set(id, { ctrl, remote: isRemote })
    let promise = (async () => {
      try {
        if (!isRemote) {
          c.output = path.join(c.out, 'ACC-' + id + '-' + Date.now())
          fs.mkdirSync(c.output)
          run('update training_runs set output=? where id=?', c.output, id)
        }
        event('训练', '启动 #' + id + ' ' + c.name)
        let result = await (isRemote ? remote(id, c, signal) : local(id, c, signal))
        if (!isRemote) update(id, '完成')
        let r = one('select * from training_runs where id=?', id)
        return JSON.stringify({ id, output: result, step: r.step, tokens: r.tokens, loss: r.loss })
      } catch (e) {
        let r = one('select * from training_runs where id=?', id)
        if (r.status !== '取消')
          update(
            id,
            r.remote_id ? '需核实' : signal.aborted ? '取消' : isRemote && r.file_id ? '需核实' : '失败',
            r.remote_id ? '请手动刷新并检查远程作业，停止监控不会撤销计费。' + e.message : e.message
          )
        throw e
      } finally {
        tasks.delete(id)
      }
    })()
    if (task) return promise
    promise.catch(() => {})
    return id
  }
  ctx.train = (p, t, signal) => {
    let c = JSON.parse(one('select config from training_profiles where project_id=?', p.id).config)
    return begin(validate(c, c), t, signal)
  }
  ctx.intent = intent
  ctx.localModel = async (id, prompt, max, signal) => {
    let r = one("select * from training_runs where id=? and status='完成'", id)
    if (!r || !['tiny', 'lora'].includes(r.engine) || !fs.existsSync(path.join(r.output, 'tiny.pt')))
      throw Error('未找到已完成的权重')
    if (prompt === null) return ['tiny-' + id]
    if (Buffer.byteLength(prompt) > 511) throw Error('本机小模型上下文超限')
    let c = JSON.parse(r.config)
    let response = JSON.parse(
      await processRun(
        c.python,
        ['-I', '-X', 'utf8', script, 'predict'],
        s.dir,
        JSON.stringify({ folder: r.output, text: prompt, max: Math.min(128, max) }),
        signal
      )
    )
    return { ...response, source: 'LOCAL_TELEMETRY' }
  }
  ctx.stopTraining = () => {
    for (let { ctrl } of tasks.values()) ctrl.abort()
  }
  Object.assign(api, {
    registerTraining: async ({ id }) => {
      let names = await ctx.localModel(id, null)
      let name = 'ACC · ' + names[0]
      if (one('select id from provider_accounts where name=?', name)) throw Error('模型已注册')
      let a = ctx.reg.add({ name, adapter: 'trained', config: { training: id } })
      ctx.modelAdd(a, names[0])
      run('update provider_models set quality=15,window=512 where account_id=?', a)
      await api.probe({ id: a })
      return a
    },
    envs: () => ({ list: environments(), log: installLog, installing: !!installation }),
    environment: async (p) => {
      let [env, gpu] = await Promise.all([
        processRun(
          python(p.python),
          ['-I', '-X', 'utf8', script, 'env'],
          s.dir,
          '',
          AbortSignal.timeout(60000)
        ),
        processRun(
          path.join(process.env.SystemRoot, 'System32/nvidia-smi.exe'),
          ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader'],
          s.dir,
          '',
          AbortSignal.timeout(10000)
        ).catch(() => null),
      ])
      return { ...JSON.parse(env), hardware: gpu?.trim() }
    },
    installEnv: async (p) => {
      if (installation) throw Error('已有安装任务')
      let base = python(p.python),
        target = path.join(envRoot, 'env-' + Date.now()),
        exe = path.join(target, 'Scripts/python.exe')
      if (
        !['numpy', 'torch', 'peft', 'qlora'].includes(p.framework) ||
        !['cpu', 'cu128', 'cu130'].includes(p.device) ||
        (p.version && !/^\d+\.\d+\.\d+$/.test(p.version))
      )
        throw Error('框架或版本无效')
      let pkg = (p.framework === 'numpy' ? 'numpy' : 'torch') + (p.version ? '==' + p.version : '')
      let plan = [
        [
          pkg,
          ...(p.framework === 'numpy' ? [] : ['--index-url', 'https://download.pytorch.org/whl/' + p.device]),
        ],
      ]
      if (['peft', 'qlora'].includes(p.framework))
        plan.push([
          'peft',
          'transformers',
          'accelerate',
          'safetensors',
          ...(p.framework === 'qlora' ? ['bitsandbytes'] : []),
        ])
      if (
        !(await confirm(
          '创建独立 Python 环境并下载框架',
          base + '\n' + target + '\n' + plan.flat().join(' ') + '\n可能下载数 GB 文件，不会修改当前 Python。'
        ))
      )
        return
      installation = new AbortController()
      let signal = AbortSignal.any([installation.signal, AbortSignal.timeout(7200000)])
      installLog = '正在创建 ' + target
      ;(async () => {
        try {
          await processRun(base, ['-I', '-m', 'venv', target], s.dir, '', signal)
          for (let args of plan) {
            installLog = '正在安装 ' + args.join(' ')
            await processRun(
              exe,
              [
                '-I',
                '-m',
                'pip',
                'install',
                '--only-binary=:all:',
                '--disable-pip-version-check',
                '--no-input',
                ...args,
              ],
              target,
              '',
              signal
            )
          }
          let env = await api.environment({ python: exe })
          installLog = '安装完成 ' + JSON.stringify(env)
        } catch (e) {
          installLog = scrub(e.message)
        } finally {
          installation = null
          event('环境', installLog)
        }
      })()
    },
    stopInstall: () => installation?.abort(),
    profile: (p) => {
      let old = one('select config from training_profiles where project_id=?', p.project)
      validate(p, JSON.parse(old?.config || '{}'))
      run('insert or replace into training_profiles values(?,?)', p.project, JSON.stringify(p))
      event('训练', '项目训练配置已保存')
    },
    train: (p) => {
      let prev = p.project ? one('select config from training_profiles where project_id=?', p.project) : null
      return begin(validate(p, JSON.parse(prev?.config || '{}')))
    },
    trainMetrics: ({ id }) => all('select * from training_metrics where run_id=? order by step', id),
    trainPoll: ({ id }) => poll(id),
    trainStop: async ({ id }) => {
      let r = one('select * from training_runs where id=?', id)
      if (r.remote_id) {
        if (!(await confirm('取消远程作业', r.remote_id))) return
        let res = await poll(id, true)
        if (!['cancelled', 'canceled'].includes(res.status)) throw Error('请复查远程状态')
      }
      tasks.get(id)?.ctrl.abort()
    },
    trainFolder: ({ id }) => {
      let r = one('select * from training_runs where id=?', id)
      if (!r.remote_id && r.output) return require('electron').shell.openPath(r.output)
    },
    predict: ({ id, text }) => ctx.localModel(id, text, 100, AbortSignal.timeout(60000)),
  })
}
module.exports = Object.assign(setup, { intent })
