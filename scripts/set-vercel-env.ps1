# Sets the API's Vercel variables and redeploys. Run it yourself: first copy the pooled database address.
# Secrets are generated here, sent only to Vercel, and never printed or saved.
$scope = 'website-1cc7'
$project = 'global-product-api'

function New-Secret {
    $bytes = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    [Convert]::ToBase64String($bytes)
}

$database = "$(Get-Clipboard -Raw)".Trim().Trim('"', "'")
$direct = $database -replace '-pooler\.', '.'
foreach ($address in $database, $direct) {
    if ($address -notmatch '^postgres(ql)?://[^@\s]+@[^\s]+$') { Write-Host 'The clipboard does not hold a PostgreSQL address. Copy it from Neon, then run this again. Nothing was changed.'; exit 1 }
    if ($address -match '@(localhost|127\.0\.0\.1)') { Write-Host 'Vercel cannot reach a database on your computer. Nothing was changed.'; exit 1 }
}
$web = 'http://localhost:3000' # change once the web app is deployed

$values = [ordered]@{
    DATABASE_URL       = $database
    DIRECT_URL         = $direct
    JWT_ACCESS_SECRET  = New-Secret
    JWT_REFRESH_SECRET = New-Secret
    CRON_SECRET        = New-Secret
    WEB_ORIGIN         = $web
    COOKIE_PATH        = '/api/auth'
}
foreach ($name in $values.Keys) {
    vercel env add $name production --value $values[$name] --force --yes --scope $scope --project $project
    if ($LASTEXITCODE -ne 0) { Write-Host "Could not set $name. Stopped."; exit 1 }
}

Write-Host 'Redeploying...'
vercel redeploy https://global-product-r8iwdh8ka-website-1cc7.vercel.app --scope $scope
