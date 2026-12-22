$WshShell = New-Object -comObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath('Desktop')
$Shortcut = $WshShell.CreateShortcut("$DesktopPath\Easitude Desktop.lnk")
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$Shortcut.TargetPath = "wscript.exe"
$Shortcut.Arguments = "`"$ScriptDir\Easitude.vbs`""
$Shortcut.WorkingDirectory = $ScriptDir
$Shortcut.IconLocation = "$ScriptDir\icon.ico"
$Shortcut.Description = "Easitude Desktop — Local Automation & Lead Generation Engine"
$Shortcut.WindowStyle = 7
$Shortcut.Save()

Write-Host "Easitude Desktop icon successfully created on your Desktop!" -ForegroundColor Green
