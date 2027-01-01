; Takes the place of electron-builder's extractUsing7za (see installer.nsh). The app is unpacked beside its place and
; moved there in one step, so an install that is stopped in the middle never leaves half an app there. Beside it, and
; not in the temp folder: that one may be on another disk, and its files may have other rights.
!macro extractUsing7za FILE
  RMDir /r "$INSTDIR.new"
  SetOutPath "$INSTDIR.new"
  Nsis7z::Extract "${FILE}"
  ; Windows moves no folder that a program stands in.
  SetOutPath "$PLUGINSDIR"

  ; A virus scanner may still hold one of the new files for a moment, and then the folder can't be moved yet.
  ${for} $R1 1 20
    ; Only when it is empty, as it is once the old version is gone.
    RMDir "$INSTDIR"
    ClearErrors
    Rename "$INSTDIR.new" "$INSTDIR"
    ${ifnot} ${Errors}
      ${break}
    ${endif}
    Sleep 500
  ${next}
  SetOutPath "$INSTDIR"

  ; Something else is in its place, such as a file that is in use. So the files are copied there, and as a last resort
  ; unpacked over it, both as electron-builder does.
  ${if} ${FileExists} "$INSTDIR.new\*.*"
    ClearErrors
    CopyFiles /SILENT "$INSTDIR.new\*" "$INSTDIR"
    ${if} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDRETRY IDRETRY +2
      Quit
      Nsis7z::Extract "${FILE}"
    ${endif}
    RMDir /r "$INSTDIR.new"
  ${endif}
!macroend
