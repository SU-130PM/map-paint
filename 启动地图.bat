@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   中国涂色地图 · 本地预览
echo   ------------------------------------
echo   正在启动本地服务器 http://127.0.0.1:8765
echo   关闭此窗口即可停止服务器
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没有找到 Python。
  echo   请直接双击 index.html 打开，或安装 Python 后再运行本脚本。
  echo.
  pause
  exit /b 1
)

start "" /b python -m http.server 8765 --bind 127.0.0.1
timeout /t 1 /nobreak >nul
start "" http://127.0.0.1:8765/index.html
echo   已打开浏览器。若端口 8765 被占用，请关闭占用程序后重试。
echo.
pause >nul
