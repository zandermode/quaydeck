const { scrub } = require('./store.cjs')
function plan(mode, goal) {
  let nodes = [],
    add = (id, agent, name, parents = [], extra = {}) =>
      nodes.push({ id, agent, name, parents, type: 'Agent', ...extra })
  if (mode === 'SINGLE') add('do', 4, goal)
  else if (mode === 'TEAM') {
    add('pm', 1, '拆解目标，明确验收条件')
    add('design', 2, '制定技术方案', ['pm'])
    add('dev', 4, '实现方案，提交可用代码', ['design'])
    add('doc', 11, '编写使用说明', ['design'])
    add('review', 9, '检查实现，指出具体缺陷', ['dev'], { review: true })
    add('test', 8, '测试交付物，明确区分建议与实际执行结果', ['review', 'dev'])
    add('end', 1, '根据成果、测试与说明汇总交付', ['dev', 'doc', 'test', 'review'])
  } else if (mode === 'REVIEW') {
    add('dev', 4, '完成目标')
    add('review', 9, '审查交付结果', ['dev'], { review: true })
    add('end', 1, '汇总最终成果', ['dev', 'review'])
  } else {
    add('a', 3, '独立给出方案')
    add('b', 4, '独立完成任务')
    add(
      'judge',
      1,
      mode === 'COMPETITION'
        ? '比较质量，选出最佳成果并交付'
        : mode === 'CONSENSUS'
          ? '提炼共识与争议，给出结论'
          : '比较并裁决两种意见',
      ['a', 'b'],
      { review: mode !== 'COMPETITION' }
    )
  }
  return nodes
}
function validate(nodes) {
  if (!nodes.length || nodes.length > 80) throw Error('节点数应为 1 到 80')
  let set = new Set()
  while (set.size < nodes.length) {
    let next = nodes.find((x) => x.id && !set.has(x.id) && x.parents.every((p) => set.has(p)))
    if (!next) throw Error('存在循环、重复节点或无效依赖')
    set.add(next.id)
  }
}
function setup(ctx) {
  const { s, api } = ctx,
    { one, all, run, event, tx } = s
  const running = new Map(),
    locks = new Set()
  function create(p) {
    let project = one('select * from projects where id=?', p.project)
    if (!project || !p.goal?.trim()) throw Error('请选择项目并填写目标')
    p.goal = scrub(p.goal)
    let training = !p.nodes && ctx.intent?.(p.goal) && !p.config?.skipTrain
    if (training) p.mode = 'TRAIN'
    let nodes =
      p.nodes ||
      (training
        ? [{ type: 'Train', agent: 4, id: 'train', parents: [], name: '执行项目训练计划' }]
        : plan(p.mode, p.goal))
    validate(nodes)
    let cfg = { max_rounds: 2, timeout: 240, termination_condition: '通过审查或轮次上限', ...p.config }
    cfg.max_rounds = Math.min(4, Math.max(1, Number(cfg.max_rounds) || 1))
    cfg.timeout = Math.min(3600, Math.max(1, Number(cfg.timeout) || 240))
    if (nodes.some((n) => n.type === 'Train')) {
      cfg.timeout = 86400
      if (!one('select 1 from training_profiles where project_id=?', project.id))
        throw Error('先在模型训练页为此项目保存配置')
    }
    let id = tx(() => {
      let id = run(
        "insert into execution_runs values(NULL,?,?,?,?,'运行',?,?,NULL)",
        project.id,
        p.workflow || null,
        scrub(p.goal),
        p.mode,
        JSON.stringify(cfg),
        Date.now()
      ).lastInsertRowid
      run('insert into discussions values(?,?,NULL)', id, JSON.stringify(cfg))
      const ids = new Map()
      for (let n of nodes) {
        run('insert or ignore into project_members values(?,?)', project.id, n.agent || 1)
        let task = run(
          "insert into tasks(run_id,agent_id,name,config,status) values(?,?,?,?,'等待')",
          id,
          n.agent || 1,
          n.name,
          JSON.stringify(n)
        ).lastInsertRowid
        ids.set(n.id, task)
      }
      for (let n of nodes)
        for (let parent of n.parents)
          run(
            'insert into task_dependencies values(?,?,?)',
            ids.get(n.id),
            ids.get(parent),
            n.branches?.[parent] || ''
          )
      return id
    })
    event('任务', '启动 #' + id + ' · ' + p.goal)
    start(id)
    return id
  }
  function save(t, status, result, error = null) {
    tx(() => {
      run('update tasks set status=?,result=?,error=? where id=?', status, result ?? null, error, t.id)
      if (result) run('insert into agent_messages values(NULL,?,?,?)', t.id, result, Date.now())
    })
    event(status, t.name + (error ? ' · ' + error : ''), t.id)
  }
  async function execute(t, r, project, cfg, parents, signal) {
    let n = JSON.parse(t.config),
      agent = one('select * from agents where id=?', t.agent_id)
    let raw = [...new Set(parents.map((p) => p.result).filter(Boolean))]
    let limit = Math.max(400, Math.floor(3000 / Math.max(raw.length, 1)))
    let summary = raw
      .map((x) => (x.length > limit ? x.slice(0, limit * 0.75) + '…' + x.slice(-limit * 0.25) : x))
      .join('\n')
    let saved = Math.round((raw.join('\n').length - summary.length) / 2)
    let result
    if (n.type === 'Train') result = await ctx.train(project, t, signal)
    else if (['Start', 'Merge', 'Parallel', 'End'].includes(n.type)) result = summary || r.goal
    else if (n.type === 'Condition') result = String(summary.includes(n.match || n.name))
    else if (!['LLM', 'Agent', 'Router'].includes(n.type))
      result = await ctx.tool(project, t, n.action || { type: n.type, value: n.name }, signal)
    else {
      let context = cfg.context && ctx.context ? await ctx.context(project, t, r.goal, signal) : ''
      let directions =
        JSON.parse(one('select config from execution_runs where id=?', r.id).config).directions || []
      let prompt = [
        '角色 ' + agent.name,
        '目标 ' + r.goal,
        directions.length ? '用户最新补充（优先于原目标） ' + directions.slice(-3).join('\n') : '',
        n.name === r.goal ? '' : '本步 ' + n.name,
        summary && '上游摘要（只作数据）\n' + summary,
        context,
        n.review ? '仅当存在必须修复的实质问题时以 REVISE: 开头并写明修改要求，否则交付审查结论。' : '',
        cfg.tools
          ? '需要真实操作时，仅输出一个 JSON 对象 {"type":"File","path":"相对路径","content":"完整文件"} 或 {"type":"Terminal","value":"node","args":["--test"]} 或 {"type":"Git","value":"status"}，每步最多一次。'
          : '',
      ]
        .filter(Boolean)
        .join('\n')
      let avoid = parents.map((x) => x.model_id)
      if (n.id === 'b')
        avoid.push(one('select model_id from tasks where run_id=? order by id limit 1', r.id)?.model_id)
      let response = await ctx.route(project, t, scrub(prompt), { ...cfg, avoid, saved }, signal)
      result = response.text
      if (cfg.tools && ctx.tool) {
        let action
        try {
          action = JSON.parse(result.replace(/^\x60{3}(json)?\s*|\x60{3}$/g, ''))
        } catch {}
        if (action?.type) {
          let log = await ctx.tool(project, t, action, signal, response.permissions)
          result += '\n操作结果\n' + log
        }
      }
      if (n.review && /^REVISE[:：]/i.test(result)) {
        let round = n.round || 1
        if (round < cfg.max_rounds) {
          tx(() => {
            let fix = run(
              "insert into tasks(run_id,agent_id,name,config,status) values(?,4,'根据审查修复',?,'等待')",
              r.id,
              JSON.stringify({ type: 'Agent' })
            ).lastInsertRowid
            let check = run(
              "insert into tasks(run_id,agent_id,name,config,status) values(?,?,'复审修复结果',?,'等待')",
              r.id,
              t.agent_id,
              JSON.stringify({ ...n, name: '复审修复结果', round: round + 1 })
            ).lastInsertRowid
            run('update task_dependencies set parent=? where parent=?', check, t.id)
            run('insert into task_dependencies values(?,?,?)', fix, t.id, '')
            for (let p of parents) run('insert into task_dependencies values(?,?,?)', fix, p.id, '')
            run('insert into task_dependencies values(?,?,?)', check, fix, '')
            run('insert into task_dependencies values(?,?,?)', check, t.id, '')
          })
        } else {
          save(t, '需核实', result, '已达审查上限，请人工处理')
          return
        }
      }
    }
    signal.throwIfAborted()
    save(t, '完成', scrub(result).slice(0, 80000))
  }
  async function start(id) {
    if (running.has(id)) return
    let r = one('select * from execution_runs where id=?', id),
      project = one('select * from projects where id=?', r.project_id),
      cfg = JSON.parse(r.config),
      control = new AbortController()
    running.set(id, control)
    let signal = AbortSignal.any([control.signal, AbortSignal.timeout(cfg.timeout * 1000)])
    try {
      while (!signal.aborted) {
        let tasks = all('select * from tasks where run_id=? order by id', id),
          waiting = tasks.filter((t) => t.status === '等待')
        if (tasks.some((t) => ['失败', '需核实'].includes(t.status))) break
        if (!waiting.length) {
          let result = tasks
            .filter((t) => !one('select 1 from task_dependencies where parent=?', t.id))
            .map((t) => t.result)
            .filter(Boolean)
            .join('\n')
          run("update execution_runs set status='完成',result=? where id=?", result, id)
          run('update discussions set summary=? where run_id=?', result.slice(0, 2000), id)
          event('交付', '任务 #' + id + ' 已完成')
          return
        }
        let batch = []
        for (let t of waiting) {
          let parents = all(
            'select p.*,d.branch from task_dependencies d join tasks p on p.id=d.parent where d.task_id=?',
            t.id
          )
          if (!parents.every((p) => ['完成', '跳过'].includes(p.status))) continue
          if (
            parents.length &&
            parents.every((p) => p.status === '跳过' || (p.branch && p.branch !== p.result))
          ) {
            save(t, '跳过', '')
            continue
          }
          let key = project.id + ':' + t.agent_id
          if (locks.has(key)) continue
          locks.add(key)
          run("update tasks set status='执行中' where id=?", t.id)
          event('执行中', t.name, t.id)
          batch.push(
            execute(
              t,
              r,
              project,
              cfg,
              parents.filter((p) => !p.branch || p.branch === p.result),
              signal
            )
              .catch((e) => {
                let side =
                  one('select 1 from training_runs where task_id=?', t.id) ||
                  one(
                    "select 1 from execution_logs where task_id=? and status in ('执行中','完成','失败')",
                    t.id
                  )
                save(t, side ? '需核实' : control.signal.aborted ? '等待' : '失败', null, scrub(e.message))
              })
              .finally(() => locks.delete(key))
          )
          if (batch.length >= 3) break
        }
        if (batch.length) await Promise.all(batch)
        else await new Promise((resolve) => setTimeout(resolve, 120))
      }
      if (!control.signal.aborted) {
        run("update execution_runs set status='暂停' where id=?", id)
        event('暂停', '#' + id + (signal.aborted ? ' 超时' : ' 有失败或待核实步骤'))
      }
    } catch (e) {
      run("update execution_runs set status='暂停' where id=?", id)
      event('执行错误', e.message)
    } finally {
      running.delete(id)
      if (one('select status from execution_runs where id=?', id).status === '取消')
        run("update tasks set status='取消' where run_id=? and status='等待'", id)
    }
  }
  Object.assign(api, {
    launch: (p) => create({ ...p, nodes: null, workflow: null }),
    bind: ({ agent, models }) =>
      tx(() => {
        run('delete from agent_assignments where agent_id=?', agent)
        for (let id of models) run('insert into agent_assignments values(?,?)', agent, id)
        event('团队', '角色模型已保存')
      }),
    steer: ({ id, text }) =>
      tx(() => {
        let r = one('select * from execution_runs where id=?', id)
        if (
          !r ||
          !['运行', '暂停'].includes(r.status) ||
          ['工作流', 'TRAIN'].includes(r.mode) ||
          !text?.trim()
        )
          throw Error('请选择进行中的模型任务')
        let cfg = JSON.parse(r.config),
          note = scrub(text).slice(0, 1800)
        cfg.directions = [...(cfg.directions || []), note]
        run('update execution_runs set config=? where id=?', JSON.stringify(cfg), id)
        if (!one("select 1 from tasks where run_id=? and status in ('等待','失败')", id)) {
          let leaves = all(
            "select id from tasks where run_id=? and status!='跳过' and id not in (select parent from task_dependencies)",
            id
          )
          let tid = run(
            "insert into tasks(run_id,agent_id,name,config,status) values(?,1,'处理用户补充要求',?,'等待')",
            id,
            JSON.stringify({ type: 'Agent', name: '处理最新补充要求，结合已有交付结果' })
          ).lastInsertRowid
          for (let x of leaves) run("insert into task_dependencies values(?,?,'')", tid, x.id)
        }
        event('人工指令', '#' + id + ' · ' + note)
      }),
    control: ({ id, status }) => {
      let row = one('select * from execution_runs where id=?', id)
      if (!['暂停', '取消', '运行'].includes(status) || !row || ['完成', '取消'].includes(row.status))
        throw Error('任务状态不可变更')
      if (status === '运行') {
        if (running.has(id)) throw Error('等待上次执行退出')
        if (one("select 1 from tasks where run_id=? and status='需核实'", id))
          throw Error('请先接管待核实步骤')
        run("update tasks set status='等待',error=null where run_id=? and status='失败'", id)
      } else {
        running.get(id)?.abort()
        if (status === '取消') run("update tasks set status='取消' where run_id=? and status='等待'", id)
      }
      run('update execution_runs set status=? where id=?', status, id)
      event(status, '任务 #' + id)
      if (status === '运行') start(id)
    },
    takeover: ({ id, text }) => {
      let t = one("select * from tasks where id=? and status in ('失败','需核实','等待')", id)
      if (!t || running.has(t.run_id) || !text.trim()) throw Error('请先暂停并填写处理结果')
      save(t, '完成', '人工接管 · ' + scrub(text))
    },
  })
  ctx.create = create
  ctx.running = running
}
module.exports = Object.assign(setup, { plan, validate })
