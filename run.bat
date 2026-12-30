@echo off
cd /d "%~dp0"
if exist "C:\Program Files\nodejs\npm.cmd" set "PATH=C:\Program Files\nodejs;%PATH%"
where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js nahi mila. https://nodejs.org se install karo, phir dobara chalao.
    pause
    exit /b 1
)
if not exist "node_modules" (
    echo Pehli baar dependencies install ho rahi hain, thoda time lagega...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install fail ho gaya.
        pause
        exit /b 1
    )
)
echo.
echo Stonexa UI start ho raha hai: http://localhost:5173
echo Band karne ke liye Ctrl+C dabao.
echo.
call npm run dev
pause
