@echo off
setlocal

set "APP_DIR=%~dp0app"
set "VITE_CLI=%APP_DIR%\node_modules\vite\bin\vite.js"
set "NODE_EXE="
set "NPM_CMD="

if not exist "%APP_DIR%\package.json" (
  echo Could not find the ERP app folder:
  echo   %APP_DIR%
  pause
  exit /b 1
)

if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE for /f "delims=" %%N in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%N"
if not defined NODE_EXE (
  echo Node.js is not available. Install Node.js, then double-click this file again.
  pause
  exit /b 1
)

if not exist "%VITE_CLI%" (
  if exist "%ProgramFiles%\nodejs\npm.cmd" set "NPM_CMD=%ProgramFiles%\nodejs\npm.cmd"
  if not defined NPM_CMD for /f "delims=" %%N in ('where npm.cmd 2^>nul') do if not defined NPM_CMD set "NPM_CMD=%%N"
  if not defined NPM_CMD (
    echo npm.cmd is not available. Repair the Node.js installation, then try again.
    pause
    exit /b 1
  )
  echo Installing the app dependencies for the first run...
  pushd "%APP_DIR%"
  call "%NPM_CMD%" ci
  if errorlevel 1 (
    popd
    echo Dependency installation failed. Check your network connection and try again.
    pause
    exit /b 1
  )
  popd
)

netstat -ano | findstr /R /C:":5179 .*LISTENING" >nul
if not errorlevel 1 (
  echo The ERP server is already listening on port 5179.
  start "" "http://127.0.0.1:5179/"
  exit /b 0
)

echo Starting the ERP server from:
echo   %APP_DIR%
echo.
echo Keep the "DOW ELEF ERP - Local Server" window open while using the ERP.
echo Close that server window, or press Ctrl+C in it, to stop the server.
start "DOW ELEF ERP - Local Server" /D "%APP_DIR%" "%NODE_EXE%" "%VITE_CLI%" --host 127.0.0.1 --port 5179 --strictPort
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5179/"

endlocal
