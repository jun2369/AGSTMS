@echo off
rem Truck Share demo: double-click to open it on this computer.
rem With Node.js installed it starts a small local server (needed only for the OpenAI connection).
rem Without Node.js it opens the page as a plain file; everything works, the AI box uses local rules.
setlocal
cd /d "%~dp0"
title Truck Share demo

where node >nul 2>nul
if errorlevel 1 goto nonode

echo Starting the Truck Share demo at http://127.0.0.1:5178
echo Keep this window open while you use the demo. Close it to stop.
echo.
node server.js --open
if errorlevel 1 goto failed
goto done

:nonode
echo Node.js was not found on this computer.
echo Opening the demo as a plain file. Everything works; the AI box uses the local rules.
echo To connect OpenAI later, install Node.js 18 or newer and run this file again.
start "" "%~dp0index.html"
goto wait

:failed
echo.
echo The local server could not start. Opening the demo as a plain file instead.
start "" "%~dp0index.html"

:wait
echo.
pause

:done
endlocal
