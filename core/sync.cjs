const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { json } = require('./connect.cjs')
// 订阅制命令行工具的登录凭据文件：只判断是否存在，不读取内容
const cliAuth = {
  Codex: ['.codex/auth.json'],
  Claude: ['.claude/.credentials.json'],
  Gemini: ['.gemini/oauth_creds.json'],
  OpenCode: ['.local/share/opencode/auth.json'],
}
// 网页站点：对应的官方 CLI、登录 Cookie 名称与默认选择器，Cookie 名称和选择器均为待实测值
const sites = {
  ChatGPT: {
    label: 'ChatGPT 网页',
    cli: 'Codex',
    domain: 'chatgpt.com',
    cookies: ['__Secure-next-auth.session-token'],
    config: {
      input: '#prompt-textarea',
      submit: 'button[data-testid="send-button"]',
      output: '[data-message-author-role="assistant"]',
    },
  },
  Claude: {
    label: 'Claude 网页',
    cli: 'Claude',
    domain: 'claude.ai',
    cookies: ['sessionKey'],
    config: {
      input: 'div.ProseMirror[contenteditable="true"]',
      submit: 'button[aria-label="Send message"]',
      output: '.font-claude-message',
    },
  },
  'Gemini Web': {
    label: 'Gemini 网页',
    cli: 'Gemini',
    domain: 'google.com',
    cookies: ['__Secure-1PSID', 'SID'],
    config: {
      input: 'rich-textarea .ql-editor',
      submit: 'button.send-button',
      output: 'message-content',
    },
  },
  Perplexity: {
    label: 'Perplexity 网页',
    domain: 'perplexity.ai',
    cookies: ['__Secure-next-auth.session-token'],
    config: {
      input: 'textarea#ask-input',
      submit: 'button[aria-label="Submit"]',
      output: '.prose',
    },
  },
}
function setup(ctx) {
  const { s, api, reg } = ctx,
    { all, one, run, event } = s,
    home = ctx.home || os.homedir(),
    scan = ctx.scan || reg.scan,
    services =
      ctx.services ||
      Object.fromEntries(
        Object.entries(reg.catalog)
          .filter(([, v]) => v[0] === 'local')
          .map(([n, v]) => [n, v[1]])
      ),
    cookies =
      ctx.cookies ||
      ((id) =>
        require('electron')
          .session.fromPartition('persist:account-' + id)
          .cookies.get({}))
  const loggedIn = (name) => (cliAuth[name] || []).some((f) => fs.existsSync(path.join(home, f)))
  const signedIn = async (id, site) =>
    (await cookies(id)).some((c) => {
      let d = c.domain.replace(/^\./, '')
      return site.cookies.includes(c.name) && (d === site.domain || d.endsWith('.' + site.domain))
    })
  let running = false
  // 不启动任何外部程序、不读取凭据内容、不读取系统浏览器
  async function sync() {
    if (running) throw Error('同步进行中')
    running = true
    try {
      let lines = []
      scan()
      for (let a of all(
        "select a.id,a.name from provider_accounts a join providers p on a.provider_id=p.id where p.adapter='cli'"
      )) {
        if (!cliAuth[a.name]) continue
        if (!loggedIn(a.name)) {
          lines.push(a.name + ' · 未登录，登录后重新同步')
          continue
        }
        s.tx(() => {
          run("update provider_accounts set status='已连接',error=null,cooldown=0,auto=1 where id=?", a.id)
          ctx.modelAdd(a.id, 'CLI 默认')
        })
        lines.push(a.name + ' · 已登录 · 已接入并开启自动调度')
      }
      for (let [name, url] of Object.entries(services)) {
        let a = one(
          'select a.id,p.adapter from provider_accounts a join providers p on a.provider_id=p.id where a.name=?',
          name
        )
        if (a && a.adapter !== 'local') continue
        try {
          if (!a) {
            await json(url + '/models')
            a = { id: reg.add({ name, adapter: 'local', url, provider: name + ' (本机)' }) }
          }
          let list = await api.probe({ id: a.id })
          run('update provider_accounts set auto=1 where id=?', a.id)
          lines.push(name + ' · 运行中 · ' + list.length + ' 个模型 · 已开启自动调度')
        } catch (e) {
          lines.push(name + ' · 未启动或不可用 · ' + e.message)
        }
      }
      for (let [name, v] of Object.entries(reg.catalog).filter(([, v]) => v[0] === 'web')) {
        let site = sites[name]
        if (!site) continue
        try {
          if (
            site.cli &&
            one(
              "select 1 from provider_accounts a join providers p on a.provider_id=p.id where a.name=? and p.adapter='cli' and a.status='已连接'",
              site.cli
            )
          ) {
            lines.push(name + ' · 已由已登录的 ' + site.cli + ' 接入')
            continue
          }
          let a = one(
            "select a.id,a.config from provider_accounts a join providers p on a.provider_id=p.id where p.adapter='web' and a.url=?",
            v[1]
          )
          if (!a)
            a = {
              id: reg.add({
                name: site.label,
                adapter: 'web',
                url: v[1],
                provider: name,
                config: site.config,
                permissions: { browser: true },
              }),
              config: JSON.stringify(site.config),
            }
          else {
            let c = JSON.parse(a.config),
              missing = ['input', 'submit', 'output'].filter((k) => !c[k])
            if (missing.length) {
              for (let k of missing) c[k] = site.config[k]
              run('update provider_accounts set config=? where id=?', JSON.stringify(c), a.id)
            }
          }
          if (await signedIn(a.id, site)) {
            s.tx(() => {
              run("update provider_accounts set status='已打开',error=null,cooldown=0 where id=?", a.id)
              ctx.modelAdd(a.id, '网页默认')
            })
            lines.push(name + ' · 应用内会话已登录 · 已接入')
          } else {
            run("update provider_accounts set status='未验证' where id=? and status='已打开'", a.id)
            await Promise.race([api.web({ id: a.id }), new Promise((r) => setTimeout(r, 10000).unref())])
            lines.push(name + ' · 需要登录一次 · 已打开登录窗口')
          }
        } catch (e) {
          lines.push(name + ' · ' + e.message)
        }
      }
      event('同步', lines.join('；'))
      return { lines }
    } finally {
      running = false
    }
  }
  Object.assign(ctx, { sync })
  Object.assign(api, {
    sync: async () => {
      let r = await sync()
      if (ctx.win)
        await require('electron').dialog.showMessageBox(ctx.win, {
          type: 'info',
          message: '同步本机登录完成',
          detail: r.lines.join('\n'),
        })
      return r
    },
  })
}
module.exports = setup
