import { useState, useMemo } from 'react'
import { diffLines } from 'diff'
import { call, Panel } from './base'
export function ChangeReview({ c, tasks, r }: any) {
  let changes = c.d.execution_logs.filter((l: any) => l.backup && tasks.some((t: any) => l.task_id === t.id))
  let [file, setFile] = useState<any>(),
    [selected, pick] = useState(''),
    [draft, edit] = useState(''),
    [notes, set] = useState<string[]>([])
  let lines = useMemo(() => {
    if (!file) return []
    let left = 0,
      right = 0
    let diff = diffLines(file.before, file.after, { timeout: 400, maxEditLength: 3000 }) || []
    return diff
      .flatMap((part) =>
        part.value
          .replace(/\n$/, '')
          .split('\n')
          .map((s) => {
            let old = part.added ? '' : ++left,
              now = part.removed ? '' : ++right
            return { old, now, text: s, kind: part.added ? 'add' : part.removed ? 'remove' : '' }
          })
      )
      .slice(0, 3000)
  }, [file])
  if (!changes.length) return null
  return (
    <Panel title="文件变更与批注">
      <div className="pad stack">
        <div className="row wrap">
          {changes.map((l: any) => (
            <button
              key={l.id}
              onClick={() =>
                c.run('change', { id: l.id }, (f: any) => {
                  setFile(f)
                  pick('')
                })
              }
            >
              #{l.id} {JSON.parse(l.backup).path}
            </button>
          ))}
        </div>
        {file && (
          <>
            <small>点击行号添加意见。每份快照最多预览 3,000 行。</small>
            <div className="diff">
              {lines.length
                ? lines.map((l, i) => (
                    <button
                      key={i}
                      className={l.kind}
                      onClick={() =>
                        pick(
                          file.path +
                            ' ' +
                            (l.now ? '新行 ' + l.now : '原行 ' + l.old) +
                            ' ' +
                            l.text.slice(0, 160)
                        )
                      }
                    >
                      <span>{l.old}</span>
                      <span>{l.now}</span>
                      {l.kind === 'add' ? '+' : l.kind ? '-' : ' '} {l.text}
                    </button>
                  ))
                : '变更过大或内容一致'}
            </div>
            {selected && (
              <>
                <pre>{selected}</pre>
                <div className="row">
                  <input
                    placeholder="本行修改意见"
                    value={draft}
                    maxLength={300}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <button
                    disabled={!draft.trim()}
                    onClick={() => {
                      set([...notes, selected + ' → ' + draft])
                      edit('')
                      pick('')
                    }}
                  >
                    加入批注
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {notes.map((s, i) => (
          <div key={i} className="row">
            <p>{s}</p>
            <button onClick={() => set(notes.filter((_, j) => i !== j))}>移除</button>
          </div>
        ))}
        {!!notes.length && (
          <button
            className="outline"
            onClick={async () => {
              let text = '请处理以下文件批注，逐条回复。\n' + notes.join('\n')
              if (text.length > 1800) return c.notify('请将本批意见缩短到 1800 字以内')
              if (['运行', '暂停'].includes(r.status) && !['TRAIN', '工作流'].includes(r.mode))
                await c.run('steer', { id: r.id, text }, () => {
                  set([])
                  c.notify('已发给后续 Agent')
                })
              else
                await c.run(
                  'launch',
                  { project: r.project_id, goal: text, mode: 'REVIEW', config: { skipTrain: true } },
                  () => {
                    c.close()
                    c.select(r.project_id)
                    c.go(6)
                  }
                )
            }}
          >
            发送选中行与意见给项目 Agent
          </button>
        )}
      </div>
    </Panel>
  )
}
