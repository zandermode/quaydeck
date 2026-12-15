import { useState } from 'react'
import {
  call,
  fmt,
  time,
  Panel,
  Table,
  Form,
  Field,
  Pick,
  CheckBox,
  Status,
  options,
  quotaText,
} from './base'
const presets: any = {
  cli: { args: [] },
  mcp: { args: [] },
  web: { input: '', submit: '', output: '' },
  newapi: { userId: '', autoClaim: false },
  http: { input: 'prompt', output: 'text' },
}
const pretty = (v: any) => JSON.stringify(v, null, 2)
export function Add({ c, item, plugin = false, web = false }: any) {
  let { d, save } = c,
    cat = { ...d.catalog }
  d.plugin_registry.forEach((p: any) => {
    let x = JSON.parse(p.config)
    cat[p.id] = [x.adapter, x.url, x.config]
  })
  let [name, setName] = useState(item?.preset || (web ? 'ChatGPT' : 'OpenAI')),
    [k, set] = useState(cat[name][0]),
    exe = ['cli', 'mcp'].includes(k)
  return (
    <Form
      submit={plugin ? '安装本地扩展' : '添加账户'}
      on={async (f: any) => {
        let config = JSON.parse(f.config || '{}')
        await save(plugin ? 'plugin' : 'add', { ...f, provider: f.provider || f.name, adapter: k, config })
      }}
    >
      <div className="two">
        <Field label="目录模板">
          <select
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              set(cat[e.target.value]?.[0] || 'openai')
            }}
          >
            {options([...Object.keys(cat), '自定义'])}
          </select>
        </Field>
        <Field label="接入协议">
          <select value={k} onChange={(e) => set(e.target.value)}>
            {options([
              'openai',
              'anthropic',
              'gemini',
              'local',
              'http',
              'web',
              'newapi',
              ...(plugin ? [] : ['cli', 'mcp']),
            ])}
          </select>
        </Field>
      </div>
      <div key={name + k} className="stack">
        <Field k="name" label={plugin ? '扩展名称' : '账户显示名称'} value={name} required />
        {!plugin && <Field k="provider" label="平台名称" value={name} />}
        {exe ? (
          <Pick file k="exe" label="可信 CLI / MCP 程序" />
        ) : (
          <Field
            k="url"
            label="服务地址"
            value={cat[name]?.[0] === k ? cat[name][1] : ''}
            placeholder="https://…/v1"
            required
          />
        )}
        {!plugin && k !== 'web' && (
          <Field k="key" label="API Key 或访问令牌 · Windows 加密" type="password" autoComplete="off" />
        )}
        {!plugin && <Field k="model" label="指定模型（可选）" />}
        <Field
          k="config"
          label="连接配置 JSON · 请勿填写密钥"
          type="area"
          value={pretty(cat[name]?.[2] || presets[k] || {})}
        />
      </div>
    </Form>
  )
}
export function Account({ c, item }: any) {
  let { d, run, show, save, adapter, usage } = c,
    a = d.provider_accounts.find((x: any) => x.id === item.id),
    k = adapter(a),
    id = a.id,
    conf = JSON.parse(a.config),
    per = JSON.parse(a.permissions),
    ms = d.provider_models.filter((m: any) => m.account_id === id)
  let [reply, set] = useState('')
  let agg = usage.byModel.filter((x: any) => ms.some((m: any) => m.id === x.model_id) && x.i != null)
  return (
    <>
      <div className="row wrap">
        <Status s={a.status} />
        <span>
          {k} · {d.keys.includes(id) ? '密钥已加密' : '无密钥'}
        </span>
        <button
          onClick={() => run('probe', { id }, (v: any) => c.notify('连接检查完成，发现 ' + v.length + ' 项'))}
        >
          {k === 'web' ? '打开并检测' : '测试连接'}
        </button>
        {k === 'ide' && <button onClick={() => run('openTool', { id })}>启动应用</button>}
        {(k === 'newapi' || conf.claim) && <button onClick={() => run('verify', { id })}>核验额度</button>}
        {k === 'newapi' && <button onClick={() => run('web', { id })}>登录签到账户</button>}
        {k === 'web' && <button onClick={() => run('web', { id, shot: true })}>保存截图</button>}
      </div>
      <p>{a.url || d.tool_instances.find((x: any) => x.account_id === id)?.path}</p>
      {conf.cliKind && (
        <p>测试连接会发送一次最短对话；成功后启用默认模型并开启自动调度，失败则关闭自动调度。</p>
      )}
      <p>
        累计 Token　{agg.length ? fmt(agg.reduce((n: number, x: any) => n + x.i + x.o, 0)) : '不可获取'}
        　最近调用　{time(a.last_used)}
      </p>
      <p>额度　{quotaText(c.quotas.filter((q: any) => q.account_id === id)) || '未知'}</p>
      {a.error && <pre>{a.error}</pre>}
      {!!ms.length && (
        <>
          <Table
            cols={['模型 / 工具', '能力分', '能力标签', '调度', '']}
            rows={ms.map((m: any) => [
              m.name,
              m.quality,
              m.tags || '通用',
              m.enabled ? '允许' : '关闭',
              <button onClick={() => show('model', m)}>能力与定价</button>,
            ])}
          />
          <Form
            submit="直接调用"
            on={async (f: any) => set(await call('invoke', { id: +f.id, text: f.text }))}
          >
            <Field k="id" list={ms} label="直接测试（不计入项目预算）" />
            <Field label={k === 'mcp' ? '工具参数 JSON' : '输入'} k="text" type="area" required />
          </Form>
          {reply && <pre>{reply}</pre>}
        </>
      )}
      <Form
        on={(f: any) =>
          save('account', {
            id,
            model: f.model,
            key: f.key,
            auto: !!f.auto,
            config: JSON.parse(f.config),
            permissions: Object.fromEntries(['files', 'code', 'network', 'browser'].map((k) => [k, !!f[k]])),
          })
        }
      >
        <h3>账户权限</h3>
        {d.keys.includes(id) && (
          <button type="button" onClick={() => run('forgetKey', { id })}>
            清除已保存的密钥
          </button>
        )}
        <div className="row wrap">
          {Object.entries({
            auto: '自动调度',
            files: '文件',
            code: '代码与 MCP',
            network: '网络',
            browser: '浏览器',
          }).map(([key, label]) => (
            <CheckBox key={key} label={label} k={key} value={key === 'auto' ? a.auto : per[key]} />
          ))}
        </div>
        <div className="two">
          <Field label="更换密钥（留空保留）" k="key" type="password" autoComplete="off" />
          <Field label="追加模型名称" k="model" />
        </div>
        <Field label="账户配置 JSON" k="config" type="area" value={pretty(conf)} />
      </Form>
    </>
  )
}
export function Model({ c, item: m }: any) {
  let p = c.d.pricing_rules.find((x: any) => x.model_id === m.id) || {}
  return (
    <Form on={(f: any) => c.save('model', { ...f, id: m.id, enabled: !!f.enabled })}>
      <Field label="能力标签 · 逗号分隔" k="tags" value={m.tags} />
      <p>
        Coding, Reasoning, Mathematics, Research, Writing, Translation, Vision, Audio, Long Context, Fast
        Response, Architecture, Debugging, Testing
      </p>
      <div className="two">
        <Field k="quality" label="质量分 · 由你校准" type="number" min={0} max={100} value={m.quality} />
        <Field k="window" label="上下文窗口" type="number" min={128} value={m.window} />
      </div>
      <CheckBox k="enabled" label="参与调度" value={m.enabled} />
      <h3>每百万 Token 价格</h3>
      <p>留空代表未知。仅为无 API 调用费的本地模型填写 0。</p>
      <div className="two">
        {['输入', '输出', '缓存输入'].map((x, i) => {
          let k = ['input', 'output', 'cached'][i]
          return <Field key={k} k={k} label={x} type="number" min={0} value={p[k]} />
        })}
        <Field k="currency" label="币种" list={['USD', 'CNY', 'EUR']} value={p.currency} />
      </div>
    </Form>
  )
}
