# Uses the project-local Rust in .toolchain when present, otherwise whatever cargo is on PATH.
$root = Split-Path $PSScriptRoot
$local = Join-Path $root '.toolchain'
if (Test-Path "$local\cargo\bin\cargo.exe") {
    $env:RUSTUP_HOME = "$local\rustup"
    $env:CARGO_HOME = "$local\cargo"
    $env:PATH = "$local\rustup\toolchains\stable-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnu\bin\self-contained;$local\cargo\bin;$env:PATH"
}
$env:VIRTUAL_ENV = "$root\.venv"
$python = "$root\.venv\Scripts\python.exe"
