<#
  F5 Holistic Search: build, commit, push and (optionally) deploy to Looker production.

    .\scripts\deploy.ps1                       # build + commit + push the feature branch (safe)
    .\scripts\deploy.ps1 -Production           # ...then fast-forward master and trigger the Looker deploy webhook

  Production deploy needs the project's deploy webhook (Looker > Project Settings > Deploy Webhook).
  If a deploy secret is set there, put it in $env:LOOKER_DEPLOY_SECRET first.
#>
param(
  [switch]$Production,
  [string]$Message = "F5 Holistic Search: dashboard, metrics layer and Pulse app",
  [string]$LookerHost = "https://looker.deptagency.com",
  [string]$Project = "f5networks_holistic"
)
$ErrorActionPreference = "Stop"
function Run([string]$what, [scriptblock]$cmd) { & $cmd; if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }
Set-Location (Split-Path $PSScriptRoot -Parent)

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -eq "master") { throw "You are on master. Work on a feature branch, then run with -Production." }

Write-Host "1/5  Regenerating LookML from scripts" -ForegroundColor Cyan
Run "gen_metrics" { python scripts/gen_metrics.py }
Run "gen_dashboard" { python scripts/gen_dashboard.py }

Write-Host "2/5  Building the Pulse extension bundle" -ForegroundColor Cyan
Push-Location apps/f5-holistic-search
if (-not (Test-Path node_modules)) { Run "npm install" { npm install --no-audit --no-fund } }
Run "npm run build" { npm run build }
Pop-Location

Write-Host "3/5  Committing on $branch" -ForegroundColor Cyan
git add -A
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Run "git commit" { git commit -m $Message } } else { Write-Host "     nothing new to commit" }

Write-Host "4/5  Pushing $branch" -ForegroundColor Cyan
Run "git push" { git push -u origin $branch }

if (-not $Production) {
  Write-Host "`nDone. In Looker: Development Mode > Git > switch to '$branch' > Validate LookML > check the dashboard and the app." -ForegroundColor Green
  Write-Host "When it looks right, run:  .\scripts\deploy.ps1 -Production" -ForegroundColor Green
  exit 0
}

Write-Host "5/5  Fast-forwarding master and deploying to production" -ForegroundColor Yellow
$answer = Read-Host "Deploy '$branch' to PRODUCTION for everyone on $LookerHost? Type 'deploy' to continue"
if ($answer -ne "deploy") { Write-Host "Cancelled."; exit 1 }

Run "git fetch" { git fetch origin }
Run "git switch master" { git switch master }
Run "git pull" { git pull --ff-only origin master }
Run "git merge" { git merge --ff-only $branch }   # no merge commits; fails if master moved on (rebase the branch then)
Run "git push master" { git push origin master }
Run "git switch back" { git switch $branch }

$headers = @{}
if ($env:LOOKER_DEPLOY_SECRET) { $headers["X-Looker-Deploy-Secret"] = $env:LOOKER_DEPLOY_SECRET }
Invoke-RestMethod -Method Post -Uri "$LookerHost/webhooks/projects/$Project/deploy" -Headers $headers | Out-Host
Write-Host "Production now runs $((git rev-parse --short master).Trim()). Check: $LookerHost/dashboards/${Project}::holistic_search_executive" -ForegroundColor Green
