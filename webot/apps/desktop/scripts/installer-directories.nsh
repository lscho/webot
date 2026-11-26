!include "LogicLib.nsh"

Var webotFinalDirectory
Var webotNewDirectory
Var webotOldDirectory
Var webotOldMoved
Var webotNewMoved
Var webotDirectoryError
Var webotDirectorySource
Var webotDirectoryDestination
Var webotRestoreError
Var webotDirectoryLogDirectory
Var webotRecoveryStopped

; MoveFileEx preserves the destination and exposes the Windows error before rollback changes it.
; Open files inside a directory can make its rename return access denied (5).
!macro webotDirectoryOperation SOURCE DESTINATION RESULT PHASE
  Push $0
  Push $1
  Push $2
  StrCpy $0 0
  ${Do}
    ${If} "${DESTINATION}" == ""
      System::Call 'kernel32::RemoveDirectoryW(w "${SOURCE}") i.r1 ?e'
    ${Else}
      System::Call 'kernel32::MoveFileExW(w "${SOURCE}", w "${DESTINATION}", i 0) i.r1 ?e'
    ${EndIf}
    Pop ${RESULT}
    ${If} "${DESTINATION}" == ""
      ${If} ${RESULT} == 2
      ${OrIf} ${RESULT} == 3
        StrCpy $1 1
      ${EndIf}
    ${EndIf}
    ${If} $1 != 0
      StrCpy ${RESULT} 0
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $2 "$PLUGINSDIR\directory-operations.log" a
    ${IfNot} ${Errors}
      FileSeek $2 0 END
      FileWrite $2 "${PHASE}: Windows error: ${RESULT}$\r$\n"
      FileClose $2
    ${EndIf}
    ${If} ${RESULT} != 5
    ${AndIf} ${RESULT} != 32
    ${AndIf} ${RESULT} != 33
      ${ExitDo}
    ${EndIf}
    IntOp $0 $0 + 1
    ${If} $0 >= 10
      ${ExitDo}
    ${EndIf}
    IntOp $1 $0 * 250
    Sleep $1
  ${Loop}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro webotReportDirectoryFailure
  ${If} $webotRestoreError != 0
    StrCpy $webotRecoveryStopped "1"
  ${EndIf}
  !ifmacrodef customInstallerDirectoryFailed
    !insertmacro customInstallerDirectoryFailed
  !else
    DetailPrint "Directory operation failed ($webotDirectoryError): $webotDirectorySource -> $webotDirectoryDestination; restore error: $webotRestoreError"
  !endif
!macroend

!macro webotExtractPayload FILE
  !ifmacrodef customInstallerExtract
    !insertmacro customInstallerExtract "${FILE}"
  !else
    nsExec::ExecToStack '"$PLUGINSDIR\webot-7za.exe" x -y -bd -bb0 "-o$INSTDIR" "${FILE}"'
    Pop $R0
    Pop $R1
  !endif
  ${If} $R0 != 0
    DetailPrint $R1
    Call webotRollbackDirectories
    !ifmacrodef customInstallerExtractFailed
      !insertmacro customInstallerExtractFailed "${FILE}"
    !else
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)" /SD IDOK
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro webotStageApplication
  !ifdef WEBOT_INSTALLER_LOG_DIR
    ; electron-builder defines the cache name after including our function bodies, before this section expands.
    StrCpy $webotDirectoryLogDirectory "${WEBOT_INSTALLER_LOG_DIR}"
  !endif
  StrCpy $webotFinalDirectory $INSTDIR
  System::Call 'ole32::CoCreateGuid(g .r0) i .r1'
  ${If} $1 != 0
    SetErrorLevel 2
    Quit
  ${EndIf}
  StrCpy $webotNewDirectory "$INSTDIR.new-$0"
  StrCpy $webotOldDirectory "$INSTDIR.old-$0"
  StrCpy $webotOldMoved ""
  StrCpy $webotNewMoved ""
  StrCpy $webotDirectoryError 0
  StrCpy $webotRestoreError 0
  StrCpy $webotRecoveryStopped ""
  ClearErrors
  CreateDirectory $webotNewDirectory
  ${If} ${Errors}
    SetErrorLevel 2
    Quit
  ${EndIf}
  File /oname=$PLUGINSDIR\webot-7za.exe "${WEBOT_SEVENZIP_PATH}"
  StrCpy $INSTDIR $webotNewDirectory
  SetOutPath $INSTDIR
  !insertmacro installApplicationFiles
  !ifdef WEBOT_SEVENZIP_LICENSE_DIR
    File /oname=7zip-installer-LICENSE.txt "${WEBOT_SEVENZIP_LICENSE_DIR}\LICENSE.txt"
    File /oname=7zip-installer-COPYING.txt "${WEBOT_SEVENZIP_LICENSE_DIR}\COPYING"
  !endif
  !ifdef UNINSTALLER_ICON
    File /oname=uninstallerIcon.ico "${UNINSTALLER_ICON}"
  !endif
  StrCpy $INSTDIR $webotFinalDirectory
  SetOutPath $PLUGINSDIR
