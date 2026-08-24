@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>&1
if not errorlevel 1 (
  py -3 -m pip install -r requirements.txt
  exit /b %errorlevel%
)

where python >nul 2>&1
if not errorlevel 1 (
  python -m pip install -r requirements.txt
  exit /b %errorlevel%
)

echo [HaploViz] Python 3 was not found.
pause
exit /b 1
