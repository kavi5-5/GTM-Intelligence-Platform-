# Test GCP-only Meet flow against Cloud Run (no local backend).
# Usage: .\scripts\gcp\test-meet-gcp.ps1 -BaseUrl "https://gtm-meet-api-xxxxx.run.app" -Email "muttikavi9968@gmail.com"

param(
  [Parameter(Mandatory = $true)]
  [string]$BaseUrl,
  [string]$Email = "muttikavi9968@gmail.com"
)

$BaseUrl = $BaseUrl.TrimEnd("/")

Write-Host "`n=== 1. OAuth status ===" -ForegroundColor Cyan
try {
  Invoke-RestMethod "$BaseUrl/api/auth/google/status" | ConvertTo-Json -Depth 5
} catch {
  Write-Host "FAIL: $_" -ForegroundColor Red
  Write-Host "Open in browser: $BaseUrl/api/auth/google/start"
  exit 1
}

Write-Host "`n=== 2. Calendar Meet events (7 days) ===" -ForegroundColor Cyan
$events = Invoke-RestMethod "$BaseUrl/api/auth/google/calendar/events?email=$([uri]::EscapeDataString($Email))&past_days=7"
Write-Host "with_meet_link: $($events.with_meet_link)"
$events.events | ForEach-Object { Write-Host "  - $($_.summary) | $($_.event_id) | $($_.meet_link)" }

Write-Host "`n=== 3. Sync calendar -> BigQuery jobs ===" -ForegroundColor Cyan
$sync = Invoke-RestMethod -Method POST "$BaseUrl/api/meetings/agent/sync" `
  -ContentType "application/json" -Body (@{ email = $Email } | ConvertTo-Json)
Write-Host "synced: $($sync.synced)"

Write-Host "`n=== 4. Process ended meetings (fetch transcripts) ===" -ForegroundColor Cyan
Write-Host "This may take several minutes if poll=true..." -ForegroundColor Yellow
$result = Invoke-RestMethod -Method POST "$BaseUrl/api/meetings/agent/process-ended" `
  -ContentType "application/json" `
  -Body (@{
    email = $Email
    days_back = 7
    poll = $true
    poll_attempts = 3
    poll_delay_sec = 30
  } | ConvertTo-Json) -TimeoutSec 600

$result | ConvertTo-Json -Depth 6

Write-Host "`n=== 5. Latest ingests in BigQuery (via API) ===" -ForegroundColor Cyan
$ingests = Invoke-RestMethod "$BaseUrl/api/meetings?limit=10"
$ingests | ForEach-Object { Write-Host "  $($_.title) | $($_.source) | $($_.meeting_id)" }

Write-Host "`nDone." -ForegroundColor Green
