import { ChangeReview } from './review'
import { useState } from 'react'
import { fmt, time, Panel, Table, Form, Field, Pick, CheckBox, Status, options, strategies } from './base'
export function ProjectForm({ c, item: p = {} }: any) {
  let config = JSON.parse(p.config || '{}')
  return (
    <Form
      submit={p.id ? '保存修改' : '创建项目'}
      on={async (f: any) => {
        let id = await c.save(p.id ? 'editProject' : 'project', {
          ...f,
          id: p.id,
          config: {
            minQuality: +f.minQuality,
            hardQuality: +f.hardQuality,
            weights: JSON.parse(f.weights),
            model: +f.prefer,
            prefer: +f.prefer,
            models: c.d.provider_models.filter((m: any) => f['m' + m.id]).map((m: any) => m.id),
          },
        })
        c.select(id)
      }}
    >
      <Field k="name" label="项目名称" value={p.name} required />
      {p.id ? <p>{p.root}</p> : <Pick />}
      <Field k="goal" label="项目目标" type="area" value={p.goal} required />
      <Field k="description" label="项目说明" value={p.description} />
      <div className="two">
        <Field label="调度策略" k="strategy" list={strategies} value={p.strategy} />
        <Field
          label="首选模型 / 手动模型"
          k="prefer"
          value={config.prefer}
          list={[{ id: 0, name: '自动' }, ...c.models]}
        />
        <Field k="tokens" type="number" min={0} label="项目 Token 预算（0 不限）" value={p.tokens || 0} />
        <Field k="budget" type="number" min={0} label="费用预算（0 不限）" value={p.budget || 0} />
        <Field k="currency" label="币种" value={p.currency} list={['USD', 'CNY', 'EUR']} />
        <Field
          k="weights"
          label="自定义权重 [质量,价格,速度]"
          value={JSON.stringify(config.weights || [0.56, 0.27, 0.17])}
        />
        <Field
          k="minQuality"
          type="number"
          min={0}
          max={100}
          value={config.minQuality ?? 40}
          label="基础质量下限"
        />
        <Field
          k="hardQuality"
          type="number"
          min={0}
          max={100}
          value={config.hardQuality ?? 75}
          label="复杂任务质量下限"
        />
      </div>
      <p>可选模型范围，留空使用全部已授权账户。架构和审查还需要 Architecture 和 Debugging 标签。</p>
      <div className="row wrap">
        {c.models.map((m: any) => (
          <CheckBox key={m.id} k={'m' + m.id} label={m.name} value={config.models?.includes(m.id)} />
        ))}
      </div>
    </Form>
  )
}
export function Launch({ c }: any) {
  let { d, save, go, select } = c
  let [preview, report] = useState<any>(),
    [goal, setGoal] = useState('')
  let [pid, set] = useState(c.pid || d.projects[0]?.id)
  if (!pid)
    return (
      <button className="primary" onClick={() => c.show('project')}>
        先创建项目并选择文件夹
      </button>
    )
  let p = d.projects.find((x: any) => x.id === pid)
  let training =
    /(训练.{0,8}模型|模型.{0,5}训练|微调|训练任务|开始训练|fine[- ]?tun(?:e|ing)|train (?:the |a )?model|qlora|lora训练)/i.test(
      goal || p.goal
    )
  return (
    <Form
      submit="启动任务"
      on={async (f: any) => {
        let config: any = {
          ...f,
          tools: !!f.tools,
          context: !!f.context,
          model: +f.model,
          max_cost: +f.max_cost,
          max_tokens: +f.max_tokens,
          output: +f.output,
        }
        delete config.goal
        await save('launch', { project: pid, goal: f.goal, mode: f.mode, config })
        select(pid)
        go(6)
      }}
    >
      <Field label="项目">
        <select
          value={pid}
          onChange={(e) => {
            set(+e.target.value)
            setGoal('')
            report(null)
          }}
        >
          {options(d.projects)}
        </select>
      </Field>
      <div key={pid} className="stack">
        <Field
          k="goal"
          label="交付目标"
          type="area"
          value={p.goal}
          onChange={(e: any) => setGoal(e.target.value)}
          required
        />
        {training && (
          <>
            <div className="row wrap">
              <b className="lime">已识别训练意图</b>
              <button
                type="button"
                onClick={() => {
                  select(pid)
                  c.go(12)
                  c.close()
                }}
              >
                查看项目训练配置
              </button>
            </div>
            <p>
              {d.training_profiles.some((x: any) => x.project_id === pid)
                ? '将使用已保存的项目训练配置。下方模型讨论参数不影响训练。'
                : '请先选择数据集并保存项目训练配置。'}
            </p>
            <CheckBox label="只讨论方案，不启动训练" k="skipTrain" />
          </>
        )}
        <div className="two">
          <Field
            label="协作模式"
            k="mode"
            list={['SINGLE', 'REVIEW', 'DEBATE', 'CONSENSUS', 'COMPETITION', 'TEAM']}
          />
          <Field label="策略" k="strategy" value={p.strategy} list={strategies} />
          <Field
            k="model"
            label="手动指定模型"
            value={JSON.parse(p.config).prefer}
            list={[{ id: 0, name: '自动' }, ...c.models]}
          />
          <Field k="priority" label="优先级" list={['normal', 'high']} />
          <Field k="max_tokens" label="本次 Token 预算（0 不限）" type="number" min={0} value={0} />
          <Field k="max_cost" label={'费用预算 · ' + p.currency} type="number" min={0} value={0} />
          <Field k="output" label="单次输出上限" type="number" min={16} max={64000} value={768} />
          <Field label="最大讨论轮次" k="max_rounds" type="number" min={1} max={4} value={2} />
          <Field k="timeout" label="总时限（秒）" type="number" min={1} max={3600} value={300} />
        </div>
        {!training && (
          <>
            <button
              type="button"
              onClick={(e) => {
                let f = Object.fromEntries(new FormData(e.currentTarget.form!))
                c.run(
                  'preview',
                  {
                    project: pid,
                    goal: f.goal,
                    strategy: f.strategy,
                    model: +String(f.model),
                    output: +String(f.output),
                  },
                  report
                )
              }}
            >
              预览首选模型与费用
            </button>
            {preview && (
              <pre>
                {(preview.candidates.map((x: any) => x.name + '　' + x.reason).join('\n') ||
                  '没有符合要求的模型，请在资产中心测试连接并勾选自动调度。') +
                  '\n' +
                  preview.excluded.join('\n')}
              </pre>
            )}
          </>
        )}
        <CheckBox label="复用同项目 24 小时内的相同纯文本请求（仅无工具调用）" k="reuse" />
        <CheckBox label="检索项目相关文件和 Git 差异（每次审批）" k="context" />
        <CheckBox label="允许模型请求执行工具（逐次审批）" k="tools" />
        <p>
          预算检查使用保守预留。严格预算会排除无法控制用量的 CLI
          和网页。文件片段和工具结果可能发送至已授权模型。
        </p>
      </div>
    </Form>
  )
}
export function Detail({ c, item: p }: any) {
  let runs = c.d.execution_runs.filter((r: any) => r.project_id === p.id),
    ids = runs.map((r: any) => r.id),
    tasks = c.d.tasks.filter((t: any) => ids.includes(t.run_id))
  return (
    <>
      <p>{p.root}</p>
      <div className="row">
        <button onClick={() => c.run('folder', { id: p.id })}>打开文件夹</button>
        <button onClick={() => c.show('editProject', p)}>编辑项目</button>
        <button
          onClick={() => {
            c.select(p.id)
            c.show('launch')
          }}
        >
          新建任务
        </button>
      </div>
      <pre>{p.goal + '\n' + p.description}</pre>
      <p>
        {p.strategy} · Token 预算 {p.tokens || '不限'} · 金额预算 {p.budget || '不限'} {p.currency}
      </p>
      <p>成员　{[...new Set(tasks.map((t: any) => c.agent(t.agent_id)))].join(' / ') || '暂无'}</p>
      <Runs c={c} list={runs} />
      <Table
        cols={['操作', '结果', '详情']}
        rows={c.d.execution_logs
          .filter((l: any) => tasks.some((t: any) => t.id === l.task_id))
          .map((x: any) => [x.action, x.status, x.detail])}
      />
    </>
  )
}
export function Runs({ c, list }: any) {
  return (
    <Panel title="执行历史" extra={<button onClick={() => c.show('launch')}>新建任务</button>}>
      <Table
        cols={['编号', '目标', '模式', '状态', '创建时间', '']}
        rows={(list || c.d.execution_runs.filter((r: any) => !c.pid || r.project_id === c.pid)).map(
          (r: any) => [
            '#' + r.id,
            r.goal.slice(0, 55),
            r.mode,
            <Status s={r.status} />,
            time(r.created),
            <button onClick={() => c.show('run', r)}>查看进度</button>,
          ]
        )}
      />
    </Panel>
  )
}
export function RunDetail({ c, item }: any) {
  let { d, run } = c,
    r = d.execution_runs.find((x: any) => x.id === item.id),
    tasks = d.tasks.filter((t: any) => t.run_id === r.id).reverse()
  return (
    <>
      <div className="row">
        <Status s={r.status} />
        {(r.status === '运行' ? ['暂停', '取消'] : r.status === '暂停' ? ['运行', '取消'] : []).map(
          (status) => (
            <button key={status} onClick={() => run('control', { id: r.id, status })}>
              {status === '运行' ? '恢复 / 重试' : status}
            </button>
          )
        )}
      </div>
      <p>{r.goal}</p>
      {JSON.parse(r.config).directions?.map((s: string, i: number) => (
        <pre key={i}>补充要求　{s}</pre>
      ))}
      {['运行', '暂停'].includes(r.status) && !['工作流', 'TRAIN'].includes(r.mode) && (
        <Form
          submit="发送给后续 Agent"
          on={(f: any) =>
            run('steer', { id: r.id, text: f.text }, () => c.notify('下一次模型调用将接收补充要求'))
          }
        >
          <Field label="补充要求 · 下一步生效，已发出的调用会先完成" k="text" maxLength={1800} required />
        </Form>
      )}
      {r.result && (
        <>
          <h3>交付结果</h3>
          <pre>{r.result}</pre>
          <button onClick={() => navigator.clipboard.writeText(r.result)}>复制结果</button>
        </>
      )}
      <ChangeReview c={c} tasks={tasks} r={r} />
      {tasks.map((t: any) => (
        <section key={t.id}>
          <header>
            <strong>
              #{t.id}　{c.agent(t.agent_id)} · {c.model(t.model_id) || '待调度'}
            </strong>
            <Status s={t.status} />
          </header>
          <div className="pad">
            <p>{t.name}</p>
            {t.error && <p className="error">{t.error}</p>}
            {t.result && <pre>{t.result}</pre>}
            {d.system_events
              .filter((e: any) => e.task_id === t.id)
              .reverse()
              .map((e: any) => (
                <small key={e.id}>
                  {time(e.time)}　{e.message}
                </small>
              ))}
            {r.status === '暂停' && t.status !== '完成' && (
              <Form submit="人工完成这一步" on={(f: any) => run('takeover', { ...f, id: t.id })}>
                <Field label="接管结果" k="text" required />
              </Form>
            )}
          </div>
        </section>
      ))}
    </>
  )
}
export function Agents({ c }: any) {
  return (
    <Panel title="角色与模型绑定">
      <Table
        cols={['角色', '职责', '能力标签', '绑定模型', '']}
        rows={c.d.agents.map((a: any) => [
          a.name,
          a.role,
          c.d.agent_capabilities.find((x: any) => x.agent_id === a.id)?.skill,
          c.d.agent_assignments
            .filter((x: any) => x.agent_id === a.id)
            .map((x: any) => c.model(x.model_id))
            .join(' / ') || '自动调度',
          <button onClick={() => c.show('bind', a)}>绑定模型</button>,
        ])}
      />
    </Panel>
  )
}
export function Bind({ c, item }: any) {
  return (
    <Form
      on={(f: any) =>
        c.save('bind', { agent: item.id, models: c.models.filter((m: any) => f[m.id]).map((m: any) => m.id) })
      }
    >
      <p>不勾选时由路由器自动分配。</p>
      {c.models.map((m: any) => (
        <CheckBox
          key={m.id}
          k={m.id}
          label={m.name}
          value={c.d.agent_assignments.some((x: any) => x.agent_id === item.id && x.model_id === m.id)}
        />
      ))}
    </Form>
  )
}
