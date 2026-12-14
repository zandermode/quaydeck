import { useState } from 'react'
import { X, FolderOpen, Search, ChevronRight, Layers3, Plus, Check, RefreshCw } from 'lucide-react'
export type Any = Record<string, any>
export const call = (k: string, p?: any) => (window as any).center.call(k, p)
export const fmt = (n: any) =>
  n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 })
export const time = (t: number) => (t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '—')
export const today = () => new Date().setHours(0, 0, 0, 0)
export const clock = (t: number) =>
  new Date(t).toLocaleString('zh-CN', {
    hour12: false,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const span = (m: number) => (m % 1440 ? (m % 60 ? m + ' 分钟' : m / 60 + ' 小时') : m / 1440 + ' 天')
export const quotaText = (qs: any[]) =>
  qs
    .map(
      (q) =>
        q.credit_type.replace(/(\d+) 分钟/, (_, m) => span(+m)) +
        ' 剩余 ' +
        fmt(q.remaining_quota) +
        q.unit +
        (q.reset_time ? ' · ' + clock(q.reset_time) + ' 刷新' : '')
    )
    .join(' / ')
export const tightest = (qs: any[]) =>
  [...qs].sort(
    (a, b) =>
      a.remaining_quota / (a.total_quota || a.remaining_quota || 1) -
      b.remaining_quota / (b.total_quota || b.remaining_quota || 1)
  )[0]
export const options = (items: any[]) =>
  items.map((v) => (
    <option key={v.id ?? v} value={v.id ?? v}>
      {v.name ?? v}
    </option>
  ))
export function Panel({ title, extra, children, cls = '' }: any) {
  return (
    <section className={cls}>
      <header>
        <h3>{title}</h3>
        {extra}
      </header>
      {children}
    </section>
  )
}
export function Empty({ children, icon: Icon = Layers3 }: any) {
  return (
    <div className="empty">
      <Icon size={34} />
      {children}
    </div>
  )
}
export function Table({ cols, rows }: any) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {cols.map((x: any, i: number) => (
              <th key={i}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r: any, i: number) => (
            <tr key={i}>
              {r.map((c: any, j: number) => (
                <td key={j}>{c ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>暂无记录</Empty>
  )
}
export function Status({ s }: any) {
  return (
    <span
      className={
        'status ' +
        (['已连接', '运行', '完成', '已到账', '充足', '可领取'].includes(s)
          ? 'good'
          : ['异常', '失败', '已耗尽', '暂停', '需核实'].includes(s)
            ? 'bad'
            : '')
      }
    >
      <i />
      {s}
    </span>
  )
}
export function Field({
  label,
  k,
  type = 'text',
  value = '',
  list,
  required,
  placeholder,
  children,
  step,
  ...rest
}: any) {
  let prop = { name: k, defaultValue: value ?? '', required, placeholder, ...rest }
  return (
    <label>
      {label}
      {children ??
        (type === 'area' ? (
          <textarea rows={4} {...prop} />
        ) : list ? (
          <select {...prop}>{options(list)}</select>
        ) : (
          <input type={type} step={step || 'any'} {...prop} />
        ))}
    </label>
  )
}
export function CheckBox({ k, label, value = false }: any) {
  return (
    <label className="check">
      <input type="checkbox" name={k} defaultChecked={!!value} />
      {label}
    </label>
  )
}
export function Form({ on, children, submit = '保存' }: any) {
  let [busy, set] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        let data = Object.fromEntries(new FormData(e.currentTarget))
        set(true)
        try {
          await on(data)
        } catch (e) {
          window.dispatchEvent(new CustomEvent('notice', { detail: String(e) }))
        } finally {
          set(false)
        }
      }}
    >
      {children}
      <footer>
        <button className="primary" disabled={busy}>
          {busy ? '处理中…' : submit}
        </button>
      </footer>
    </form>
  )
}
export function Pick({ file = false, k = 'root', label = '项目文件夹' }: any) {
  let [v, set] = useState('')
  return (
    <label>
      {label}
      <div className="row">
        <input value={v} readOnly name={k} placeholder={file ? '选择可执行文件' : '选择本地目录'} />
        <button type="button" onClick={async () => set((await call('pick', { file })) || v)}>
          <FolderOpen />
          {file ? '选择程序' : '选择文件夹'}
        </button>
      </div>
    </label>
  )
}
export const strategies = [
  'BALANCED',
  'QUALITY_FIRST',
  'COST_FIRST',
  'SPEED_FIRST',
  'FREE_QUOTA_FIRST',
  'MANUAL',
  'CUSTOM',
]
export function Chart({ data, days = 1, end }: any) {
  let series = data?.series || [],
    points = Array.from({ length: days === 1 ? 24 : days }, (_, i) => {
      let d = end ? new Date(end + 'T00:00:00') : new Date(today())
      d.setDate(d.getDate() + i + 1 - days)
      let t = days === 1 ? String(i).padStart(2, '0') : d.toLocaleDateString('sv-SE')
      return { t, ...series.find((v: any) => v.t === t) }
    })
  let mx = Math.max(1, ...points.flatMap((p) => [p.i || 0, p.o || 0])),
    max = mx <= 1 ? 1 : Math.ceil(mx / 4) * 4
  let [sel, set] = useState(-1)
  return (
    <div className="chart">
      <div className="legend">
        <span>输入 Token</span>
        <span>输出 Token</span>
      </div>
      <div
        className="plot"
        onMouseMove={(e) => {
          let b = e.currentTarget.getBoundingClientRect()
          set(Math.round(((e.clientX - b.x) / b.width) * (points.length - 1)))
        }}
        onMouseLeave={() => set(-1)}
      >
        {[0, 1, 2, 3, 4].map((x) => (
          <div key={x} className="gridline" style={{ top: x * 25 + '%' }}>
            <span>
              {Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(
                (max * (4 - x)) / 4
              )}
            </span>
          </div>
        ))}
        <svg viewBox="0 0 1000 180" preserveAspectRatio="none">
          {['i', 'o'].map((k, j) => {
            let pts = points.map((x, i) => [
              (i * 1000) / (points.length - 1),
              180 - (178 * (x[k] || 0)) / max,
            ])
            let col = j ? 'var(--second)' : 'var(--lime)'
            return (
              data?.total[k] != null && (
                <g key={k}>
                  <defs>
                    <linearGradient id={'fade' + j} x1="0" x2="0" y1="0" y2="1">
                      <stop stopColor={col} stopOpacity=".2" />
                      <stop offset="100%" stopColor={col} stopOpacity=".01" />
                    </linearGradient>
                  </defs>
                  <polygon points={'0,180 ' + pts.join(' ') + ' 1000,180'} fill={'url(#fade' + j + ')'} />
                  <polyline
                    fill="none"
                    stroke={col}
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    points={pts.join(' ')}
                  />
                </g>
              )
            )
          })}
        </svg>
        {points.map(
          (p, i) =>
            i % Math.ceil(points.length / 10) === 0 && (
              <span className="tick" style={{ left: (100 * i) / (points.length - 1) + '%' }} key={i}>
                {days === 1 ? p.t + ':00' : p.t.slice(5)}
              </span>
            )
        )}
        {points[sel] && (
          <div className="tip" style={{ left: Math.min(72, (sel * 100) / (points.length - 1)) + '%' }}>
            {points[sel].t} · 输入 {fmt(points[sel].i)}
            <br />
            输出 {fmt(points[sel].o)}
          </div>
        )}
      </div>
    </div>
  )
}
export function money(u: any) {
  return (
    u?.money
      .filter((x: any) => x.currency)
      .map(
        (x: any) =>
          x.currency + ' ' + (x.estimated != null ? '≈ ' : '') + fmt((x.estimated || 0) + (x.actual || 0))
      )
      .join(' / ') || '—'
  )
}
