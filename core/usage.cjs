const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  readline = require('readline'),
  crypto = require('crypto')
function normalize(u = {}) {
  return [
    u.prompt_tokens ?? u.input_tokens,
    u.completion_tokens ?? u.output_tokens,
    u.prompt_tokens_details?.cached_tokens ?? u.cached_input_tokens,
    u.completion_tokens_details?.reasoning_tokens ?? u.reasoning_tokens ?? u.reasoning_output_tokens,
    u.prompt_tokens_details?.audio_tokens,
    u.prompt_tokens_details?.image_tokens,
  ].map((v) => (Number.isSafeInteger(v) && v >= 0 ? v : null))
}
function price(p, i, o, c = 0) {
  if (!p || i == null || o == null) return null
  c = Math.min(i, c || 0)
  return ((i - c) * p.input + c * p.cached + o * p.output) / 1e6
}
function setup(ctx) {
  const { api, s, account, modelAdd } = ctx,
    { run, all, one, event } = s
  function record(m, r, d = {}) {
    let a = account(m.account_id),
      u = r.usage || {},
      [i, o, c, z, au, im] = normalize(u),
      known = i != null && o != null,
      p = one('select * from pricing_rules where model_id=?', m.id),
      cost = price(p, i, o, c)
    let actual = typeof u.cost === 'number' && u.currency ? u.cost : null
    let source = known ? r.source || 'OFFICIAL_API' : 'UNKNOWN'
    let res = run(
      'insert or ignore into token_usage_records values(NULL,' + Array(22).fill('?').join(',') + ')',
      a.provider_id,
      a.id,
      m.id,
      d.project ?? null,
      d.agent ?? null,
      d.task ?? null,
      i,
      o,
      c,
      z,
      au,
      im,
      cost,
      actual,
      actual != null ? u.currency : (p?.currency ?? null),
      d.id || crypto.randomUUID(),
      d.time || Date.now(),
      source,
      known ? 'reported' : 'unknown',
      d.import ? null : 1,
      d.saved || 0,
      d.elapsed ?? null
    )
    if (res.changes && !d.import) {
      run('update provider_accounts set last_used=?,error=null where id=?', Date.now(), a.id)
      run(
        'update provider_models set ok=ok+1, latency=coalesce(0.75*latency+0.25*?,?) where id=?',
        d.elapsed || 0,
        d.elapsed || 0,
        m.id
      )
      if (ctx.debit) ctx.debit(a.id, known ? i + o : null, actual, u.currency)
    }
    return res.changes
  }
  function usage(f = {}) {
    let where = ['timestamp>=?', 'timestamp<?'],
      args = [f.start || 0, f.end || Date.now() + 1]
    for (let k of [
      'provider_id',
      'account_id',
      'model_id',
      'project_id',
      'agent_id',
      'task_id',
      'usage_source',
    ])
      if (f[k]) {
        where.push(k + '=?')
        args.push(f[k])
      }
    let from = ' from token_usage_records where ' + where.join(' and ')
    const sum =
      'sum(input_tokens) i,sum(output_tokens) o,sum(cached_tokens) c,sum(reasoning_tokens) z,sum(audio_tokens) audio,sum(image_tokens) image,sum(calls) calls,sum(saved_estimate) saved,count(*) n,count(*)-count(input_tokens+output_tokens) missing'
    return {
      total: one('select ' + sum + from, ...args),
      money: all(
        'select currency,sum(actual_cost) actual,sum(case when actual_cost is null then estimated_cost end) estimated,count(*)-count(coalesce(actual_cost,estimated_cost)) missing' +
          from +
          ' group by currency',
        ...args
      ),
      byModel: all(
        'select model_id,usage_source,' +
          sum +
          from +
          ' group by model_id,usage_source order by sum(input_tokens+output_tokens) desc',
        ...args
      ),
      series: all(
        "select strftime(?,timestamp/1000,'unixepoch','localtime') t," +
          sum +
          from +
          ' group by t order by t',
        f.hour ? '%H' : '%Y-%m-%d',
        ...args
      ),
      rows: all('select *' + from + ' order by timestamp desc limit 200', ...args),
    }
  }
  let importing = false
  const stamps = new Map()
  function openCode() {
    let file = path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
      a = one(
        "select a.id from provider_accounts a join tool_instances i on i.account_id=a.id where a.name='OpenCode'"
      )
    if (!a || !fs.existsSync(file)) return 0
    const db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true })
    try {
      let stamp =
        one(
          "select max(timestamp) t from token_usage_records where account_id=? and usage_source='LOCAL_TELEMETRY'",
          a.id
        ).t || 0
      let rows = db
        .prepare(
          "select id,time_created,json_extract(data,'$.tokens') tokens,json_extract(data,'$.modelID') model from message where time_created>=? and json_extract(data,'$.role')='assistant' and json_extract(data,'$.tokens.total')>0"
        )
        .all(stamp - 3600000)
      let models = new Map(),
        n = 0
      for (let i = 0; i < rows.length; i += 200)
        s.tx(() => {
          for (let r of rows.slice(i, i + 200)) {
            let u = JSON.parse(r.tokens),
              input = u.input + (u.cache?.read || 0) + (u.cache?.write || 0),
              output = u.total - input
            if (
              !r.model ||
              input < 0 ||
              output < 0 ||
              ![u.output, u.output + (u.reasoning || 0)].includes(output)
            )
              continue
            if (!models.has(r.model)) {
              run(
                'insert or ignore into provider_models(account_id,name,enabled) values(?,?,0)',
                a.id,
                r.model
              )
              models.set(
                r.model,
                one('select * from provider_models where account_id=? and name=?', a.id, r.model)
              )
            }
            n += record(
              models.get(r.model),
              {
                usage: {
                  input_tokens: input,
                  output_tokens: output,
                  cached_input_tokens: u.cache?.read,
                  reasoning_tokens: u.reasoning,
                },
                source: 'LOCAL_TELEMETRY',
              },
              { id: 'opencode:' + r.id, time: r.time_created, import: true }
            )
          }
        })
      return n
    } finally {
      db.close()
    }
  }
  async function telemetry() {
    if (importing) return
    importing = true
    try {
      const dir = path.join(os.homedir(), '.codex', 'sessions'),
        a = one(
          "select a.id from provider_accounts a join tool_instances i on i.account_id=a.id where a.name='Codex'"
        )
      let n = 0,
        latest
      try {
        n = openCode()
      } catch (e) {
        event('遥测', 'OpenCode · ' + e.message)
      }
      if (a && fs.existsSync(dir))
        for (const name of fs.readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.jsonl'))) {
          let file = path.join(dir, name),
            prev = {},
            model = '未报告模型',
            rows = []
          let stamp = fs.statSync(file).mtimeMs
          if (stamps.get(file) === stamp) continue
          for await (const line of readline.createInterface({
            input: fs.createReadStream(file),
            crlfDelay: Infinity,
          })) {
            if (!line.includes('"token_count"') && !line.includes('"turn_context"')) continue
            let e
            try {
              e = JSON.parse(line)
            } catch {
              continue
            }
            if (e.type === 'turn_context') {
              model = e.payload.model || model
              continue
            }
            if (e.payload?.type !== 'token_count') continue
            let u = e.payload.info?.total_token_usage,
              time = Date.parse(e.timestamp),
              limits = e.payload.rate_limits
            if (limits?.primary && (!latest || latest.time < time)) latest = { time, limits }
            if (!u || !time || !u.total_tokens || u.total_tokens <= (prev.total_tokens || 0)) continue
            let delta = {}
            for (let k in u) delta[k] = u[k] - (prev[k] || 0)
            if (!prev.total_tokens && e.payload.info.last_token_usage) delta = e.payload.info.last_token_usage
            prev = u
            rows.push({ model, time, delta, id: 'codex:' + path.basename(name) + ':' + u.total_tokens })
          }
          s.tx(() => {
            let models = new Map()
            for (let r of rows) {
              if (!models.has(r.model)) {
                run(
                  'insert or ignore into provider_models(account_id,name,enabled) values(?,?,0)',
                  a.id,
                  r.model
                )
                let m = one('select * from provider_models where name=? and account_id=?', r.model, a.id)
                models.set(r.model, m)
              }
              n += record(
                models.get(r.model),
                { usage: r.delta, source: 'LOCAL_TELEMETRY' },
                { id: r.id, time: r.time, import: true }
              )
            }
          })
          stamps.set(file, stamp)
        }
      if (latest)
        for (let k of ['primary', 'secondary']) {
          let l = latest.limits[k]
          if (l && Number.isFinite(l.used_percent) && ctx.snapshot)
            ctx.snapshot({
              id: a.id,
              type: '订阅 · ' + l.window_minutes + ' 分钟',
              unit: '%',
              total: 100,
              remaining: 100 - l.used_percent,
              reset: l.resets_at * 1000,
              source: 'LOCAL_TELEMETRY',
              time: latest.time,
            })
        }
      if (n) event('遥测', '本机增量导入 ' + n + ' 条用量')
      return n
    } finally {
      importing = false
    }
  }
  ctx.record = record
  Object.assign(api, {
    usage,
    telemetry,
    model: (p) =>
      s.tx(() => {
        if (!(p.quality >= 0 && p.quality <= 100 && p.window >= 128)) throw Error('请检查能力分与上下文')
        run(
          'update provider_models set tags=?,quality=?,window=?,enabled=? where id=?',
          p.tags,
          +p.quality,
          +p.window,
          +p.enabled,
          p.id
        )
        if (p.input !== '' && p.input != null) {
          if (p.output === '' || p.output == null) throw Error('请补充输出单价')
          let prices = [+p.input, +p.output, p.cached === '' || p.cached == null ? +p.input : +p.cached]
          if (!prices.every((x) => Number.isFinite(x) && x >= 0)) throw Error('价格无效')
          run('insert or replace into pricing_rules values(?,?,?,?,?)', p.id, ...prices, p.currency || 'USD')
        } else run('delete from pricing_rules where model_id=?', p.id)
        event('模型', '能力与价格已更新')
      }),
  })
}
module.exports = Object.assign(setup, { price, normalize })
