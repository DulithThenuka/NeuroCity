@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || goto fail
)
call .venv\Scripts\activate.bat || goto fail
python -m pip install -r requirements.txt || goto fail
call npm --prefix web ci || goto fail
call npm --prefix web run build || goto fail
echo Open http://127.0.0.1:8000 when startup finishes
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
exit /b %errorlevel%
:fail
echo Setup failed. Check Python 3.12, Node 22.12+ and your network.
pause
exit /b 1
