@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>&1
if not errorlevel 1 (
  py -3 start_web.py
  exit /b %errorlevel%
)

where python >nul 2>&1
if not errorlevel 1 (
  python start_web.py
  exit /b %errorlevel%
)

echo.
echo [HaploViz] Python 3 was not found.
echo Install Python 3.10 or newer and try again.
echo.
pause
exit /b 1
