import { useState } from 'react'
import { Panel, Table, Field, options, time } from './base'
let kinds = [
  'Start',
  'LLM',
  'Agent',
  'Router',
  'Condition',
  'Parallel',
  'Merge',
  'Browser',
  'Terminal',
  'HTTP',
  'MCP',
  'File',
  'Read',
  'Git',
  'Search',
  'Human Approval',
  'Train',
  'End',
]
export function Flows({ c }: any) {
  let { d, run, notify } = c,
    [id, edit] = useState(0),
    [name, title] = useState(''),
    [pid, project] = useState(c.pid || d.projects[0]?.id || 0),
    [interval, schedule] = useState(0),
    [nodes, set] = useState<any[]>([]),
    [sel, select] = useState('')
  let current = nodes.find((n) => n.id === sel)
  function change(v: any) {
    set(nodes.map((n) => (n === current ? { ...n, ...v } : n)))
  }
  function add(type: string, x = 24 + (nodes.length % 3) * 200, y = 24 + Math.floor(nodes.length / 3) * 100) {
    let id = String(Date.now()),
      action: any = { type, value: '' }
    if (type === 'Terminal') Object.assign(action, { value: 'node', args: ['--test'] })
    if (type === 'File') Object.assign(action, { path: 'result.md', content: '' })
    if (['MCP', 'Browser'].includes(type)) action.account = 0
    set([
      ...nodes,
      {
        id,
        type,
        x,
        y,
        name: type,
        agent: 1,
        parents: [],
        branches: {},
        raw: JSON.stringify(action, null, 2),
      },
    ])
    select(id)
  }
  function load(f: any, copy = false) {
    edit(copy ? 0 : f.id)
    title(f.name + (copy ? ' 副本' : ''))
    project(f.project_id)
    schedule(copy ? 0 : f.interval / 60000)
    set(d.workflow_nodes.filter((x: any) => x.workflow_id === f.id).map((x: any) => JSON.parse(x.config)))
    select('')
  }
  return (
    <>
      <Panel
        title="工作流"
        extra={
          <button
            onClick={() => {
              set([])
              edit(0)
              title('')
              select('')
              schedule(0)
            }}
          >
            清空编辑区
          </button>
        }
      >
        <Table
          cols={['名称', '下次执行', '操作']}
          rows={d.workflows.map((f: any) => [
            f.name,
            time(f.next),
            <div className="row">
              <button onClick={() => load(f)}>编辑</button>
              <button onClick={() => load(f, true)}>复制</button>
              <button
                onClick={() =>
                  run('flow', { id: f.id }, () => {
                    c.select(f.project_id)
                    c.go(6)
                  })
                }
              >
                运行
              </button>
            </div>,
          ])}
        />
      </Panel>
      <Panel
        title="可视化编辑器"
        extra={
          <button
            className="primary"
            onClick={() => {
              try {
                run(
                  'save',
                  {
                    id,
                    name,
                    project: pid,
                    interval,
                    nodes: nodes.map((n) => ({ ...n, action: JSON.parse(n.raw) })),
                  },
                  (v: number) => {
                    edit(v)
                    notify('工作流已保存')
                  }
                )
              } catch {
                notify('节点 JSON 错误')
              }
            }}
          >
            保存工作流
          </button>
        }
      >
        <div className="pad stack">
          <div className="row">
            <input placeholder="工作流名称 / 目标" value={name} onChange={(e) => title(e.target.value)} />
            <select value={pid} onChange={(e) => project(+e.target.value)}>
              <option value={0}>选择项目</option>
              {options(d.projects)}
            </select>
            <span>间隔分钟</span>
            <input type="number" value={interval} min={0} onChange={(e) => schedule(+e.target.value)} />
          </div>
          <div className="row wrap">
            {kinds.map((k) => (
              <button
                draggable
                key={k}
                onDragStart={(e) => e.dataTransfer.setData('text', k)}
                onClick={() => add(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <p>拖入或点击节点。选择节点后勾选上游来连线。间隔为 0 时只手动运行。</p>
          <div
            className="board"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              let b = e.currentTarget.getBoundingClientRect(),
                k = e.dataTransfer.getData('text'),
                x = Math.max(0, e.clientX - b.left + e.currentTarget.scrollLeft - 56),
                y = Math.max(0, e.clientY - b.top + e.currentTarget.scrollTop - 20)
              if (kinds.includes(k)) add(k, x, y)
              else set(nodes.map((n) => (n.id === k ? { ...n, x, y } : n)))
            }}
          >
            <svg
              width={Math.max(850, ...nodes.map((n) => n.x + 170))}
              height={Math.max(290, ...nodes.map((n) => n.y + 70))}
            >
              {nodes.flatMap((n) =>
                n.parents.map((id: string) => {
                  let a = nodes.find((x) => x.id === id)
                  return (
                    a && (
                      <path
                        key={id + n.id}
                        stroke="var(--lime)"
                        fill="none"
                        d={
                          'M' +
                          (a.x + 140) +
                          ' ' +
                          (a.y + 22) +
                          ' C' +
                          (a.x + 200) +
                          ' ' +
                          (a.y + 22) +
                          ' ' +
                          (n.x - 60) +
                          ' ' +
                          (n.y + 22) +
                          ' ' +
                          n.x +
                          ' ' +
                          (n.y + 22)
                        }
                      />
                    )
                  )
                })
              )}
            </svg>
            {nodes.map((n, i) => (
              <button
                draggable
                className={current === n ? 'outline' : ''}
                key={n.id}
                onDragStart={(e) => e.dataTransfer.setData('text', n.id)}
                style={{ left: n.x, top: n.y }}
                onClick={() => select(n.id)}
              >
                {i + 1} · {n.type}
              </button>
            ))}
          </div>
          {current && (
            <>
              <div className="row wrap">
                <b>上游</b>
                {nodes.map(
                  (n, i) =>
                    n !== current && (
                      <label key={n.id} className="check">
                        <input
                          type="checkbox"
                          checked={current.parents.includes(n.id)}
                          onChange={(e) =>
                            change({
                              parents: e.target.checked
                                ? [...current.parents, n.id]
                                : current.parents.filter((x: string) => x !== n.id),
                            })
                          }
                        />
                        {i + 1} · {n.type}
                        {n.type === 'Condition' && (
                          <select
                            value={current.branches[n.id] || ''}
                            onChange={(e) =>
                              change({ branches: { ...current.branches, [n.id]: e.target.value } })
                            }
                          >
                            {options(['', 'true', 'false'])}
                          </select>
                        )}
                      </label>
                    )
                )}
              </div>
              <div className="row">
                <input
                  value={current.name}
                  placeholder="任务说明 / 条件包含词"
                  onChange={(e) => change({ name: e.target.value })}
                />
                <select value={current.agent} onChange={(e) => change({ agent: +e.target.value })}>
                  {options(d.agents)}
                </select>
                <button
                  onClick={() => {
                    set(
                      nodes
                        .filter((n) => n !== current)
                        .map((n) => ({ ...n, parents: n.parents.filter((x: string) => x !== sel) }))
                    )
                    select('')
                  }}
                >
                  移除节点
                </button>
              </div>
              {![
                'Start',
                'Agent',
                'LLM',
                'Router',
                'Merge',
                'End',
                'Condition',
                'Parallel',
                'Train',
              ].includes(current.type) && (
                <label>
                  执行参数 JSON
                  <textarea rows={6} value={current.raw} onChange={(e) => change({ raw: e.target.value })} />
                </label>
              )}
            </>
          )}
        </div>
      </Panel>
    </>
  )
}
