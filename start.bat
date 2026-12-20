@echo off
cd /d "%~dp0"
start "" "http://127.0.0.1:5175/"
python -m http.server 5175 --bind 127.0.0.1
