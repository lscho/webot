@echo off
setlocal DisableDelayedExpansion
set "signTool=%WEBOT_DESKTOP_WINDOWS_SIGNTOOL%"
set "certificateFile=%WEBOT_DESKTOP_WINDOWS_CER_FILE%"
set "tokenPin=%WEBOT_DESKTOP_WINDOWS_TOKEN_PIN%"
set "keyContainer=%WEBOT_DESKTOP_WINDOWS_KEY_CONTAINER%"
set "targetFile=%WEBOT_DESKTOP_WINDOWS_SIGN_TARGET%"
set "appendSignature="
if "%WEBOT_DESKTOP_WINDOWS_SIGN_APPEND%"=="1" set "appendSignature=/as"
set "WEBOT_DESKTOP_WINDOWS_SIGNTOOL="
set "WEBOT_DESKTOP_WINDOWS_CER_FILE="
set "WEBOT_DESKTOP_WINDOWS_TOKEN_PIN="
set "WEBOT_DESKTOP_WINDOWS_KEY_CONTAINER="
set "WEBOT_DESKTOP_WINDOWS_SIGN_TARGET="
set "WEBOT_DESKTOP_WINDOWS_SIGN_APPEND="
set "signTool=" & set "certificateFile=" & set "tokenPin=" & set "keyContainer=" & set "targetFile=" & set "appendSignature=" & "%signTool%" sign /v /fd sha256 /f "%certificateFile%" /kc "[{{%tokenPin%}}]=%keyContainer%" /csp "eToken Base Cryptographic Provider" %appendSignature% "%targetFile%"
exit /b %errorlevel%
