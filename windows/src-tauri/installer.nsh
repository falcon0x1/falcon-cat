; The installer may stop a running cat before it can tidy up after itself,
; so give the normal pointers back here (0x57 = SPI_SETCURSORS).
!macro NSIS_HOOK_POSTINSTALL
  System::Call 'user32::SystemParametersInfoW(i 0x57, i 0, p 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  System::Call 'user32::SystemParametersInfoW(i 0x57, i 0, p 0, i 0)'
!macroend
