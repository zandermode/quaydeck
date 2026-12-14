Unicode true
!include MUI2.nsh
!include FileFunc.nsh
!include LogicLib.nsh
Name "Quaydeck"
OutFile "..\release\Quaydeck-${VERSION}-Setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Quaydeck"
InstallDirRegKey HKCU "Software\Quaydeck" "Path"
Icon "..\assets\center.ico"
UninstallIcon "..\assets\center.ico"
SetCompressor /SOLID lzma
SetCompressorDictSize 16
!define MUI_ABORTWARNING
!define MUI_ICON "..\assets\center.ico"
!define MUI_UNICON "..\assets\center.ico"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Quaydeck.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\Quaydeck"
Section "安装"
!include "..\.runtime\install.nsh"
SetOutPath "$INSTDIR"
Var /GLOBAL opts
Var /GLOBAL isolated
${GetParameters} $opts
ClearErrors
${GetOptions} $opts "/ISOLATED" $isolated
${IfNot} ${Errors}
  Return
${EndIf}
WriteUninstaller "$INSTDIR\Uninstall.exe"
CreateShortcut "$DESKTOP\Quaydeck.lnk" "$INSTDIR\Quaydeck.exe" "" "$INSTDIR\resources\app\assets\center.ico"
CreateShortcut "$SMPROGRAMS\Quaydeck.lnk" "$INSTDIR\Quaydeck.exe" "" "$INSTDIR\resources\app\assets\center.ico"
WriteRegStr HKCU "Software\Quaydeck" "Path" "$INSTDIR"
WriteRegStr HKCU "${REG}" "DisplayName" "Quaydeck"
WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\resources\app\assets\center.ico"
SectionEnd
Section "Uninstall"
!include "..\.runtime\uninstall.nsh"
Delete "$DESKTOP\Quaydeck.lnk"
Delete "$SMPROGRAMS\Quaydeck.lnk"
Delete "$INSTDIR\Uninstall.exe"
DeleteRegKey HKCU "${REG}"
DeleteRegKey HKCU "Software\Quaydeck"
RMDir "$INSTDIR"
SectionEnd
