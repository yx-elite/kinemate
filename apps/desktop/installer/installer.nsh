; What Kinemate's Windows installer does in its own way. electron-builder reads this file before its own script and
; calls the macros named custom...: see its templates/nsis folder.
;
; Its own way is slow for an app of thousands of files, because a virus scanner looks at each one: it moves the old
; version away file by file and deletes it, unpacks the new one into the temp folder, and then copies it all to its
; place. Here whole folders are moved instead, and each file is written once.

; The two lines electron-builder leaves out when customCheckAppRunning is there. They need its plugins, so not earlier.
!macro customHeader
  !include "getProcessInfo.nsh"
  Var pid
!macroend

!macro customCheckAppRunning
  ; The usual check: closes a Kinemate that still runs.
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING

  !ifndef BUILD_UNINSTALLER
    ; Nearly all files of the old version are in its resources folder. It goes away in one move, before the old
    ; version's uninstaller comes for the rest, and is deleted with the installer's temp folder, once Kinemate is open.
    ; When it can't be moved, such as from another disk, the uninstaller takes it away as before. So it does when the disk
    ; is nearly full: both versions need room at the same time here, and the unpacker never says that it ran out of it.
    ; In MB, because a large disk has too many KB for a number here.
    ${GetRoot} "$INSTDIR" $R1
    ${DriveSpace} "$R1\" "/D=F /S=M" $R2
    ${if} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
    ${andIf} $R2 > 1500
      Rename "$INSTDIR\resources" "$PLUGINSDIR\old-resources"
      ClearErrors
    ${endif}

    ; electron-builder has no setting for how the app is unpacked, so its macro makes way for ours. Here, because its
    ; own one is read just before this and used just after. The build stops when it is no longer there.
    !macroundef extractUsing7za
    ; With "\", on a Mac too: on Windows the builder finds no file after a "/".
    !include "${PROJECT_DIR}\installer\unpack.nsh"
  !endif
!macroend

; After the old version's uninstaller ran. The same as electron-builder's own, but an old version that has to stay
; gets its resources back first.
!macro customUnInstallCheck
  ${if} ${Errors}
    DetailPrint "The old version's uninstaller could not start."
  ${elseif} $R0 != 0
    Rename "$PLUGINSDIR\old-resources" "$INSTDIR\resources"
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"
    SetErrorLevel 2
    Quit
  ${endif}
!macroend
