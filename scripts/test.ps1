# Every test suite: Rust, Python, TypeScript.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\env.ps1"
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }
Push-Location "$root\engine"; try { cargo test; Assert-Ok 'Rust tests' } finally { Pop-Location }
Push-Location $root
try {
    & $python -m pytest engine/tests backend/tests -q; Assert-Ok 'Python tests'
    npm --prefix frontend run typecheck; Assert-Ok 'Type check'
    npm --prefix frontend test; Assert-Ok 'Frontend tests'
} finally { Pop-Location }
