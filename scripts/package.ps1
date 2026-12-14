$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
& ./scripts/runtime.ps1
& ./scripts/icon.ps1
$version=(Get-Content package.json -Raw |ConvertFrom-Json).version
$dir='release\win-x64'
$dst="$dir\resources\app"
New-Item -Type Directory -Force $dst |Out-Null
node scripts/brand.mjs
if($LASTEXITCODE){throw 'Branding failed'}
foreach($f in 'locales','LICENSE','LICENSES.chromium.html','*.pak','snapshot_blob.bin','v8_context_snapshot.bin','*.dll','icudtl.dat','vk_swiftshader_icd.json'){
 Copy-Item ".runtime\$f" $dir -Recurse -Force
}
foreach($f in 'core','dist','assets','migrations','training','package.json'){
 Copy-Item $f $dst -Recurse -Force
}
$base=(Resolve-Path $dir).Path
$files=Get-ChildItem $base -Recurse -File
$uninstall=@()
$include=@()
foreach($f in $files){
 $rel=$f.FullName.Substring($base.Length+1)
 if($rel.StartsWith("resources\app\dist\") -and !(Test-Path $rel.Substring(14))){continue}
 $uninstall+='Delete "$INSTDIR\'+$rel+'"'
 $include+='SetOutPath "$INSTDIR\'+(Split-Path $rel)+'"'
 $include+='File "..\release\win-x64\'+$rel+'"'
}
foreach($f in (Get-ChildItem $base -Recurse -Directory|Sort-Object FullName -Descending)){
 $uninstall+='RMDir "$INSTDIR\'+$f.FullName.Substring($base.Length+1)+'"'
}
$include|Set-Content -Encoding utf8BOM .runtime/install.nsh
$uninstall|Set-Content -Encoding utf8BOM .runtime/uninstall.nsh
& .runtime/nsis/Bin/makensis.exe /V2 "/DVERSION=$version" scripts/installer.nsi
if($LASTEXITCODE){throw 'NSIS compilation failed'}
$setup="Quaydeck-$version-Setup.exe"
@{version=$version;file=$setup;sha256=(Get-FileHash "release/$setup").Hash} |ConvertTo-Json|Set-Content -Encoding utf8NoBOM release/update.json
Get-Content release/update.json
