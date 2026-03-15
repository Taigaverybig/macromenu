@echo off
powershell -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$s = $ws.CreateShortcut([System.IO.Path]::Combine($env:USERPROFILE, 'Desktop', 'MacroMenu.lnk'));" ^
  "$s.TargetPath = '%~dp0release\win-unpacked\MacroMenu.exe';" ^
  "$s.WorkingDirectory = '%~dp0release\win-unpacked';" ^
  "$s.Description = 'MacroMenu - Recipe & Macro Tracker';" ^
  "$s.Save()"
echo.
echo  MacroMenu shortcut added to your Desktop!
echo  You can close this window.
echo.
pause
