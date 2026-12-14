const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { realExe } = require('../core/registry.cjs')
test('启动脚本解析到真实可执行文件', () => {
  let root = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-reg-')),
    bin = path.join(root, 'bin')
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(root, 'App.exe'), '')
  fs.writeFileSync(
    path.join(bin, 'code.cmd'),
    '@echo off\r\n"%~dp0..\\App.exe" "%~dp0..\\out\\cli.js" %*\r\n'
  )
  fs.writeFileSync(path.join(bin, 'app.cmd'), '@echo off\r\nset "X=%~dp0code.cmd"\r\n"%X%" %*\r\n')
  assert.equal(realExe(path.join(bin, 'code.cmd')), path.join(root, 'App.exe'))
  assert.equal(realExe(path.join(bin, 'app.cmd')), path.join(root, 'App.exe'))
  assert.equal(realExe(path.join(bin, 'missing.cmd')), '')
})
