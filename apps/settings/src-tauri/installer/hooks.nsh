; The dock (windocker.exe) is a bundled sidecar, not the Tauri main binary, so the
; installer stops and starts it itself.
!include "${__FILEDIR__}\taskbar.nsh"
!define WINDOCKER_INSTALLER_DIRECTORY "${__FILEDIR__}"
!include "${__FILEDIR__}\privacy-preferences.nsh"

; Quits the dock, gives the Windows taskbar back and waits for every
; windocker.exe (dock and watchdog) to exit, so its file can be replaced.
!macro WINDOCKER_STOP_DOCK
  ${If} ${FileExists} "$INSTDIR\windocker.exe"
    ExecWait '"$INSTDIR\windocker.exe" --quit'
  ${EndIf}
  StrCpy $WindockerDockStopped 0
  StrCpy $R8 0
  ${Do}
    nsis_tauri_utils::FindProcessCurrentUser "windocker.exe"
    Pop $R9
    ${If} $R9 <> 0
      StrCpy $WindockerDockStopped 1
      ${Break}
    ${EndIf}
    ${If} $R8 >= 50
      ; Still running after 5 s: force it, then verify it really stopped.
      nsis_tauri_utils::KillProcessCurrentUser "windocker.exe"
      Pop $R9
      Sleep 300
      nsis_tauri_utils::FindProcessCurrentUser "windocker.exe"
      Pop $R9
      ${If} $R9 <> 0
        StrCpy $WindockerDockStopped 1
      ${EndIf}
      ${Break}
    ${EndIf}
    Sleep 100
    IntOp $R8 $R8 + 1
  ${Loop}
  StrCpy $WindockerTaskbarRestored 0
  ${If} $WindockerDockStopped = 1
    !insertmacro WINDOCKER_RESTORE_TASKBAR
  ${EndIf}
  !insertmacro WINDOCKER_FREE_HOOK
  !insertmacro WINDOCKER_STOP_SETTINGS
!macroend

; Settings (windocker-settings.exe, the main binary) may still be running: the
; window an update was started from, or a background update the dock began.
; Only the dock, its helpers or Settings itself start it, and they are gone
; by now, so once stopped it stays stopped. Left to the template's Restart
; Manager check instead, a copy it could not end aborted the install with
; "Failed to kill Windocker" (issue #286).
!macro WINDOCKER_STOP_SETTINGS
  StrCpy $R8 0
  ${Do}
    nsis_tauri_utils::FindProcessCurrentUser "windocker-settings.exe"
    Pop $R9
    ${If} $R9 <> 0
    ${OrIf} $R8 >= 30
      ${Break}
    ${EndIf}
    nsis_tauri_utils::KillProcessCurrentUser "windocker-settings.exe"
    Pop $R9
    Sleep 100
    IntOp $R8 $R8 + 1
  ${Loop}
!macroend

; The genie's hook DLL is loaded into other programs while the dock runs.
; They let go of it once the dock has quit and they handle a message, which
; it prompts, but an idle one may still hold it. A file in use can be renamed,
; though not replaced or deleted: move it aside, so the new copy can be
; written, and delete it (and any left from earlier runs) where possible.
!macro WINDOCKER_FREE_HOOK
  Push $9
  Delete "$INSTDIR\windocker_hook.*.old"
  ${If} ${FileExists} "$INSTDIR\windocker_hook.dll"
    System::Call 'kernel32::GetTickCount() i.r9'
    Rename "$INSTDIR\windocker_hook.dll" "$INSTDIR\windocker_hook.$9.old"
    Delete "$INSTDIR\windocker_hook.$9.old"
  ${EndIf}
  ClearErrors
  Pop $9
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro WINDOCKER_STOP_DOCK
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $WindockerPrivacyOffline = 1
    Push "$APPDATA\Windocker"
    Call WindockerApplyPrivacyPreferences
    ${If} ${Errors}
      Abort "Could not save privacy preferences. Windocker has not been started."
    ${EndIf}
  ${EndIf}
  ; Updates keep whatever the user chose in Settings.
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\windocker.exe" --autostart on'
  ${EndIf}
  ; Unelevated, even if the installer was run as administrator.
  nsis_tauri_utils::RunAsUser "$INSTDIR\windocker.exe" ""
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro WINDOCKER_STOP_DOCK
  ${If} $WindockerTaskbarRestored <> 1
    SetErrorLevel 2
    Abort "Windows taskbar restoration could not be verified. Uninstall stopped before removing Windocker or recovery data. Retry when Explorer is responding."
  ${EndIf}
  ; Removes the logon task (and an older Run entry), which would otherwise
  ; keep pointing at the deleted windocker.exe. Updates keep it.
  ${If} $UpdateMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\windocker.exe"
    ExecWait '"$INSTDIR\windocker.exe" --autostart off'
    ; Claude Code would keep calling the deleted file.
    ExecWait '"$INSTDIR\windocker.exe" --remove-claude-hooks'
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    SetShellVarContext current
    ; Never erase a recovery record unless restoration has been confirmed.
    ${If} $WindockerTaskbarRestored = 1
      RmDir /r "$LOCALAPPDATA\Windocker"
    ${EndIf}
    ; Where Windocker remembers that it starts with Windows.
    DeleteRegKey HKCU "Software\Windocker"
    ${If} $DeleteAppDataCheckboxState = 1
      RmDir /r "$APPDATA\Windocker"
    ${EndIf}
  ${EndIf}
!macroend
