@echo off
cd /d "%~dp0"
MentalTrace_WinAPI.exe 2>nul
if errorlevel 1 (
  echo [안내] Windows 앱 제어 정책(비서명 EXE 제한)으로 인해 독립 실행 대시보드(dashboard.html)를 바로 엽니다.
  start "" "dashboard.html"
)
