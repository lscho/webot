@echo off
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\..\..\..\Webot.exe" --expose-internals "%~dp0..\..\..\app.asar\webot\node_modules\@webot\webot-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
