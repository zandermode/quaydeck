const { price } = require('./usage.cjs'),
  { scrub } = require('./store.cjs')
const weights = {
  BALANCED: [0.56, 0.27, 0.17],
  QUALITY_FIRST: [0.9, 0.05, 0.05],
  SPEED_FIRST: [0.35, 0.1, 0.55],
  COST_FIRST: [0.27, 0.68, 0.05],
  FREE_QUOTA_FIRST: [0.5, 0.4, 0.1],
  MANUAL: [1, 0, 0],
}
function setup(ctx) {
  const { s, account, current } = ctx,
    { one, all, event, run } = s
  let held = new Map()
  function rank(project, t, prompt, opt = {}) {
    let cfg = { ...JSON.parse(project.config), ...opt },
      strategy = cfg.strategy || project.strategy,
      quotas = current(),
      skill = t.skill || one('select skill from agent_capabilities where agent_id=?', t.agent_id)?.skill
    if (t.agent_id === 4 && (!skill || skill === 'Coding')) {
      for (let [pattern, title] of [
        [/翻译|translate/i, 'Translation'],
        [/文案|写作|撰写|总结|润色/, 'Writing'],
        [/数学|求解|积分方程/, 'Mathematics'],
        [/排错|调试|修复异常|debug/i, 'Debugging'],
        [/架构设计|设计架构/, 'Architecture'],
        [/调研|研究/, 'Research'],
        [/推理|逻辑/, 'Reasoning'],
      ])
        if (pattern.test(prompt.slice(0, 250))) {
          skill = title
          break
        }
    }
    let hard =
      ['Architecture', 'Debugging'].includes(skill) ||
      /架构|安全审查|复杂|算法|深度推理|重构/.test(prompt.slice(0, 240))
    let floor = Math.max(+cfg.minQuality || 0, hard ? (cfg.hardQuality ?? 75) : 0)
    let bind = all('select model_id from agent_assignments where agent_id=?', t.agent_id).map(
      (x) => x.model_id
    )
    let input = Buffer.byteLength(prompt) + 64,
      limit = +cfg.output || 768
    let projectUse = one(
      'select sum(input_tokens+output_tokens) used,sum(coalesce(actual_cost,estimated_cost)) spent,count(*)-count(input_tokens+output_tokens) unknown,count(*)-count(coalesce(actual_cost,estimated_cost)) unpriced from token_usage_records where project_id=?',
      project.id
    )
    let usage = one(
      'select sum(input_tokens+output_tokens) used,sum(coalesce(actual_cost,estimated_cost)) spent from token_usage_records where task_id in (select id from tasks where run_id=?)',
      t.run_id || 0
    )
    let reservations = [...held.values()].filter((v) => v.project === project.id)
    let booked = reservations.reduce((a, b) => a + b.tokens, 0),
      funds = reservations.reduce((a, b) => a + b.cost, 0)
    if (
      (project.tokens && (projectUse.unknown || projectUse.used + booked + input + limit > project.tokens)) ||
      (cfg.max_tokens && usage.used + booked + input + limit > cfg.max_tokens)
    )
      throw Error('Token 预算不足或已有未知用量')
    let candidates = [],
      excluded = []
    for (let m of all('select * from provider_models where enabled=1')) {
      let a = account(m.account_id)
      if (cfg.context && !a.permissions.files) continue
      if (!a.auto || !['已连接', '已打开'].includes(a.status) || ['mcp', 'ide', 'newapi'].includes(a.adapter))
        continue
      if (
        (bind.length && !bind.includes(m.id)) ||
        (cfg.models?.length && !cfg.models.includes(m.id)) ||
        (strategy === 'MANUAL' && m.id !== +cfg.model)
      )
        continue
      let max = a.adapter === 'trained' ? Math.min(128, limit) : limit
      let qs = quotas.filter((x) => x.account_id === a.id),
        p = one('select * from pricing_rules where model_id=?', m.id),
        cost = price(p, input, max)
      let free = qs.some((q) => q.free && ['充足', '即将过期', '即将耗尽'].includes(q.state)),
        tag = m.tags
          .toLowerCase()
          .split(/[,\s，]+/)
          .includes(skill?.toLowerCase())
      let reason =
        a.cooldown > Date.now()
          ? '熔断冷却'
          : m.quality < floor
            ? '质量分低于 ' + floor
            : hard && !tag && !cfg.relax
              ? '缺少 ' + skill + ' 能力'
              : m.window < input + max
                ? '上下文不足'
                : qs.some(
                      (q) =>
                        ['已耗尽', '等待刷新', '已过期'].includes(q.state) ||
                        (q.unit === 'Token' && q.remaining_quota < input + max) ||
                        (q.unit === '请求' && q.remaining_quota < 1)
                    )
                  ? '额度不足或需刷新'
                  : (project.tokens || cfg.max_tokens) && ['cli', 'web', 'http'].includes(a.adapter)
                    ? '无法保证 Token 上限'
                    : (project.budget || cfg.max_cost) &&
                        (cost == null ||
                          p.currency !== project.currency ||
                          projectUse.unpriced ||
                          (project.budget && cost + funds + projectUse.spent > project.budget) ||
                          (cfg.max_cost && cost + funds + usage.spent > cfg.max_cost))
                      ? '费用超限或缺少价格'
                      : null
      if (reason) {
        excluded.push(m.name + ' ' + reason)
        continue
      }
      const quality =
        (0.65 * m.quality) / 100 + (0.2 * (m.ok + 3)) / (m.ok + m.failed + 4) + 0.15 * Number(tag)
      const speed = 1 / (1 + (m.latency ?? 3000) / 3000),
        economy = free ? 1 : cost == null || p.currency !== project.currency ? 0.15 : 1 / (1 + cost * 200)
      let [wq, wc, ws] = weights[strategy] || cfg.weights || weights.BALANCED
      if (strategy === 'BALANCED' && !hard && input < 450 && ['Writing', 'Translation'].includes(skill)) {
        wq = 0.44
        wc = 0.4
        ws = 0.16
      }
      let score =
        wq * quality +
        wc * economy +
        ws * speed +
        (free && strategy === 'FREE_QUOTA_FIRST' ? 2 : 0) +
        (m.id === +cfg.prefer ? 0.12 : 0) +
        (cfg.priority === 'high' ? 0.15 * quality : 0) -
        (cfg.avoid?.includes(m.id) ? 0.25 : 0) -
        (a.adapter === 'web' ? 5 : 0)
      candidates.push({
        m,
        a,
        score,
        cost,
        max,
        input,
        reason: [
          skill,
          tag ? '能力匹配' : '通用',
          m.quality + ' 分',
          free
            ? '可用免费额度'
            : cost == null
              ? '价格未知'
              : '预计上限 ' + cost.toFixed(6) + ' ' + p.currency,
          '成功 ' + m.ok + '/' + (m.failed + m.ok),
          Math.round(m.latency || 0) + 'ms',
        ].join(' · '),
      })
    }
    return { candidates: candidates.sort((a, b) => b.score - a.score), excluded }
  }
  async function route(project, t, prompt, cfg, signal) {
    let { candidates, excluded } = rank(project, t, prompt, cfg)
    if (excluded.length) event('筛选', excluded.join('，'), t.id)
    let last = '没有满足条件的模型，请检查连接、自动调度、能力、角色绑定和预算'
    let cacheId = (m, max) =>
      'prompt:' +
      require('crypto')
        .createHash('sha256')
        .update(JSON.stringify([m.id, prompt, max]))
        .digest('hex')
    if (cfg.reuse && !cfg.tools && !cfg.context && candidates.length) {
      let first = candidates[0]
      let hit = candidates.findIndex(
        (x) =>
          x.m.quality >= first.m.quality &&
          first.score - x.score <= 0.03 &&
          one(
            "select 1 from cache where project_id=? and key=? and json_extract(value,'$.time')>?",
            project.id,
            cacheId(x.m, x.max),
            Date.now() - 86400000
          )
      )
      if (hit > 0) candidates.unshift(...candidates.splice(hit, 1))
    }
    for (let { m, a, max, input, cost, reason } of candidates.slice(0, 6)) {
      signal.throwIfAborted()
      if (account(a.id).cooldown > Date.now()) continue
      let cacheKey = cacheId(m, max)
      let canReuse =
        cfg.reuse &&
        !cfg.tools &&
        !cfg.context &&
        ['openai', 'anthropic', 'gemini', 'local', 'trained'].includes(a.adapter)
      if (canReuse) {
        let old = one('select value from cache where project_id=? and key=?', project.id, cacheKey)
        let hit = old && JSON.parse(old.value)
        if (hit && Date.now() - hit.time < 86400000) {
          run('update tasks set model_id=? where id=?', m.id, t.id)
          event('复用', m.name + ' · 项目缓存命中，本次未请求服务商', t.id)
          return { model: m.id, text: hit.text, permissions: a.permissions }
        }
      }
      let start = Date.now()
      held.set(t.id, { project: project.id, cost: cost || 0, tokens: input + max })
      run('update tasks set model_id=?,attempts=attempts+1 where id=?', m.id, t.id)
      event('调度', m.name + ' · ' + reason, t.id)
      try {
        let r
        for (let i = 0; i < 2; i++)
          try {
            r = await ctx.call(a, prompt, m.name, max, signal)
            break
          } catch (e) {
            if (signal.aborted || i || ['cli', 'web', 'http'].includes(a.adapter)) throw e
            if (/context length|context_length|上下文超限/i.test(e.message)) {
              prompt = prompt.slice(0, Math.ceil(prompt.length * 0.6))
              event('压缩', '缩短上下文后重试', t.id)
            } else if (!/ENOTFOUND|ECONNREFUSED|EAI_AGAIN/.test(e.cause?.code || '')) throw e
          }
        ctx.record(m, r, {
          project: project.id,
          agent: t.agent_id,
          task: t.id,
          elapsed: Date.now() - start,
          saved: cfg.saved,
        })
        if (!r.text?.trim()) throw Error('模型未返回文本')
        if (canReuse)
          run(
            'insert or replace into cache values(?,?,?)',
            project.id,
            cacheKey,
            JSON.stringify({ text: scrub(r.text), time: Date.now() })
          )
        return { text: scrub(r.text), model: m.id, permissions: a.permissions }
      } catch (e) {
        if (signal.aborted || /拒绝|取消|验证/.test(e.message)) throw e
        last = scrub(e.message)
        let low = /402|insufficient|quota|余额/.test(last)
        run('update provider_models set failed=failed+1 where id=?', m.id)
        run(
          'update provider_accounts set cooldown=?,error=? where id=?',
          Date.now() + (low ? 3600 : /429/.test(last) ? 60 : 15) * 1000,
          last,
          a.id
        )
        event('切换', m.name + ' · ' + last, t.id)
        if (['cli', 'web', 'http'].includes(a.adapter)) break
      } finally {
        held.delete(t.id)
      }
    }
    throw Error(last)
  }
  ctx.api.preview = ({ project, goal, strategy, model, output }) => {
    let p = one('select * from projects where id=?', project)
    if (!p) throw Error('未选择项目')
    let { candidates, excluded } = rank(p, { agent_id: 4 }, goal, { strategy, model, output })
    return {
      candidates: candidates
        .slice(0, 8)
        .map((x) => ({ name: x.a.name + ' / ' + x.m.name, reason: x.reason, score: x.score })),
      excluded,
    }
  }
  Object.assign(ctx, { rank, route })
}
module.exports = setup