!macroend

Function .onGUIEnd
  Call webotCleanupDirectories
FunctionEnd

Function webotCleanupDirectories
  ${If} $webotRecoveryStopped == "1"
    Return
  ${EndIf}
  ${If} $webotFinalDirectory != ""
    Call webotRollbackDirectories
  ${EndIf}
FunctionEnd

; Only directories created or renamed by this installer are removed during rollback.
Function webotRollbackDirectories
  SetOutPath $PLUGINSDIR
  ${If} $webotNewMoved == "1"
    RMDir /r "\\?\$webotFinalDirectory"
    StrCpy $webotNewMoved ""
  ${EndIf}
  ${If} $webotOldMoved == "1"
    !insertmacro webotDirectoryOperation "$webotOldDirectory" "$webotFinalDirectory" $webotRestoreError "restore"
    ${If} $webotRestoreError != 0
      ; Leave the complete backup in place if another process prevents restoration.
      DetailPrint $webotOldDirectory
      RMDir /r "\\?\$webotNewDirectory"
      Return
    ${EndIf}
    StrCpy $webotOldMoved ""
  ${EndIf}
  ${If} $webotNewDirectory != ""
    RMDir /r "\\?\$webotNewDirectory"
  ${EndIf}
  StrCpy $INSTDIR $webotFinalDirectory
FunctionEnd

Function webotPromoteDirectories
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 2
  !endif
  ; SetOutPath opens a directory handle; release it before either rename.
  SetOutPath $PLUGINSDIR
  ClearErrors
  ${If} ${FileExists} "$webotFinalDirectory\*.*"
    StrCpy $webotDirectorySource $webotFinalDirectory
    StrCpy $webotDirectoryDestination $webotOldDirectory
    !insertmacro webotDirectoryOperation "$webotDirectorySource" "$webotDirectoryDestination" $webotDirectoryError "backup"
    ${If} $webotDirectoryError != 0
      Call webotRollbackDirectories
      !insertmacro webotReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
    StrCpy $webotOldMoved "1"
  ${Else}
    ; NSIS can create the destination before the install section starts.
    StrCpy $webotDirectorySource $webotFinalDirectory
    StrCpy $webotDirectoryDestination ""
    !insertmacro webotDirectoryOperation "$webotDirectorySource" "" $webotDirectoryError "remove-empty"
    ${If} $webotDirectoryError != 0
      Call webotRollbackDirectories
      !insertmacro webotReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
  ${EndIf}
  ClearErrors
  StrCpy $webotDirectorySource $webotNewDirectory
  StrCpy $webotDirectoryDestination $webotFinalDirectory
  !insertmacro webotDirectoryOperation "$webotDirectorySource" "$webotDirectoryDestination" $webotDirectoryError "promote"
  ${If} $webotDirectoryError != 0
    Call webotRollbackDirectories
    !insertmacro webotReportDirectoryFailure
    SetErrors
    Return
  ${EndIf}
  StrCpy $webotNewMoved "1"
  SetOutPath $webotFinalDirectory
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 3
  !endif
  ClearErrors
FunctionEnd

!macro webotFinishDirectories
  StrCpy $webotNewMoved ""
  ${If} $webotOldMoved == "1"
    RMDir /r "\\?\$webotOldDirectory"
    StrCpy $webotOldMoved ""
  ${EndIf}
!macroend
