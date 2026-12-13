# One-time setup: virtual environment, Rust engine, frontend packages.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\env.ps1"
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { throw 'Rust is missing. Install it from https://rustup.rs and run this again.' }
if (-not (Test-Path $python)) { uv venv --python cpython-3.14-windows-x86_64 "$root\.venv"; Assert-Ok 'uv venv' }
& $python -c "import struct, sys; sys.exit(struct.calcsize('P') != 8)"; Assert-Ok '64-bit Python check'
uv pip install --python $python maturin -r "$root\backend\pyproject.toml" --extra dev; Assert-Ok 'uv pip install'
Push-Location "$root\engine"
try { & "$root\.venv\Scripts\maturin.exe" develop --release --uv; Assert-Ok 'Engine build' } finally { Pop-Location }
npm --prefix "$root\frontend" install; Assert-Ok 'npm install'
Write-Host 'Ready. Start CHROIA with: powershell -ExecutionPolicy Bypass -File scripts\dev.ps1'
