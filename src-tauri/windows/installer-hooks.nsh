!include "Win\RestartManager.nsh"

; The stock Tauri check also runs after our hooks. Use graceful shutdown if
; the installed app opens during the gap between the two checks.
!undef RmForceShutdown
!define RmForceShutdown 0

!macro WindockerCheckInstalledBinary operation
  IfFileExists "$INSTDIR\${MAINBINARYNAME}.exe" 0 windocker_done_${operation}

  Push $0
  Push $R0

  windocker_retry_${operation}:
    !insertmacro RestartManager_StartSession $R0
    ${If} $R0 == ""
      StrCpy $0 1603
    ${Else}
      !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
      ${If} $0 = 0
        System::Call 'RSTRTMGR::RmGetList(i R0, *i 0, *i 0, p 0, *i 0) i .r0'
      ${EndIf}
      !insertmacro RestartManager_EndSession $R0
    ${EndIf}

    ${If} $0 != 0
      ${If} $0 = 234 ; ERROR_MORE_DATA
        StrCpy $0 "Quit ${PRODUCTNAME} from its notification-area menu to restore the Windows taskbar and finish saving. Then retry ${operation}."
        SetErrorLevel 32 ; ERROR_SHARING_VIOLATION
      ${Else}
        StrCpy $0 "Windows could not check whether the installed ${PRODUCTNAME} is in use. Quit ${PRODUCTNAME} and retry ${operation}."
        SetErrorLevel 1603 ; ERROR_INSTALL_FAILURE
      ${EndIf}
      DetailPrint "$0"

      ${If} ${Silent}
      ${OrIf} $PassiveMode = 1
        Abort
      ${EndIf}

      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$0" IDRETRY windocker_retry_${operation}
      Abort
    ${EndIf}

    SetErrorLevel 0
    Pop $R0
    Pop $0

  windocker_done_${operation}:
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro WindockerCheckInstalledBinary setup
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro WindockerCheckInstalledBinary uninstall
!macroend
