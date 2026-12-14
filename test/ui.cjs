const fs = require('node:fs'),
  path = require('path'),
  os = require('os'),
  assert = require('node:assert/strict')
let playwright
try {
  playwright = require('playwright')
} catch {
  playwright = require(
    path.join(
      os.homedir(),
      '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
    )
  )
}
;(async () => {
  let dir = fs.mkdtempSync(path.resolve('.runtime/acc-ui-')),
    folder = fs.mkdtempSync(path.resolve('.runtime/项目空间-'))
  let binary = process.argv[2],
    app = await playwright._electron.launch({
      executablePath: binary || path.resolve('.runtime/electron.exe'),
      args: binary ? ['--user-data-dir=' + dir] : ['.'],
      env: { ...process.env, ACC_TEST_DIR: dir },
      timeout: 20000,
    })
  try {
    let w = await app.firstWindow(),
      errors = []
    w.setDefaultTimeout(7000)
    w.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    w.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) console.log(m.type(), m.text().slice(0, 250))
    })
    let btn = (name) => w.getByRole('button', { name, exact: true }).first(),
      nav = (i) => w.locator('nav button').nth(i).click(),
      shot = async (n) => w.screenshot({ path: path.resolve('.runtime/acc-' + n + '.png') })
    await w.locator('h1').waitFor()
    assert.equal(await w.title(), 'Quaydeck')
    // 未进入测试模式会写入正式数据目录，必须立即失败
    assert.equal((await w.evaluate(() => window.center.call('state'))).dir, dir)
    console.log(w.url(), await w.locator('h1').textContent(), await w.locator('nav button').count())
    await w.evaluate(async () => {
      await window.center.call('scan')
      await window.center.call('telemetry')
    })
    await w.waitForTimeout(1800)
    await shot('desktop')
    await btn('新建项目').click()
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ filePaths: [folder] })
    }, folder)
    await btn('选择文件夹').click()
    await w.waitForFunction((v)=>document.querySelector('[name=root]')?.value===v,folder)
    assert.equal(await w.locator('[name=root]').inputValue(), folder)
    await w.locator('[name=name]').fill('验收工程')
    await w.locator('[name=goal]').fill('验证文件夹选择和项目隔离')
    await shot('project')
    await btn('创建项目').click()
    await w.locator('.dialog').waitFor({ state: 'hidden' })
    await w.getByText('验收工程', { exact: true }).last().waitFor()
    await btn('新建任务').click()
    await w.locator('select[name=mode]').selectOption('TEAM')
    await btn('关闭').click()
    for (let i = 1; i < 13; i++) {
      await nav(i)
      await w.waitForTimeout(100)
      assert.ok(await w.locator('h1').innerText())
      if (i === 2) await shot('monitor')
      if (i === 8) {
        await w.getByText('torch 2.12.1', { exact: true }).waitFor({ timeout: 30000 })
        await shot('training')
        let dataset = path.join(folder, 'corpus.txt')
        fs.writeFileSync(dataset, 'hello world\\n'.repeat(20))
        await app.evaluate(({ dialog }, dataset) => {
          dialog.showMessageBox = async () => ({ response: 1 })
          dialog.showOpenDialog = async () => ({ filePaths: [dataset] })
        }, dataset)
        await w.locator('.trainGrid select').nth(1).selectOption('numpy')
        await btn('选择文件').click()
        await app.evaluate(({ dialog }, folder) => {
          dialog.showOpenDialog = async () => ({ filePaths: [folder] })
        }, folder)
        await btn('选择文件夹').click()
        await btn('开始训练').click()
        await w.locator('.trainGrid').getByText('完成', { exact: true }).first().waitFor({ timeout: 30000 })
        await shot('trained')
        await btn('保存为项目训练配置').click()
        await btn('新建任务').click()
        await w.locator('textarea[name=goal]').fill('开始训练模型')
        await w.getByText('已识别训练意图').waitFor()
        await btn('启动任务').click()
        await w.locator('td').getByText('TRAIN', { exact: true }).waitFor()
        await w.locator('tbody tr').first().getByText('完成', { exact: true }).waitFor({ timeout: 30000 })
        console.log('Manual and instruction training passed')
      }
      if (i === 12) {
        await btn('冰川白').click()
        await shot('themes')
        await nav(0)
        await shot('light')
        await w.reload()
        await w.locator('h1').waitFor()
        assert.equal(await w.locator('html').getAttribute('data-theme'), 'frost')
        await nav(12)
        await btn('石墨青柠').click()
      }
      if (i === 7) {
        await btn('Start').click()
        await btn('End').click()
        await w.locator('.check input').first().check()
        await w.locator('[placeholder="工作流名称 / 目标"]').fill('流程测试')
        await btn('保存工作流').click()
        await w.locator('td').getByText('流程测试').waitFor()
        await w.locator('td button').last().click()
        await w.locator('h1').getByText('任务调度').waitFor()
      }
    }
    await nav(6)
    let runID = await w.evaluate(async () => {
      let api = window.center,
        project = (await api.call('state')).projects[0].id
      let id = await api.call('save', {
        name: '文件测试',
        project,
        nodes: [
          {
            type: 'File',
            id: '1',
            name: 'file',
            parents: [],
            action: { type: 'File', path: 'test.md', content: 'example' },
          },
        ],
      })
      return api.call('flow', { id })
    })
    await w.locator('tr').filter({ hasText: '文件测试' }).getByText('查看进度').click()
    await w.locator('button').filter({ hasText: 'test.md' }).first().click()
    await w.locator('.diff button').first().click()
    await w.locator('[placeholder="本行修改意见"]').fill('Add a title')
    await btn('加入批注').click()
    await w.getByText(/example → Add a title/).waitFor()
    await shot('diff')
    await btn('关闭').click()
    console.log('Review UI passed', runID)
    await nav(0)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(850, 720))
    await w.waitForTimeout(400)
    await shot('small')
    console.log('UI OK', dir, errors)
    assert.equal(errors.length, 0)
  } finally {
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
