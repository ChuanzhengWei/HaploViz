@echo off
setlocal
title Stop HaploViz Web Service

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$connections = @(Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue);" ^
  "if ($connections.Count -eq 0) { Write-Host '[HaploViz] Port 4173 is not in use. The Web service is already stopped.'; exit 0 };" ^
  "$stopped = 0;" ^
  "$ownerIds = @($connections.OwningProcess | Sort-Object -Unique);" ^
  "foreach ($ownerId in $ownerIds) {" ^
  "  $process = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $ownerId);" ^
  "  $commandLine = [string]$process.CommandLine;" ^
  "  $isHaploViz = (($commandLine -match '(?i)HaploViz.*vite') -or ($commandLine -match '(?i)start_web\.py'));" ^
  "  if ($isHaploViz) {" ^
  "    Stop-Process -Id $ownerId -ErrorAction Stop;" ^
  "    Write-Host ('[HaploViz] Stopped PID ' + $ownerId + ': ' + $process.Name);" ^
  "    $stopped++;" ^
  "  } else {" ^
  "    Write-Host ('[HaploViz] Safety check refused to stop PID ' + $ownerId + ': ' + $commandLine);" ^
  "  }" ^
  "};" ^
  "Start-Sleep -Milliseconds 400;" ^
  "$remaining = @(Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue);" ^
  "if ($remaining.Count -eq 0) { Write-Host '[HaploViz] Port 4173 has been released.'; exit 0 };" ^
  "if ($stopped -eq 0) { Write-Host '[HaploViz] No matching HaploViz service was stopped.' };" ^
  "Write-Host '[HaploViz] Port 4173 is still occupied.';" ^
  "exit 1"

set "HAPLOVIZ_STOP_RESULT=%errorlevel%"
echo.
pause
exit /b %HAPLOVIZ_STOP_RESULT%
