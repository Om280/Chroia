# Runs the API (8787) and the web app (5173). Ctrl+C stops both.
. "$PSScriptRoot\env.ps1"
$api = Start-Process $python -ArgumentList '-m uvicorn chroia.main:app --app-dir backend --port 8787 --reload --reload-dir backend/chroia' -WorkingDirectory $root -NoNewWindow -PassThru
try { npm --prefix "$root\frontend" run dev } finally { taskkill /PID $api.Id /T /F 2>$null | Out-Null }
