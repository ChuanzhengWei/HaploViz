@echo off
setlocal
cd /d "%~dp0"
set "PYTHONPATH=%CD%\src"

where py >nul 2>&1
if not errorlevel 1 (
  py -3 -m unittest discover -s tests -v
  exit /b %errorlevel%
)

python -m unittest discover -s tests -v
