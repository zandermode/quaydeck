$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
New-Item -Type Directory -Path .runtime -Force | Out-Null
function Expand-VerifiedPackage($file,$url,$sha,$dest) {
  if(!(Test-Path $file)){ Invoke-WebRequest -Uri $url -OutFile $file }
  if((Get-FileHash $file).Hash -ne $sha){throw "Checksum mismatch: $file"}
  New-Item -Type Directory -Path $dest -Force | Out-Null
  tar.exe -xf $file -C $dest
  if ($LASTEXITCODE){throw 'Failed to unpack archive'}
}
if(!(Test-Path .runtime/electron.exe)){
  $zip=Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter electron-v40.10.2-win32-x64.zip -ErrorAction SilentlyContinue |Select-Object -First 1
  $file=if($zip){$zip.FullName}else{'.runtime/electron.zip'}
  Expand-VerifiedPackage $file 'https://github.com/electron/electron/releases/download/v40.10.2/electron-v40.10.2-win32-x64.zip' '25EA6CFDC06DEBA58DAFA6A3FC1FBD6DCDA9E06A14035150EE1D9F73BCA2E651' '.runtime'
}
if(!(Test-Path .runtime/nsis/Bin/makensis.exe)){
  Expand-VerifiedPackage '.runtime/nsis.7z' 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z' '9877DF902530F96357D13A7A31AE2B9DF67F48B11FFC9A1700A7C961574EC5FA' '.runtime/nsis'
}
