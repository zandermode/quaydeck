import { useState, useEffect } from 'react'
import { FolderOpen, Play, Settings, Download, RefreshCw } from 'lucide-react'
import { Field, Form, CheckBox, Table, Panel, Status, time, fmt, options, call } from './base'
const engines = [
  { id: 'tiny', name: 'PyTorch · 从零训练 Transformer' },
  { id: 'lora', name: 'PyTorch · 本机模型 LoRA 微调' },
  { id: 'peft', name: 'Transformers + PEFT · LoRA 微调' },
  { id: 'qlora', name: 'Transformers + PEFT · 4-bit QLoRA' },
  { id: 'numpy', name: 'NumPy · 字节二元模型训练' },
  { id: 'worker', name: '远程 · 自托管训练节点' },
  { id: 'remote', name: '远程 · 兼容微调 API' },
]
function PathInput({ label, file, value, set }: any) {
  return (
    <label>
      {label}
      <div className="row">
        <input readOnly value={value || ''} placeholder={file ? '选择本地文件' : '选择本地文件夹'} />
        <button
          type="button"
          onClick={async () => {
            let v = await call('pick', { file })
            if (v) set(v)
          }}
        >
          <FolderOpen />
          {file ? '选择文件' : '选择文件夹'}
        </button>
      </div>
    </label>
  )
}
function Loss({ id, c }: any) {
  let [arr, set] = useState<any[]>([]),
    [out, reply] = useState('')
  let t = c.d.training_runs.find((x: any) => x.id === id)
  useEffect(() => {
    call('trainMetrics', { id }).then(set)
  }, [id, t?.step])
  if (!t) return null
  let top = Math.max(...arr.map((v) => v.loss), 0.001)
  return (
    <Panel title={'训练日志 · ' + t.name} extra={<Status s={t.status} />}>
      <div className="pad stack">
        <p>
          步骤 {t.step}　损失 {fmt(t.loss)}　训练 Token {fmt(t.tokens)}　{time(t.created)}
        </p>
        {arr.length > 1 && (
          <>
            <svg className="loss" viewBox="0 0 600 110" preserveAspectRatio="none">
              <polyline
                points={arr
                  .map((m, i) => [(i * 600) / Math.max(arr.length - 1, 1), 108 - (104 * m.loss) / top])
                  .join(' ')}
                fill="none"
                stroke="var(--lime)"
                strokeWidth={2}
              />
            </svg>
            <small>
              训练损失　{fmt(arr[0]?.loss)} → {fmt(arr.at(-1)?.loss)}　·　训练集指标，不代表泛化效果
            </small>
          </>
        )}
        {t.error && <pre className="error">{t.error}</pre>}
        <p>
          {t.output || t.remote_id || '等待输出'} {t.file_id && ' · ' + t.file_id}
        </p>
        <div className="row wrap">
          {t.output && !t.remote_id && (
            <button onClick={() => c.run('trainFolder', { id })}>打开输出目录</button>
          )}
          {t.remote_id && <button onClick={() => c.run('trainPoll', { id })}>同步远程状态</button>}
          {['运行', '远程运行', '需核实'].includes(t.status) && (
            <button onClick={() => c.run('trainStop', { id })}>停止作业</button>
          )}
        </div>
        {['tiny', 'lora'].includes(t.engine) && t.status === '完成' && (
          <>
            <button
              onClick={() =>
                c.run('registerTraining', { id }, () => c.notify('已注册到 AI 资产中心，默认关闭自动调度'))
              }
            >
              注册到 AI 资产中心
            </button>
            <Form
              submit="测试生成"
              on={(f: any) =>
                c.run('predict', { id, text: f.text }, (x: any) =>
                  reply(x.text + ' · ' + x.usage.completion_tokens + ' Token')
                )
              }
            >
              <Field k="text" label="本地推理输入" required />
            </Form>
            {out && <pre>{out}</pre>}
          </>
        )}
      </div>
    </Panel>
  )
}
export function Training({ c }: any) {
  let { d, run, notify } = c
  let [pid, select] = useState(c.pid || 0),
    [env, info] = useState<any>({ list: [] }),
    [caps, report] = useState<any>(),
    [python, choose] = useState(''),
    [job, focus] = useState(0),
    [custom, extra] = useState<string[]>([]),
    [setup, expand] = useState(false)
  let saved = JSON.parse(d.training_profiles.find((x: any) => x.project_id === pid)?.config || '{}')
  let [f, change] = useState<any>(saved)
  let k = f.engine || 'tiny',
    remote = ['worker', 'remote'].includes(k),
    hasBase = ['peft', 'qlora', 'lora'].includes(k)
  function update(v: any) {
    change({ ...f, ...v })
  }
  function detect(p: string) {
    choose(p)
    report(null)
    if (p) run('environment', { python: p }, report)
  }
  useEffect(() => {
    call('envs').then((x) => {
      info(x)
      detect(saved.python || x.list[0])
    })
    let t = setInterval(() => call('envs').then(info), 4000)
    return () => clearInterval(t)
  }, [])
  let paths = [...new Set([...env.list, ...custom, python].filter(Boolean))]
  let available =
    remote ||
    (caps &&
      (k === 'numpy'
        ? caps.numpy
        : caps.torch &&
          (!['peft', 'qlora'].includes(k) || (caps.peft && caps.transformers && caps.accelerate)) &&
          (k !== 'qlora' || (caps.bitsandbytes && caps.gpu !== 'CPU'))))
  function payload() {
    return {
      name: '本地训练',
      rank: 8,
      steps: 100,
      length: 128,
      batch: 2,
      epochs: 1,
      device: 'auto',
      ...f,
      lr: f.lr ?? (k === 'tiny' ? 0.003 : 0.0002),
      engine: k,
      python,
      project: pid,
    }
  }
  let history = d.training_runs
  return (
    <>
      <Panel
        title="训练环境"
        extra={
          <button onClick={() => expand(!setup)}>
            <Download />
            框架与版本管理
          </button>
        }
      >
        <div className="pad stack">
          <div className="row">
            <select aria-label="Python 环境" value={python} onChange={(e) => detect(e.target.value)}>
              {options(paths)}
            </select>
            <button
              onClick={async () => {
                let p = await call('pick', { file: true })
                if (p) {
                  extra([...custom, p])
                  detect(p)
                }
              }}
            >
              选择 Python
            </button>
            <button onClick={() => detect(python)}>
              <RefreshCw />
              检测
            </button>
          </div>
          {caps?.hardware && <p>显卡、总显存与空闲显存　{caps.hardware}</p>}
          {caps ? (
            <div className="row wrap">
              <Status s={caps.gpu === 'CPU' ? 'CPU 模式' : '已连接'} />
              <b>{caps.gpu}</b>
              <span>CUDA {caps.cuda || '不可用'}</span>
              {Object.entries(caps.versions).map(([m, v]: any) => (
                <small key={m}>
                  {m} {v}
                </small>
              ))}
            </div>
          ) : (
            <p>请选择环境或等待检测。远程任务无需本机框架。</p>
          )}
          {setup && (
            <Form
              submit="安装到独立环境"
              on={(v: any) => run('installEnv', { python, ...v }, () => call('envs').then(info))}
            >
              <div className="two">
                <Field
                  label="框架"
                  k="framework"
                  list={[
                    { id: 'torch', name: 'PyTorch' },
                    { id: 'numpy', name: 'NumPy' },
                    { id: 'peft', name: 'PyTorch + Transformers + PEFT' },
                    { id: 'qlora', name: 'PyTorch + PEFT + bitsandbytes' },
                  ]}
                />
                <Field label="PyTorch 或 NumPy 版本" k="version" placeholder="如 2.9.1，留空自动解析" />
                <Field label="PyTorch 计算版本" k="device" list={['cpu', 'cu128', 'cu130']} />
              </div>
              <p>
                使用所选 Python 新建虚拟环境。只安装有匹配二进制包的版本。安装 GPU 版不会替你安装显卡驱动。
              </p>
            </Form>
          )}
          {env.log && <pre>{env.log}</pre>}
          {env.installing && <button onClick={() => run('stopInstall')}>停止安装</button>}
        </div>
      </Panel>
      <div className="trainGrid">
        <Panel title="手动训练与微调">
          <div className="pad stack">
            <Field label="关联项目（可独立运行）">
              <select
                value={pid}
                onChange={(e) => {
                  let n = +e.target.value
                  select(n)
                  let v = JSON.parse(d.training_profiles.find((x: any) => x.project_id === n)?.config || '{}')
                  change(v)
                  if (v.python) detect(v.python)
                }}
              >
                <option value={0}>独立训练</option>
                {options(d.projects)}
              </select>
            </Field>
            <Field label="作业名称">
              <input value={f.name ?? '本地训练'} onChange={(e) => update({ name: e.target.value })} />
            </Field>
            <Field label="框架与训练方式">
              <select
                value={k}
                onChange={(e) => update({ engine: e.target.value, lr: undefined, base: '', device: 'auto' })}
              >
                {options(engines)}
              </select>
            </Field>
            {remote ? (
              <>
                <Field label="远程账户">
                  <select value={f.account || ''} onChange={(e) => update({ account: +e.target.value })}>
                    <option value="">在 AI 资产中心配置 API 账户</option>
                    {options(
                      d.provider_accounts.filter((a: any) =>
                        ['http', 'openai', 'local'].includes(c.adapter(a))
                      )
                    )}
                  </select>
                </Field>
                <Field label="远程模型 ID">
                  <input
                    value={f.model || ''}
                    onChange={(e) => update({ model: e.target.value })}
                    placeholder={k === 'worker' ? 'tiny 或服务器已配置的基座名称' : '平台支持的可微调模型'}
                  />
                </Field>
              </>
            ) : (
              <Field label="设备">
                <select
                  value={f.device || 'auto'}
                  onChange={(e) => update({ device: e.target.value })}
                  disabled={k === 'numpy'}
                >
                  {options([
                    { id: 'auto', name: '自动选择' },
                    { id: 'cpu', name: 'CPU' },
                    { id: 'cuda', name: 'GPU · CUDA' },
                  ])}
                </select>
              </Field>
            )}
            {hasBase && (
              <PathInput
                label={k === 'lora' ? '基础权重目录（包含 tiny.pt）' : 'Hugging Face 模型目录（safetensors）'}
                value={f.base}
                set={(base: string) => update({ base })}
              />
            )}
            <PathInput
              file
              label={'训练数据 · ' + (k === 'remote' ? 'JSONL' : k === 'numpy' ? 'TXT' : 'TXT / JSONL')}
              value={f.dataset}
              set={(dataset: string) => update({ dataset })}
            />
            {!remote && <PathInput label="输出目录" value={f.out} set={(out: string) => update({ out })} />}
            <div className="two">
              {(k === 'remote'
                ? ['epochs']
                : k === 'numpy'
                  ? []
                  : ['steps', 'batch', 'lr', 'length', ...(hasBase || k === 'worker' ? ['rank'] : [])]
              ).map((x) => (
                <label key={x}>
                  {
                    (
                      {
                        epochs: '训练轮数',
                        steps: '最大步数',
                        batch: '批量大小',
                        lr: '学习率',
                        length: '序列长度',
                        rank: 'LoRA 秩',
                      } as any
                    )[x]
                  }
                  <input
                    type="number"
                    step="any"
                    value={payload()[x] ?? (x === 'lr' ? (k === 'tiny' ? 0.003 : 0.0002) : '')}
                    onChange={(e) => update({ [x]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <p>
              {!available
                ? '当前环境缺少所需框架或 CUDA 支持，请先检测或更换环境。'
                : remote
                  ? '远程上传前需单次确认，实际计费由平台决定。'
                  : k === 'tiny'
                    ? '从零训练轻量字节级模型，适合小样本实验。'
                    : '数据只在所选环境中处理。每次创建独立输出目录。'}
            </p>
            <div className="row wrap">
              <button
                className="primary"
                disabled={!available}
                onClick={() => run('train', payload(), (id: number) => id && focus(id))}
              >
                <Play />
                开始{hasBase ? '微调' : '训练'}
              </button>
              {!!pid && (
                <button onClick={() => run('profile', payload(), () => notify('已保存，任务指令可调用'))}>
                  保存为项目训练配置
                </button>
              )}
            </div>
          </div>
        </Panel>
        <div className="stack">
          <Panel title="训练作业">
            <Table
              cols={['作业', '进度', '状态']}
              rows={history.map((x: any) => [
                <button onClick={() => focus(x.id)}>
                  #{x.id} {x.name}
                </button>,
                x.step + ' / ' + (x.engine === 'remote' ? '—' : JSON.parse(x.config).steps),
                <Status s={x.status} />,
              ])}
            />
          </Panel>
          {history.length > 0 ? (
            <Loss id={job || history[0]?.id} c={c} />
          ) : (
            <Panel title="从任务调用">
              <p className="pad">
                选择项目并保存训练配置后，在新建任务里输入“开始训练模型”或“微调模型”，也可使用工作流 Train
                节点。
              </p>
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}
