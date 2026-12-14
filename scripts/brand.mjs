import { NtExecutable, NtExecutableResource } from 'pe-library'
import { Resource, Data } from 'resedit'
import fs from 'node:fs'
const { version, productName } = JSON.parse(fs.readFileSync('package.json'))
const path = 'release/win-x64/' + productName + '.exe'
const exe = NtExecutable.from(fs.readFileSync('.runtime/electron.exe'), { ignoreCert: true })
const res = NtExecutableResource.from(exe)
const icons = Data.IconFile.from(fs.readFileSync('assets/center.ico')).icons.map((i) => i.data)
for (let g of Resource.IconGroupEntry.fromEntries(res.entries))
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, icons)
for (let vi of Resource.VersionInfo.fromEntries(res.entries)) {
  vi.setFileVersion(...version.split('.').map(Number), 0, 1033)
  vi.setProductVersion(...version.split('.').map(Number), 0, 1033)
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      ProductName: productName,
      FileDescription: productName,
      InternalName: productName,
      OriginalFilename: productName + '.exe',
      CompanyName: productName,
    }
  )
  vi.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync(path, Buffer.from(exe.generate()))
