[CmdletBinding()]
param(
    [switch]$SkipGlobalSkill,
    [switch]$SkipDeps,
    [switch]$SkipTypeCheck
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

Write-Host "=== Mech-Shorts Agent Kurulumu ===" -ForegroundColor Cyan

# 1. Seed starter files safely without overwriting existing user configs
$envFile = Join-Path $root ".env"
$envExample = Join-Path $root ".env.example"
if (-not (Test-Path $envFile) -and (Test-Path $envExample)) {
    Copy-Item $envExample $envFile
    Write-Host "[OK] .env şablonu oluşturuldu (.env.example -> .env). ElevenLabs API anahtarını ekleyin." -ForegroundColor Yellow
}

$historyFile = Join-Path $root "data\topics_history.json"
$historyExample = Join-Path $root "data\topics_history.example.json"
if (-not (Test-Path $historyFile) -and (Test-Path $historyExample)) {
    Copy-Item $historyExample $historyFile
    Write-Host "[OK] Başlangıç topics_history.json oluşturuldu." -ForegroundColor Green
}

$generatedDir = Join-Path $root "src\generated"
$generatedTarget = Join-Path $generatedDir "episodeData.ts"
$generatedExample = Join-Path $generatedDir "episodeData.example.ts"
if (-not (Test-Path $generatedTarget) -and (Test-Path $generatedExample)) {
    Copy-Item $generatedExample $generatedTarget
    Write-Host "[OK] Başlangıç episodeData.ts oluşturuldu." -ForegroundColor Green
}

# 2. Install Antigravity skill globally into ~/.gemini/config/skills/mech-shorts
if (-not $SkipGlobalSkill) {
    $skillSrc = Join-Path $root ".agents\skills\mech-shorts"
    if (-not (Test-Path (Join-Path $skillSrc "SKILL.md"))) {
        $skillSrc = Join-Path $root ".agent\skills\mech-shorts"
    }
    if (Test-Path (Join-Path $skillSrc "SKILL.md")) {
        $skillsDestRoot = Join-Path $env:USERPROFILE ".gemini\config\skills"
        $skillDest = Join-Path $skillsDestRoot "mech-shorts"
        New-Item -ItemType Directory -Path $skillsDestRoot -Force | Out-Null
        if (Test-Path $skillDest) {
            Remove-Item $skillDest -Recurse -Force
        }
        Copy-Item $skillSrc $skillDest -Recurse -Force
        Write-Host "[OK] Skill global Antigravity dizinine kuruldu: $skillDest" -ForegroundColor Green
    }
}

# 3. Install Node & Python dependencies
$nodeLocalBin = Join-Path $root ".tools\node"
if (Test-Path $nodeLocalBin) {
    $env:PATH = "$nodeLocalBin;$env:PATH"
}

if (-not $SkipDeps) {
    if (-not (Test-Path (Join-Path $root "node_modules"))) {
        $npmBin = if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { "npm.cmd" } else { "npm" }
        Write-Host "Node bağımlılıkları kuruluyor ($npmBin install)..." -ForegroundColor Yellow
        & $npmBin install
        if ($LASTEXITCODE -ne 0) { throw "npm install başarısız oldu." }
    } else {
        Write-Host "[OK] node_modules mevcut." -ForegroundColor Green
    }

    $venvPython = Join-Path $root ".venv\Scripts\python.exe"
    if (-not (Test-Path $venvPython)) {
        if (Get-Command uv -ErrorAction SilentlyContinue) {
            Write-Host "uv ile Python .venv oluşturuluyor..." -ForegroundColor Yellow
            uv venv (Join-Path $root ".venv")
            uv pip install --python $venvPython -r (Join-Path $root "requirements.txt")
        } else {
            Write-Host "python -m venv ile .venv oluşturuluyor..." -ForegroundColor Yellow
            python -m venv (Join-Path $root ".venv")
            & $venvPython -m pip install -r (Join-Path $root "requirements.txt")
        }
    } else {
        Write-Host "[OK] .venv mevcut: $venvPython" -ForegroundColor Green
    }

    if (Test-Path $venvPython) {
        & $venvPython (Join-Path $root "scripts\generate_sfx.py")
        if ($LASTEXITCODE -ne 0) { throw "generate_sfx.py başarısız oldu." }
    }
}

# 4. TypeScript smoke check
if (-not $SkipTypeCheck) {
    $npxBin = if (Get-Command npx.cmd -ErrorAction SilentlyContinue) { "npx.cmd" } else { "npx" }
    Write-Host "TypeScript kontrolü çalıştırılıyor..." -ForegroundColor Yellow
    & $npxBin tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw "TypeScript doğrulaması başarısız oldu." }
    Write-Host "[OK] TypeScript derlemesi temiz." -ForegroundColor Green
}

Write-Host ""
Write-Host "Kurulum tamamlandı!" -ForegroundColor Cyan
Write-Host "Örnek komut:" -ForegroundColor White
Write-Host "  .\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\torsen-diferansiyel.json --dry-run"
