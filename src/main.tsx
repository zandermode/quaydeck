import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Layers,
  Search,
  Folder,
  Plus,
  RefreshCw,
  X,
  ArrowRight,
  ShieldCheck,
  FolderOpen,
  Puzzle,
  MonitorCog,
  Database,
  Keyboard,
  ChevronRight,
} from 'lucide-react'
import { icons, pages } from './nav'
import { call, fmt, time, today, options, Panel, Table, Status, Empty } from './base'
import { Dashboard, Assets, Projects, Activity } from './dashboard'
import { Monitor, Quota, QuotaForm } from './monitor'
import { Add, Account, Model } from './accounts'
import { ProjectForm, Launch, Detail, Runs, RunDetail, Agents, Bind } from './jobs'
import { Flows } from './flows'
import { Training } from './training'
import './style.css'
import './themes.css'
import { Themes } from './themes'
function App() {
  let [page, go] = useState(0),
    [pid, select] = useState(0),
    [data, load] = useState<any>(),
    [modal, open] = useState<any>(),
    [msg, note] = useState(''),
    [search, query] = useState(''),
    [working, busy] = useState(0)
  let input = useRef<HTMLInputElement>(null),
    seq = useRef(0)
  const notify = (msg: any) =>
    note(String(msg).replace(/^Error: Error invoking remote method 'center': Error: /, ''))
  async function refresh() {
    let id = ++seq.current
    try {
      let [d, usage, day, quotas] = await Promise.all([
        call('state'),
        call('usage'),
        call('usage', { start: today(), hour: true }),
        call('current'),
      ])
      if (id === seq.current) load({ d, usage, day, quotas })
    } catch (e) {
      notify(e)
    }
  }
  useEffect(() => {
    refresh()
    let off = (window as any).center.listen(refresh),
      handler = (e: any) => {
        if (e.key === 'Escape') {
          open(null)
          query('')
        }
        if (e.ctrlKey && e.key === 'k') {
          e.preventDefault()
          input.current?.focus()
        }
        if (e.ctrlKey && e.key === 'n') {
          e.preventDefault()
          open(['launch'])
        }
      },
      notice = (e: any) => notify(e.detail)
    window.addEventListener('keydown', handler)
    window.addEventListener('notice', notice)
    let tick = setInterval(refresh, 60000)
    return () => {
      off()
      clearInterval(tick)
      window.removeEventListener('keydown', handler)
      window.removeEventListener('notice', notice)
    }
  }, [])
  useEffect(() => {
    let t = setTimeout(() => note(''), 5500)
    return () => clearTimeout(t)
  }, [msg])
  if (!data) return <p className="pad">{msg || '正在打开本地数据库…'}</p>
  let { d, day, quotas } = data
  let show = (type: string, item?: any) => open([type, item])
  async function run(k: string, p: any = {}, next?: any) {
    busy((x) => x + 1)
    try {
      let x = await call(k, p)
      await refresh()
      next?.(x)
      return x
    } catch (e) {
      notify(e)
    } finally {
      busy((x) => x - 1)
    }
  }
  async function save(k: string, p: any) {
    let x = await call(k, p)
    await refresh()
    open(null)
    notify('已保存')
    return x
  }
  let name = (key: string, id: any) => d[key].find((x: any) => x.id === id)?.name
  let c = {
    ...data,
    go,
    close: () => open(null),
    pid,
    select,
    run,
    show,
    save,
    notify,
    adapter: (a: any) => d.providers.find((p: any) => p.id === a.provider_id)?.adapter,
    account: (id: any) => name('provider_accounts', id),
    model: (id: any) => name('provider_models', id),
    agent: (id: any) => name('agents', id),
    models: d.provider_models.map((m: any) => ({
      ...m,
      name: name('provider_accounts', m.account_id) + ' · ' + m.name,
    })),
  }
  let menu: any = {
    project: ['新建项目', ProjectForm],
    editProject: ['编辑项目', ProjectForm],
    launch: ['新建任务', Launch],
    add: ['添加 AI 工具', Add],
    plugin: ['安装连接器', Add],
    web: ['添加网页 AI', Add],
    model: ['能力与定价', Model],
    account: ['资产详情', Account],
    quota: ['记录额度', QuotaForm],
    detail: ['项目详情', Detail],
    run: ['任务详情', RunDetail],
    bind: ['绑定模型', Bind],
  }
  let [type, item] = modal || [],
    Dialog = menu[type]?.[1]
  let links = [
    ...pages.map((s, i) => [s, () => go(i)]),
    ...d.projects.map((p: any) => [p.name, () => show('detail', p)]),
    ...d.provider_accounts.map((a: any) => [a.name, () => show('account', a)]),
    ...d.execution_runs.map((r: any) => [r.goal, () => show('run', r)]),
    ...d.agents.map((x: any) => [x.name, () => show('bind', x)]),
  ]
  return (
    <>
      <aside>
        <div className="brand">
          <Layers size={34} strokeWidth={2.5} />
          <strong>Quaydeck</strong>
        </div>
        <nav>
          {[0, 1, 2, 3, 4, 5, 6, 7, 12, 8, 9, 10, 11].map((i) => {
            let p = pages[i],
              Icon = icons[i]
            return (
              <button key={i} title={p} className={page === i ? 'active' : ''} onClick={() => go(i)}>
                <Icon />
                <span>
                  {p.replace('AI资', 'AI 资').replace('Token监', 'Token 监').replace('Agent团', 'Agent 团')}
                </span>
                {i === 3 && quotas.some((q: any) => q.claim_status === '可领取') && <i />}
              </button>
            )
          })}
        </nav>
        <div className="foot">
          <Status s="运行" />
          <span>本地服务</span>
          <small>v{d.version}</small>
        </div>
      </aside>
      <main>
        <div className="bar">
          <div className="row">
            <Folder />
            <select
              aria-label="当前项目"
              value={pid}
              onChange={(e) => (e.target.value === 'new' ? show('project') : select(+e.target.value))}
            >
              <option value={0}>全部项目</option>
              {options(d.projects)}
              <option value="new">＋ 新建项目</option>
            </select>
          </div>
          <div className="search">
            <Search />
            <input
              ref={input}
              value={search}
              onChange={(e) => query(e.target.value)}
              placeholder="搜索功能、项目、任务、Agent…"
            />
            <kbd>Ctrl K</kbd>
            {search && (
              <div className="results">
                {links
                  .filter(([s]) => s.toLowerCase().includes(search.toLowerCase()))
                  .slice(0, 10)
                  .map(([s, fn], i) => (
                    <button
                      key={i}
                      onClick={() => {
                        query('')
                        fn()
                      }}
                    >
                      {s}
                    </button>
                  ))}
                <button onClick={() => query('')}>关闭搜索</button>
              </div>
            )}
          </div>
          <span className="topusage">{day.total.i == null ? '—' : fmt(day.total.i + day.total.o)} Token</span>
          <Status s={working ? '处理中' : '运行'} />
          <button className="primary" onClick={() => show('launch')}>
            <Plus />
            新建任务
          </button>
        </div>
        <div className="content" key={page}>
          <div className="heading">
            <h1>
              {pages[page]
                .replace('AI资', 'AI 资')
                .replace('Token监', 'Token 监')
                .replace('Agent团', 'Agent 团')}
            </h1>
            <div className="row">
              {!page && (
                <span className="date">
                  {new Date().toLocaleDateString('zh-CN', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    weekday: 'short',
                  })}
                </span>
              )}
              {page === 1 && (
                <>
                  <button className="primary" onClick={() => run('sync', {}, () => notify('同步完成'))}>
                    同步本机登录
                  </button>
                  <button
                    onClick={() => run('scan', {}, (n: number) => notify('扫描完成，新增 ' + n + ' 个工具'))}
                  >
                    扫描本机
                  </button>
                  <button className="outline" onClick={() => show('add')}>
                    添加 AI
                  </button>
                </>
              )}
              <button className="bare" onClick={() => refresh().then(() => notify('已刷新'))}>
                <RefreshCw />
                刷新
              </button>
            </div>
          </div>
          {page === 0 ? (
            <Dashboard c={c} />
          ) : page === 1 ? (
            <Panel title="全部工具" extra={<span>{d.provider_accounts.length} 个账户与实例</span>}>
              <Assets c={c} />
            </Panel>
          ) : page === 2 ? (
            <Monitor c={c} />
          ) : page === 3 ? (
            <Quota c={c} />
          ) : page === 4 ? (
            <Agents c={c} />
          ) : page === 5 ? (
            <Projects c={c} />
          ) : page === 6 ? (
            <Runs c={c} />
          ) : page === 7 ? (
            <Flows c={c} />
          ) : page === 12 ? (
            <Training c={c} />
          ) : page === 8 ? (
            <Panel title="独立浏览器会话" extra={<button onClick={() => show('web')}>添加网页 AI</button>}>
              <p className="pad">
                每个账户使用独立本地会话。点击账户测试连接以打开窗口，登录、上传和验证由你操作。自动输入需要配置选择器和浏览器权限。
              </p>
              <Assets c={c} items={d.provider_accounts.filter((a: any) => c.adapter(a) === 'web')} />
            </Panel>
          ) : page === 9 ? (
            <Panel
              title="本地连接器库"
              extra={<button onClick={() => show('plugin')}>安装自定义连接器</button>}
            >
              <Table
                cols={['名称', '协议', '来源', '']}
                rows={[
                  ...Object.entries(d.catalog).map(([n, x]: any) => [n, x[0], '内置']),
                  ...d.plugin_registry.map((x: any) => [x.id, JSON.parse(x.config).adapter, '本地']),
                ].map((r) => [...r, <button onClick={() => show('add', { preset: r[0] })}>添加账户</button>])}
              />
            </Panel>
          ) : page === 10 ? (
            <>
              <Panel title="工具审计">
                <Table
                  cols={['时间', '步骤', '工具', '状态', '操作', '']}
                  rows={d.execution_logs.map((l: any) => [
                    time(l.time),
                    l.task_id,
                    l.action,
                    l.status,
                    l.detail.slice(0, 100),
                    l.backup && l.status === '完成' ? (
                      <button onClick={() => run('rollback', { id: l.id })}>回滚</button>
                    ) : null,
                  ])}
                />
              </Panel>
              <Activity c={c} />
            </>
          ) : (
            <>
              <Themes />
              <Panel title="本地数据与安全">
                <div className="pad stack">
                  <h3>Quaydeck　v{d.version}</h3>
                  <p>数据目录　{d.dir}</p>
                  <div className="row">
                    <button onClick={() => run('folder')}>
                      <FolderOpen />
                      打开数据目录
                    </button>
                    <button
                      onClick={() => run('telemetry', {}, (n: number) => notify('导入 ' + n + ' 条记录'))}
                    >
                      同步本机用量
                    </button>
                    <button onClick={() => run('update')}>从安装包更新</button>
                  </div>
                  <p>
                    密钥使用 Windows 系统加密。每项文件、命令和网络工具都需单次授权。CLI 和 MCP
                    程序以当前用户身份运行，请只选择可信程序。
                  </p>
                  <p>按 Ctrl K 搜索，Ctrl N 新建任务。退出应用会中止活动任务，下次启动后可核对并恢复。</p>
                  <p>更新时请先退出应用，再运行新版安装包。项目与数据独立于安装目录。</p>
                </div>
              </Panel>
              <Panel title="已授权项目">
                <Table
                  cols={['项目', '目录', '策略', 'Token 预算']}
                  rows={d.projects.map((p: any) => [p.name, p.root, p.strategy, p.tokens || '不限'])}
                />
              </Panel>
            </>
          )}
        </div>
      </main>
      {modal && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open(null)
          }}
        >
          <div className="dialog" role="dialog">
            <header>
              <h3>
                {menu[type][0]}
                {item?.name ? ' · ' + item.name : ''}
              </h3>
              <button aria-label="关闭" className="bare" onClick={() => open(null)}>
                <X />
              </button>
            </header>
            <div className="body stack">
              <Dialog c={c} item={item} plugin={type === 'plugin'} web={type === 'web'} />
            </div>
          </div>
        </div>
      )}
      {msg && (
        <button className="toast" onClick={() => note('')}>
          {msg}
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
