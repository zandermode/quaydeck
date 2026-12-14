import {
  Box,
  Bot,
  Layers3,
  Coins,
  Folder,
  FileText,
  Plus,
  ChevronRight,
  Terminal,
  Globe,
  Code2,
  Cloud,
  Database,
  ArrowUpRight,
} from 'lucide-react'
import { fmt, time, Panel, Chart, Empty, Table, Status, money, today, quotaText, tightest } from './base'
export function Assets({ c, short = false, items }: any) {
  let { d, show, adapter, quotas } = c,
    arr = items || d.provider_accounts
  return arr.length ? (
    <div className={short ? 'assets short' : 'assets'}>
      {arr.map((a: any) => {
        let k = adapter(a),
          Icon = ({ cli: Terminal, ide: Code2, web: Globe, local: Database } as any)[k] || Cloud,
          qs = quotas.filter((q: any) => q.account_id === a.id)
        return (
          <button className="asset" key={a.id} onClick={() => show('account', a)}>
            <span className={'avatar ' + k}>
              <Icon />
            </span>
            <div>
              <strong>{a.name}</strong>
              <small>
                {k.toUpperCase()} · {d.provider_models.filter((m: any) => m.account_id === a.id).length}{' '}
                个模型 / 工具
              </small>
              <small>额度　{qs.length ? quotaText([tightest(qs)]) : '未知'}</small>
            </div>
            <Status s={a.status} />
            <ChevronRight />
          </button>
        )
      })}
    </div>
  ) : (
    <Empty icon={Box}>尚未添加工具</Empty>
  )
}
export function Projects({ c, short = false }: any) {
  let { d, show } = c
  return (
    <Panel
      title="项目"
      extra={
        <button className="outline" onClick={() => show('project')}>
          <Plus />
          新建项目
        </button>
      }
    >
      {d.projects.length ? (
        <div className={short ? 'short' : ''}>
          {d.projects.map((p: any) => (
            <button className="asset" key={p.id} onClick={() => show('detail', p)}>
              <Folder />
              <div>
                <strong>{p.name}</strong>
                <small>{p.root}</small>
              </div>
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <Empty icon={Folder}>
          <b>暂无项目</b>创建项目以管理任务、Agent 和工作流
        </Empty>
      )}
    </Panel>
  )
}
export function Activity({ c, short = false }: any) {
  return (
    <Panel
      title={short ? '实时活动' : '事件回放'}
      extra={
        short ? (
          <button className="bare" onClick={() => c.go(10)}>
            全部记录 <ArrowUpRight />
          </button>
        ) : null
      }
    >
      <div className={short ? 'logs short' : 'logs'}>
        {c.d.system_events.slice(0, short ? 15 : 500).map((e: any) => (
          <div key={e.id}>
            <time>{short ? time(e.time).split(' ').at(-1) : time(e.time)}</time>
            <em>{e.kind}</em>
            <span>
              {e.task_id ? '#' + e.task_id + ' · ' : ''}
              {e.message}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
export function Dashboard({ c }: any) {
  let { d, day, usage, go, quotas } = c,
    t = day.total,
    u = usage.total,
    online = d.provider_accounts.filter((a: any) => a.status === '已连接').length,
    running = d.execution_runs.filter((r: any) => r.status === '运行'),
    active = d.tasks.filter((r: any) => r.status === '执行中'),
    done = d.tasks.filter((r: any) => r.status === '完成').length,
    failed = d.tasks.filter((r: any) => r.status === '失败').length
  let free: Record<string, number> = {},
    q = quotas.filter((x: any) => ['充足', '即将耗尽', '即将过期'].includes(x.state))
  q.filter((x: any) => x.free).forEach((x: any) => (free[x.unit] = (free[x.unit] || 0) + x.remaining_quota))
  let cards = [
    [Box, 'AI 工具', d.provider_accounts.length, online + ' 已连接', 1],
    [Bot, '运行中 Agent', active.length, running.length + ' 个任务运行中', 6],
    [
      Layers3,
      '今日 Token',
      t.i == null ? '—' : fmt(t.i + t.o),
      '输入 ' + fmt(t.i) + ' · 输出 ' + fmt(t.o),
      2,
    ],
    [Coins, '今日费用', money(day), t.calls == null ? '调用次数未知' : fmt(t.calls) + ' 次调度与直接调用', 2],
  ]
  return (
    <>
      <div className="metrics">
        {cards.map(([Icon, label, n, sub, id]: any) => (
          <button key={label} onClick={() => go(id)}>
            <Icon />
            <div>
              <span>{label}</span>
              <strong>{n}</strong>
              <small>{sub}</small>
            </div>
          </button>
        ))}
      </div>
      {active.length > 0 && (
        <Panel title="实时协作">
          <Table
            cols={['项目', 'Agent', '当前步骤', '执行模型', '状态', '操作']}
            rows={active.map((t: any) => {
              let r = d.execution_runs.find((r: any) => r.id === t.run_id)
              return [
                d.projects.find((p: any) => p.id === r?.project_id)?.name,
                c.agent(t.agent_id),
                t.name,
                c.model(t.model_id),
                <Status s={t.status} />,
                r && <button onClick={() => c.show('run', r)}>查看与接管</button>,
              ]
            })}
          />
        </Panel>
      )}
      <div className="split">
        <Panel
          title="Token 用量趋势"
          extra={
            <button className="bare" onClick={() => go(2)}>
              历史累计 <b className="lime">{u.i == null ? '—' : fmt(u.i + u.o)}</b>
              <ArrowUpRight />
            </button>
          }
        >
          <Chart data={day} />
        </Panel>
        <Panel
          title="AI 资产状态"
          extra={
            <button className="bare" onClick={() => go(1)}>
              全部 {d.provider_accounts.length} <ChevronRight />
            </button>
          }
        >
          <Assets c={c} short />
        </Panel>
      </div>
      <div className="split lower">
        <Activity c={c} short />
        <Projects c={c} short />
      </div>
      <Panel title="运行概览">
        <Table
          cols={[
            '免费余额',
            '有额度工具',
            '今日到账',
            '执行项目',
            '运行工作流',
            '步骤成功率',
            '输入缓存占比',
          ]}
          rows={[
            [
              Object.entries(free)
                .map(([k, v]) => fmt(v) + ' ' + k)
                .join(' / ') || '—',
              new Set(q.map((x: any) => x.account_id)).size,
              fmt(
                d.credit_claim_records
                  .filter((x: any) => x.time >= today() && x.result === '已到账')
                  .reduce((a: number, x: any) => a + x.amount, 0)
              ),
              new Set(running.map((x: any) => x.project_id)).size,
              running.filter((x: any) => x.workflow_id).length,
              done + failed ? ((100 * done) / (done + failed)).toFixed(1) + '%' : '—',
              u.i && u.c != null ? ((100 * u.c) / u.i).toFixed(1) + '%' : '—',
            ],
          ]}
        />
      </Panel>
    </>
  )
}
