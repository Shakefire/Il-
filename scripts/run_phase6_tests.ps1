$ErrorActionPreference = "Stop"
# Phase 6 tests — FORCED onto local PGlite only (never Neon).
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:DATABASE_URL = ""
$env:ILE_PGLITE_DIR = ".data/phase6-test-db"
$env:NODE_ENV = "test"
$env:PAYSTACK_MOCK_TRANSFERS = "true"
$env:EMAIL_PROVIDER = "console"
$env:SMS_PROVIDER = "console"
$env:PUSH_PROVIDER = "console"
$env:WEB_PUSH_PROVIDER = "console"

# Seed from phase5 PGlite if phase6 DB is missing (migrations already applied there).
if (-not (Test-Path ".data/phase6-test-db") -and (Test-Path ".data/phase5-test-db")) {
  Write-Host "Seeding .data/phase6-test-db from phase5-test-db"
  Copy-Item -Recurse -Force ".data/phase5-test-db" ".data/phase6-test-db"
}

Write-Host "Running tests/phase6-notifications-holds-wallet.test.ts on local PGlite"
Write-Host "DATABASE_URL empty: $([string]::IsNullOrEmpty($env:DATABASE_URL))"
Write-Host "ILE_PGLITE_DIR=$env:ILE_PGLITE_DIR"
npx --yes tsx --import ./tests/force-phase6-db.mjs --test --test-concurrency=1 --test-force-exit tests/phase6-notifications-holds-wallet.test.ts
exit $LASTEXITCODE
