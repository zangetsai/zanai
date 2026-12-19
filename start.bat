@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
echo Запускаю локальный предпросмотр ZanAi на http://0.0.0.0:8123
echo Чтобы открыть с iPhone та же Wi-Fi сеть и QR/адрес ниже.
echo.
python serve.py
if errorlevel 1 (
    echo.
    echo Не удалось запустить. Убедитесь, что установлен Python: python --version
    pause
)
endlocal
