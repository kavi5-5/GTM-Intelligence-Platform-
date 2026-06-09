# Creates a zip safe to share (no secrets, no node_modules).
# Output: C:\Users\kavi\Fullstack-gcp-bigquery-share.zip

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Parent = Split-Path -Parent $ProjectRoot
$ProjectName = Split-Path -Leaf $ProjectRoot
$ZipPath = Join-Path $Parent "$ProjectName-share.zip"

if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }

Push-Location $Parent
try {
  & tar -a -cf $ZipPath `
    --exclude=node_modules `
    --exclude=.git `
    --exclude=backend/.env `
    --exclude=backend/service-account-key.json `
    --exclude=backend/.oauth-tokens.json `
    --exclude=frontend/.env `
    --exclude=frontend/build `
    --exclude=.cursor `
    $ProjectName
  if ($LASTEXITCODE -ne 0) { throw "tar failed with exit $LASTEXITCODE" }
  $size = (Get-Item $ZipPath).Length / 1MB
  Write-Host "Created: $ZipPath ($([math]::Round($size, 2)) MB)"
} finally {
  Pop-Location
}
