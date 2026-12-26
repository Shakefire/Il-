$ErrorActionPreference = "Stop"
# Phase 7 production-acceptance — FORCED onto local PGlite only (never Neon).
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:DATABASE_URL = ""
$env:ILE_PGLITE_DIR = ".data/phase7-test-db"
$env:NODE_ENV = "test"
$env:PAYSTACK_MOCK_TRANSFERS = "true"
$env:EMAIL_PROVIDER = "console"
$env:SMS_PROVIDER = "console"
$env:PUSH_PROVIDER = "console"
$env:WEB_PUSH_PROVIDER = "console"

if (-not (Test-Path ".data/phase7-test-db")) {
  if (Test-Path ".data/reservation-enforcement-db") {
    Write-Host "Seeding phase7-test-db from reservation-enforcement-db"
    Copy-Item -Recurse -Force ".data/reservation-enforcement-db" ".data/phase7-test-db"
  } elseif (Test-Path ".data/phase6-test-db") {
    Write-Host "Seeding phase7-test-db from phase6-test-db"
    Copy-Item -Recurse -Force ".data/phase6-test-db" ".data/phase7-test-db"
  } elseif (Test-Path ".data/phase5-test-db") {
    Write-Host "Seeding phase7-test-db from phase5-test-db"
    Copy-Item -Recurse -Force ".data/phase5-test-db" ".data/phase7-test-db"
  } elseif (Test-Path ".data/phase4-test-db") {
    Write-Host "Seeding phase7-test-db from phase4-test-db"
    Copy-Item -Recurse -Force ".data/phase4-test-db" ".data/phase7-test-db"
  } else {
    Write-Host "No prior phase DB — creating empty phase7-test-db dir"
    New-Item -ItemType Directory -Force -Path ".data/phase7-test-db" | Out-Null
  }
}

Write-Host "Running tests/phase7-production-acceptance.test.ts on local PGlite"
Write-Host "DATABASE_URL empty: $([string]::IsNullOrEmpty($env:DATABASE_URL))"
Write-Host "ILE_PGLITE_DIR=$env:ILE_PGLITE_DIR"
npx --yes tsx --import ./tests/force-phase7-db.mjs --test --test-concurrency=1 --test-force-exit tests/phase7-production-acceptance.test.ts
exit $LASTEXITCODE
