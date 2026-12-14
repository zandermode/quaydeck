const { validate } = require('./team.cjs'),
  { urlCheck } = require('./connect.cjs')
module.exports = (ctx) => {
  const { s, api } = ctx,
    { run, one, all, tx, event } = s
  function save(p) {
    validate(p.nodes)
    if (!p.name?.trim() || !p.project) throw Error('请选择项目并填写工作流名称')
    let interval = p.interval ? Math.max(1, Math.floor(p.interval)) * 60000 : 0
    let id = tx(() => {
      let id =
        p.id || run('insert into workflows(name,project_id) values(?,?)', p.name, p.project).lastInsertRowid
      run(
        'update workflows set name=?,project_id=?,interval=?,next=? where id=?',
        p.name,
        p.project,
        interval,
        interval ? Date.now() + interval : null,
        id
      )
      run('delete from workflow_edges where workflow_id=?', id)
      run('delete from workflow_nodes where workflow_id=?', id)
      for (let node of p.nodes) {
        if (/(?:sk-[\w-]{10}|Bearer |"password"|"cookie"|"api_key")/i.test(JSON.stringify(node)))
          throw Error('禁止保存凭据')
        run('insert into workflow_nodes values(?,?,?)', id, node.id, JSON.stringify(node))
        for (let parent of node.parents)
          run(
            'insert into workflow_edges values(?,?,?,?)',
            id,
            parent,
            node.id,
            node.branches?.[parent] || ''
          )
      }
      return id
    })
    event('工作流', p.name + ' 已保存')
    return id
  }
  function flow({ id }) {
    let f = one('select * from workflows where id=?', id)
    if (!f) throw Error('工作流不存在')
    let nodes = all('select config from workflow_nodes where workflow_id=?', id).map((x) =>
      JSON.parse(x.config)
    )
    return ctx.create({ goal: f.name, project: f.project_id, workflow: id, mode: '工作流', nodes })
  }
  Object.assign(api, {
    save,
    flow,
    plugin: ({ name, adapter, url, config }) => {
      urlCheck(url)
      if (
        !name?.trim() ||
        !['openai', 'gemini', 'anthropic', 'local', 'http', 'web', 'newapi'].includes(adapter) ||
        /(?:sk-|Bearer |"password"|"cookie"|"api_key")/i.test(JSON.stringify(config))
      )
        throw Error('扩展配置无效')
      run(
        'insert or replace into plugin_registry values(?,?)',
        name,
        JSON.stringify({ adapter, url, config })
      )
      event('插件', '加载连接器 ' + name)
    },
  })
  if (ctx.app)
    setInterval(() => {
      for (let row of all('select * from workflows where interval>0 and next<=?', Date.now())) {
        run('update workflows set next=? where id=?', Date.now() + row.interval, row.id)
        if (!one("select 1 from execution_runs where workflow_id=? and status in ('运行','暂停')", row.id))
          try {
            flow(row)
          } catch (e) {
            event('定时失败', e.message)
          }
      }
    }, 15000)
}
