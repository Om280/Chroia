# Builds the Linux engine that Vercel installs. Run it after changing engine/, then commit the file in engine/wheels.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\env.ps1"
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }
rustup target add x86_64-unknown-linux-gnu; Assert-Ok 'rustup'
uv pip install --python $python ziglang; Assert-Ok 'uv pip install'
$env:PATH = "$root\.venv\Lib\site-packages\ziglang;$env:PATH"
Push-Location "$root\engine"
try { & "$root\.venv\Scripts\maturin.exe" build --release --target x86_64-unknown-linux-gnu --zig --compatibility manylinux2014 --out wheels; Assert-Ok 'Engine build' } finally { Pop-Location }
