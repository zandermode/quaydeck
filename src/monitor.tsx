import { useEffect, useState } from 'react'
import {
  call,
  fmt,
  time,
  Panel,
  Chart,
  Table,
  Form,
  Field,
  CheckBox,
  Status,
  options,
  today,
  money,
} from './base'
export function Monitor({ c }: any) {
  let { d, model, account, run, usage } = c,
    [days, setDays] = useState(7),
    [f, set] = useState<any>({}),
    [u, load] = useState<any>()
  useEffect(() => {
    let active = true
    call('usage', {
      ...f,
      start: f.from ? new Date(f.from + 'T00:00:00').getTime() : days ? today() - (days - 1) * 86400000 : 0,
      end: f.to ? new Date(f.to + 'T00:00:00').getTime() + 86400000 : undefined,
      hour: days === 1 && !f.from,
    }).then((x) => active && load(x))
    return () => {
      active = false
    }
  }, [f, days, usage])
  if (!u) return null
  let t = u.total,
    a = usage.total
  let fields = [
    ['provider_id', '平台', d.providers],
    ['account_id', '账户', d.provider_accounts],
    ['model_id', '模型', d.provider_models],
    ['project_id', '项目', d.projects],
    ['agent_id', '角色', d.agents],
    ['task_id', '步骤', d.tasks],
    [
      'usage_source',
      '来源',
      ['OFFICIAL_API', 'CLI_USAGE', 'LOCAL_TELEMETRY', 'BROWSER_USAGE', 'ESTIMATED', 'UNKNOWN'],
    ],
  ]
  return (
    <>
      <Panel
        title={'历史累计 Token　' + (a.i == null ? '—' : fmt(a.i + a.o))}
        extra={
          <button onClick={() => run('telemetry', {}, (n: any) => c.notify('已导入 ' + n + ' 条增量记录'))}>
            同步本机用量
          </button>
        }
      >
        <div className="pad">
          <p>
            同步 Codex 与
            OpenCode，仅汇总已采集输入与输出。缓存和推理是子项。外部会话增量不计作平台调用，缺失用量{' '}
            {a.missing} 条。
          </p>
          <div className="row wrap">
            {fields.map(([k, label, list]: any) => (
              <select key={k} value={f[k] || ''} onChange={(e) => set({ ...f, [k]: e.target.value })}>
                <option value="">全部{label}</option>
                {options(list)}
              </select>
            ))}
            {['from', 'to'].map((k) => (
              <input
                key={k}
                type="date"
                value={f[k] || ''}
                onChange={(e) => set({ ...f, [k]: e.target.value })}
              />
            ))}
            <button onClick={() => set({})}>重置筛选</button>
          </div>
        </div>
        <Table
          cols={['区间 Token', '输入', '输出', '缓存', '推理', '音频', '图像', '调用', '未知用量', '费用']}
          rows={[
            [
              t.i == null ? '—' : fmt(t.i + t.o),
              ...[t.i, t.o, t.c, t.z, t.audio, t.image, t.calls, t.missing].map(fmt),
              money(u),
            ],
          ]}
        />
      </Panel>
      <Panel
        title="用量趋势"
        extra={
          <div className="row">
            {[1, 7, 30, 0].map((x) => (
              <button
                key={x}
                className={days === x ? 'outline' : ''}
                onClick={() => {
                  setDays(x)
                  set({ ...f, from: '', to: '' })
                }}
              >
                {x ? x + ' 天' : '全部'}
              </button>
            ))}
          </div>
        }
      >
        <Chart
          data={u}
          end={f.to || (f.from || !days ? u.series.at(-1)?.t : undefined)}
          days={
            f.from || !days
              ? Math.max(
                  2,
                  Math.min(
                    366,
                    1 +
                      Math.round(
                        (new Date(u.series.at(-1)?.t || Date.now()).getTime() -
                          new Date(u.series[0]?.t || Date.now()).getTime()) /
                          86400000
                      )
                  )
                )
              : days
          }
        />
      </Panel>
      <Panel title="费用核算">
        <Table
          cols={['币种', '实际金额', '按价格表估算', '无价格记录']}
          rows={u.money.map((m: any) => [m.currency, fmt(m.actual), fmt(m.estimated), m.missing])}
        />
      </Panel>
      <Panel title="模型汇总">
        <Table
          cols={['模型', '来源', '输入', '输出', '缓存', '调用次数', '压缩节省估算']}
          rows={u.byModel.map((x: any) => [
            model(x.model_id),
            x.usage_source,
            fmt(x.i),
            fmt(x.o),
            fmt(x.c),
            fmt(x.calls),
            fmt(x.saved),
          ])}
        />
      </Panel>
      <Panel title="用量流水 · 最近 200 条">
        <Table
          cols={['时间', '账户', '模型', '步骤', '输入', '输出', '来源', '置信度']}
          rows={u.rows.map((r: any) => [
            time(r.timestamp),
            account(r.account_id),
            model(r.model_id),
            r.task_id,
            fmt(r.input_tokens),
            fmt(r.output_tokens),
            r.usage_source,
            r.confidence_level,
          ])}
        />
      </Panel>
    </>
  )
}
export function Quota({ c }: any) {
  let { d, run, account, show, quotas } = c
  return (
    <>
      <Panel
        title="额度与订阅"
        extra={
          <div className="row">
            <button onClick={() => show('quota')}>记录额度</button>
            <button onClick={() => run('batch', {})}>批量核验并领取</button>
          </div>
        }
      >
        <Table
          cols={['账户', '类型', '剩余 / 总量', '状态', '刷新 / 到期', '来源', '最近核验', '领取']}
          rows={quotas.map((q: any) => [
            account(q.account_id),
            q.credit_type + (q.free ? ' · 免费' : ''),
            fmt(q.remaining_quota) + ' / ' + fmt(q.total_quota) + ' ' + q.unit,
            <Status s={q.state} />,
            time(q.reset_time || q.expire_time),
            q.source,
            time(q.last_verified_at),
            q.claim_status === '可领取' ? (
              <button onClick={() => run('claim', { id: q.account_id })}>领取</button>
            ) : (
              q.claim_status
            ),
          ])}
        />
      </Panel>
      <Panel title="领取日历">
        <div className="calendar">
          {Array.from({ length: 14 }, (_, i) => {
            let date = new Date(today() - (13 - i) * 86400000),
              arr = d.credit_claim_records.filter(
                (r: any) => new Date(r.time).toDateString() === date.toDateString()
              )
            return (
              <div key={i}>
                <small>
                  {date.getMonth() + 1}/{date.getDate()}
                </small>
                <strong>
                  {arr.length ? arr.filter((r: any) => r.result === '已到账').length + ' 笔' : '—'}
                </strong>
              </div>
            )
          })}
        </div>
        <p className="pad">
          支持 New API
          签到与同源自定义规则。每小时检查一次，只有已开启自动领取的账户会提交。待核实的记录请登录平台确认。
        </p>
      </Panel>
      <Panel title="领取记录">
        <Table
          cols={['时间', '账户', '到账', '结果', '核验说明']}
          rows={d.credit_claim_records.map((x: any) => [
            time(x.time),
            account(x.account_id),
            x.amount,
            x.result,
            x.detail,
          ])}
        />
      </Panel>
    </>
  )
}
export function QuotaForm({ c }: any) {
  return (
    <Form
      on={(f: any) =>
        c.save('quota', {
          ...f,
          id: +f.id,
          total: f.total ? +f.total : null,
          remaining: +f.remaining,
          free: !!f.free,
          reset: Date.parse(f.reset) || null,
          expire: Date.parse(f.expire) || null,
        })
      }
    >
      <Field label="平台账户" k="id" list={c.d.provider_accounts} required />
      <div className="two">
        <Field
          k="type"
          label="额度类别"
          list={[
            '免费 Token',
            '免费请求',
            '签到积分',
            '每月额度',
            '注册奖励',
            '活动积分',
            '订阅',
            'API 余额',
            '试用',
            '限时赠送',
          ]}
        />
        <Field k="unit" label="单位" list={['Token', '请求', '积分', '%', 'USD', 'CNY']} />
        <Field k="total" label="总额（可留空）" type="number" min={0} />
        <Field k="remaining" label="剩余" type="number" min={0} required />
        <Field k="reset" type="datetime-local" label="刷新时间" />
        <Field k="expire" type="datetime-local" label="到期时间" />
      </div>
      <CheckBox k="free" label="属于可用免费额度" />
    </Form>
  )
}
