$WshShell = New-Object -comObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath('Desktop')
$Shortcut = $WshShell.CreateShortcut("$DesktopPath\orchastic Desktop.lnk")
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$Shortcut.TargetPath = "wscript.exe"
$Shortcut.Arguments = "`"$ScriptDir\orchastic.vbs`""
$Shortcut.WorkingDirectory = $ScriptDir
$Shortcut.IconLocation = "$ScriptDir\icon.ico"
$Shortcut.Description = "orchastic Desktop — Business, beautifully orchestrated."
$Shortcut.WindowStyle = 7
$Shortcut.Save()

Write-Host "orchastic Desktop icon successfully created on your Desktop!" -ForegroundColor Green
