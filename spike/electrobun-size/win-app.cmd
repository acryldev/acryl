@echo off
rem Start the installed Electrobun app (what its Start-menu shortcut starts) in the console session with every home folder in scratch.
set S=C:\Users\alexa\scratch-ebwalk
set USERPROFILE=%S%\home
set HOME=%S%\home
set HOMEDRIVE=C:
set HOMEPATH=\Users\alexa\scratch-ebwalk\home
set APPDATA=%S%\home\AppData\Roaming
set LOCALAPPDATA=%S%\home\AppData\Local
set TEMP=%S%\home\AppData\Local\Temp
set TMP=%S%\home\AppData\Local\Temp
set ACRYL_HOME=%S%\home\.acryl
cd /d "%LOCALAPPDATA%\io.github.acrylblends.electrobun-blank\stable\app\bin"
launcher.exe > "%S%\app.log" 2>&1
