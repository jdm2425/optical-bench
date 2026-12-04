@echo off
setlocal
where py >nul 2>&1
if not errorlevel 1 (
  py -3 "%~dp0serve.py" --open %*
) else if exist "%LOCALAPPDATA%\Programs\Python\Launcher\py.exe" (
  "%LOCALAPPDATA%\Programs\Python\Launcher\py.exe" -3 "%~dp0serve.py" --open %*
) else (
  python "%~dp0serve.py" --open %*
)
if errorlevel 1 pause
