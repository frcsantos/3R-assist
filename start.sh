#!/bin/bash
# Start (or restart) the full Assist3R stack.
# Usage: ./start.sh

PROJECT="$HOME/projects/3R_assist_basket2"
UVICORN="/Users/fsantos/miniconda3/bin/uvicorn"
NPM="/opt/homebrew/bin/npm"
PYTHON="/Users/fsantos/miniconda3/bin/python"

echo "==> Stopping any existing processes on ports 8000 and 5173..."
lsof -ti:8000 | xargs kill -9 2>/dev/null
lsof -ti:5173 | xargs kill -9 2>/dev/null
sleep 1

echo "==> Restarting Cloudflare tunnel..."
if launchctl kickstart -k "gui/$(id -u)/com.3rassist.cloudflared" 2>/dev/null; then
    echo "    Tunnel restarted."
else
    echo "    Tunnel not loaded — loading it..."
    launchctl load ~/Library/LaunchAgents/com.3rassist.cloudflared.plist 2>/dev/null
fi

echo "==> Keeping GPU awake on lid close..."
pkill -f "caffeinate -di" 2>/dev/null
caffeinate -di &

echo "==> Ensuring PostgreSQL is running..."
brew services start postgresql@17 2>/dev/null || true
echo "    PostgreSQL ready."

echo "==> Ensuring Ollama LaunchAgent is loaded and running..."
# Load the agent if not already registered; kickstart re-launches it if it crashed.
launchctl load -w ~/Library/LaunchAgents/com.3rassist.ollama.plist 2>/dev/null || true
launchctl kickstart -k "gui/$(id -u)/com.3rassist.ollama" 2>/dev/null || true
sleep 3

echo "==> Building frontend..."
cd "$PROJECT/frontend" && $NPM run build
echo "    Frontend built."

echo "==> Clearing Python bytecode cache..."
find "$PROJECT/backend" -name "*.pyc" -delete 2>/dev/null
find "$PROJECT/backend" -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null
echo "    Done."

echo "==> Opening backend (port 8000)..."
osascript -e "
tell application \"Terminal\"
    activate
    do script \"echo '=== BACKEND ===' && cd '$PROJECT/backend' && PYTHONDONTWRITEBYTECODE=1 $UVICORN app.main:app --reload --host 127.0.0.1 --port 8000 --timeout-keep-alive 700\"
end tell"

echo "==> Waiting for backend to start..."
sleep 3

echo "==> Checking the deployment..."
if ! "$PYTHON" "$PROJECT/backend/scripts/check_deploy.py" http://127.0.0.1:8000 https://assist3r.com; then
    echo "Deployment check FAILED. See the lines above."
    exit 1
fi

echo ""
echo "Done. App is at https://assist3r.com"
echo "To restart: run ./start.sh again (kills old processes first)."
