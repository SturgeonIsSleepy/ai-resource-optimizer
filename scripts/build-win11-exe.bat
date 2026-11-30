@echo off
chcp 65001 >nul
echo ============================================================
echo   智析 Win11 — Windows 11 一键安装/覆盖安装包构建脚本
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 20+ 后重试。
  pause
  exit /b 1
)

set CSC_IDENTITY_AUTO_DISCOVERY=false

echo [1/4] 安装项目依赖...
call npm install --legacy-peer-deps
if %errorlevel% neq 0 exit /b %errorlevel%

echo [2/4] 构建前端生产资源 (dist)...
call npm run build
if %errorlevel% neq 0 exit /b %errorlevel%

echo [3/4] 安装 Windows 桌面端打包工具 (Electron + electron-builder)...
call npm install --save-dev --legacy-peer-deps electron electron-builder
if %errorlevel% neq 0 exit /b %errorlevel%

echo [4/4] 打包 Windows 11 一键安装/覆盖安装程序 (.exe) 与一键卸载程序...
call npx electron-builder --win nsis --x64 --config electron-builder.yml --publish never
if %errorlevel% neq 0 exit /b %errorlevel%

echo.
echo ============================================================
echo   构建完成！安装包已输出至 release\ 目录：
echo   - 一键/覆盖安装程序: release\WinAI-Lens-Setup-1.0.0.exe
echo   - 安装后自动生成一键卸载程序: Uninstall 智析Win11.exe
echo ============================================================
pause
