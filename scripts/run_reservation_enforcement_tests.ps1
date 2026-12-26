$ErrorActionPreference = "Stop"
# Payment-confirmed reservation enforcement — FORCED onto local PGlite only (never Neon).
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:DATABASE_URL = ""
$env:ILE_PGLITE_DIR = ".data/reservation-enforcement-db"
$env:NODE_ENV = "test"
$env:PAYSTACK_MOCK_TRANSFERS = "true"
$env:EMAIL_PROVIDER = "console"
$env:SMS_PROVIDER = "console"
$env:PUSH_PROVIDER = "console"
$env:WEB_PUSH_PROVIDER = "console"

# Seed disposable PGlite from phase6/phase5 if missing.
if (-not (Test-Path ".data/reservation-enforcement-db")) {
  if (Test-Path ".data/phase6-test-db") {
    Write-Host "Seeding reservation-enforcement-db from phase6-test-db"
    Copy-Item -Recurse -Force ".data/phase6-test-db" ".data/reservation-enforcement-db"
  } elseif (Test-Path ".data/phase5-test-db") {
    Write-Host "Seeding reservation-enforcement-db from phase5-test-db"
    Copy-Item -Recurse -Force ".data/phase5-test-db" ".data/reservation-enforcement-db"
  } elseif (Test-Path ".data/phase4-test-db") {
    Write-Host "Seeding reservation-enforcement-db from phase4-test-db"
    Copy-Item -Recurse -Force ".data/phase4-test-db" ".data/reservation-enforcement-db"
  } else {
    Write-Host "No phase test DB found — will seed fresh via test helpers / ensurePhase2Accounts"
    New-Item -ItemType Directory -Force -Path ".data/reservation-enforcement-db" | Out-Null
  }
}

Write-Host "Running tests/payment-confirmed-reservation.test.ts on local PGlite"
Write-Host "DATABASE_URL empty: $([string]::IsNullOrEmpty($env:DATABASE_URL))"
Write-Host "ILE_PGLITE_DIR=$env:ILE_PGLITE_DIR"
npx --yes tsx --import ./tests/force-reservation-enforcement-db.mjs --test --test-concurrency=1 --test-force-exit tests/payment-confirmed-reservation.test.ts
exit $LASTEXITCODE
