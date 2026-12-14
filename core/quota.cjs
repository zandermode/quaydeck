const { json } = require('./connect.cjs'),
  { scrub } = require('./store.cjs')
function setup(ctx) {
  const { api, s, secret, account } = ctx,
    { one, all, run, event } = s
  function snapshot({
    id,
    type,
    unit,
    total = null,
    remaining,
    reset = null,
    expire = null,
    claim = null,
    time = Date.now(),
    source = 'MANUAL',
    free = false,
  }) {
    if (!Number.isFinite(remaining) || remaining < 0 || (total != null && remaining > total))
      throw Error('额度无效')
    if (
      one(
        'select 1 from quota_snapshots where account_id=? and credit_type=? and last_verified_at=? and source=?',
        id,
        type,
        time,
        source
      )
    )
      return
    run(
      'insert into quota_snapshots values(NULL,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      type,
      unit,
      total,
      total == null ? null : total - remaining,
      remaining,
      reset,
      expire,
      claim,
      time,
      source,
      source === 'MANUAL' ? 'user' : source === 'DERIVED' ? 'calculated' : 'reported',
      +free
    )
  }
  function current() {
    return all(
      'select * from quota_snapshots where id in (select max(id) from quota_snapshots group by account_id,credit_type)'
    ).map((q) => {
      q.state =
        q.expire_time && q.expire_time <= Date.now()
          ? '已过期'
          : q.reset_time && q.reset_time <= Date.now()
            ? '等待刷新'
            : Date.now() - q.last_verified_at > 86400000
              ? '需要重新验证'
              : q.remaining_quota <= 0
                ? '已耗尽'
                : q.expire_time && q.expire_time - Date.now() < 86400000
                  ? '即将过期'
                  : q.remaining_quota <= q.total_quota * 0.1
                    ? '即将耗尽'
                    : '充足'
      return q
    })
  }
  function debit(id, tokens, cost, currency) {
    for (let q of current().filter((x) => x.account_id === id)) {
      let n = q.unit === '请求' ? 1 : q.unit === 'Token' ? tokens : q.unit === currency ? cost : null
      if (n != null)
        snapshot({
          id,
          type: q.credit_type,
          unit: q.unit,
          total: q.total_quota,
          remaining: Math.max(0, q.remaining_quota - n),
          free: q.free,
          reset: q.reset_time,
          expire: q.expire_time,
          source: 'DERIVED',
          time: Date.now(),
        })
    }
  }
  function rule(a) {
    let c = a.config
    if (a.adapter === 'newapi')
      return {
        balance: '/api/user/self',
        value: 'data.quota',
        status: '/api/user/checkin',
        enabled: 'data.enabled',
        done: 'data.stats.checked_in_today',
        post: '/api/user/checkin',
        award: 'data.quota_awarded',
        unit: '积分',
        type: '账户余额',
      }
    return c.claim
  }
  const read = (o, k) => k?.split('.').reduce((v, x) => v?.[x], o)
  async function query(id, submit = false) {
    let a = account(id),
      r = rule(a)
    if (!r) throw Error('未配置官方额度规则')
    async function ask(p, post = false) {
      let target = a.url + p
      if (urlCheck(target).origin !== urlCheck(a.url).origin || !p.startsWith('/'))
        throw Error('只允许同源接口')
      let headers = a.adapter === 'newapi' ? { 'New-Api-User': String(a.config.userId) } : {}
      if (a.adapter === 'newapi' && !secret(id) && ctx.sessionRequest)
        return ctx.sessionRequest(a.id, target, post, headers)
      return json(target, secret(id), post ? {} : null, null, headers)
    }
    const { urlCheck } = require('./connect.cjs')
    if (submit) {
      let result = await ask(r.post, true)
      return read(result, r.award)
    }
    let b = read(await ask(r.balance), r.value),
      state = r.status ? await ask(r.status) : null,
      done = read(state, r.done),
      enabled = read(state, r.enabled)
    let claim = enabled === true && done === false ? '可领取' : done === true ? '已签到' : '未知'
    snapshot({
      id,
      type: r.type || '账户余额',
      remaining: b,
      unit: r.unit || '积分',
      claim,
      source: 'OFFICIAL_API',
      free: !!r.free,
    })
    event('额度', a.name + ' · ' + claim)
    return { b, claim, done }
  }
  const busy = new Set()
  async function claim({ id }) {
    if (busy.has(id)) throw Error('正在核实')
    busy.add(id)
    let day = new Date().toLocaleDateString('sv-SE'),
      result = '失败',
      detail = '',
      delta = null,
      before = null
    try {
      let prior = one('select * from credit_claim_records where account_id=? and day=?', id, day)
      if (prior && prior.result !== '失败') return prior.result
      let pre = await query(id)
      before = pre.b
      if (pre.claim !== '可领取') throw Error('无可领取活动或已领取')
      result = '待核实'
      run(
        "insert or replace into credit_claim_records values(NULL,?,?,NULL,?,'提交中',?,?)",
        id,
        Date.now(),
        result,
        before,
        day
      )
      let award = await query(id, true),
        after = await query(id)
      if (after.done === true && award > 0 && Math.abs(after.b - before - award) < 1e-7) {
        result = '已到账'
        delta = award
        detail = '签到记录与余额增量一致'
      } else detail = '奖励、签到和余额未能同时核实，请人工检查'
    } catch (e) {
      detail = scrub(e.message) + '，如需验证请手动登录平台'
    } finally {
      busy.delete(id)
    }
    run(
      'insert or replace into credit_claim_records values(NULL,?,?,?,?,?,?,?)',
      id,
      Date.now(),
      delta,
      result,
      detail,
      before,
      day
    )
    event('领取', account(id).name + ' · ' + result + ' ' + detail)
    return result
  }
  async function sync(auto = false) {
    for (let row of all('select id from provider_accounts')) {
      let a = account(row.id)
      if (!rule(a)) continue
      try {
        let q = await query(a.id)
        if (q.claim === '可领取' && (!auto || a.config.autoClaim)) await claim({ id: a.id })
      } catch (e) {
        event('额度', a.name + ' ' + e.message)
      }
    }
  }
  Object.assign(ctx, { snapshot, current, debit })
  Object.assign(api, {
    quota: (p) => {
      snapshot({ ...p, source: 'MANUAL', time: Date.now() })
      event('额度', account(p.id).name + ' 手工记录')
    },
    verify: ({ id }) => query(id),
    claim,
    batch: () => sync(false),
    current,
  })
  if (ctx.app) {
    let check = () => sync(true).catch(() => {})
    setTimeout(check, 5000)
    setInterval(check, 3600000)
  }
}
module.exports = setup
