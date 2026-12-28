@echo off
title CloudAudit demo - keep this window open
cd /d "%~dp0"
echo.
echo  Starting CloudAudit. Keep this window open during the demo.
echo.

curl -s -o nul -m 5 http://localhost:3000/api/health && goto open

if exist "node_modules\.bin\next.cmd" goto deps_ok
echo Installing packages, one time only. This takes a few minutes...
call npm ci --prefer-offline --no-audit --no-fund
if errorlevel 1 goto failed
:deps_ok
echo [1/4] Starting Docker...
docker info >nul 2>&1 && goto docker_ok
start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a n=0
:wait_docker
docker info >nul 2>&1 && goto docker_ok
set /a n+=1
if %n% geq 40 goto no_docker
ping -n 4 127.0.0.1 >nul
goto wait_docker

:docker_ok
echo [2/4] Starting the test AWS and the test Linux server...
docker compose --profile test up -d moto sshd-test
set /a n=0
:wait_moto
curl -s -f -o nul -m 3 http://localhost:5000/moto-api/ && goto moto_ok
set /a n+=1
if %n% geq 30 goto no_docker
ping -n 2 127.0.0.1 >nul
goto wait_moto
:moto_ok
curl -s -o nul -X POST http://localhost:5000/moto-api/reset
set "AWS_ENDPOINT=http://localhost:5000"
node scripts\seed-moto.mjs
goto app

:no_docker
echo  WARNING: the test servers did not start. The website and saved scans
echo  still work, but new live AWS and Linux scans will not.

:app
echo [3/4] Starting the website...
start "CloudAudit server" /b cmd /c npm run dev
set /a n=0
:wait_app
curl -s -f -o nul -m 60 http://localhost:3000/api/health && goto warm
set /a n+=1
if %n% geq 60 goto failed
ping -n 3 127.0.0.1 >nul
goto wait_app

:warm
echo [4/4] Loading the main pages so they open fast...
curl -s -o nul -m 120 http://localhost:3000/
curl -s -o nul -m 120 http://localhost:3000/login

:open
start "" http://localhost:3000/login
echo.
echo  READY: http://localhost:3000/login
echo  Login details are in DEMO_CREDENTIALS.md
echo  To stop: close this window.
echo.
pause >nul
exit /b 0

:failed
echo.
echo  The website did not start. Check your internet connection, since the
echo  database is online, and read any error above.
pause
exit /b 1
