@echo off
rem Start the Electrobun Setup in the signed-in console session (a /IT scheduled task runs this) with every home folder in scratch.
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
"%S%\setup\ACRYL Blends Electrobun-Setup.exe" > "%S%\run.log" 2>&1
