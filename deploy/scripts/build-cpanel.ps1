$ErrorActionPreference = "Stop"

$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$CpanelDir = Join-Path $Root "deploy\cpanel"
$OutDir = Join-Path $CpanelDir "dist"
$PublicStage = Join-Path $OutDir "public_html"
$ApiStage = Join-Path $OutDir "fastline-api"

Write-Host "==> FASTLINE cPanel Packager" -ForegroundColor Cyan
Write-Host "Root: $Root"

# 1. Clean output directory
if (Test-Path $OutDir) {
    Remove-Item -Recurse -Force $OutDir
}
New-Item -ItemType Directory -Force -Path $PublicStage, (Join-Path $PublicStage "admin"), $ApiStage | Out-Null

# 2. Verify compiled artifacts exist
$requiredPaths = @(
    "apps\web\dist\index.html",
    "apps\admin\dist\index.html",
    "apps\api\dist\server.js",
    "packages\shared\dist\index.js"
)
foreach ($rel in $requiredPaths) {
    $full = Join-Path $Root $rel
    if (-not (Test-Path $full)) {
        throw "Falta archivo compilado: $full. Ejecuta 'npm run build' primero."
    }
}

# 3. Stage public_html (web + admin + .htaccess)
Write-Host "==> Preparando public_html..." -ForegroundColor Yellow
Copy-Item -Recurse -Force (Join-Path $Root "apps\web\dist\*") $PublicStage
Copy-Item -Recurse -Force (Join-Path $Root "apps\admin\dist\*") (Join-Path $PublicStage "admin")
Copy-Item -Force (Join-Path $CpanelDir "public_html.htaccess") (Join-Path $PublicStage ".htaccess")

# 4. Stage fastline-api (backend + shared + prisma + app.cjs + .env example)
Write-Host "==> Preparando fastline-api..." -ForegroundColor Yellow
Copy-Item -Force (Join-Path $CpanelDir "app.cjs") (Join-Path $ApiStage "app.cjs")
Copy-Item -Force (Join-Path $CpanelDir "env.cpanel.example") (Join-Path $ApiStage ".env.cpanel.example")

# Root package.json with explicit dependencies for cPanel Node.js Selector (avoids workspace quirks with nodevenv)
$cpanelPackageJson = @'
{
  "name": "fastline-api-cpanel",
  "private": true,
  "version": "0.1.0",
  "dependencies": {
    "@prisma/client": "^6.4.1",
    "bcryptjs": "^3.0.2",
    "cookie-parser": "^1.4.7",
    "cors": "^2.8.5",
    "dotenv": "^16.4.7",
    "express": "^4.21.2",
    "express-rate-limit": "^7.5.0",
    "helmet": "^8.0.0",
    "imapflow": "^2.15.2",
    "jsonwebtoken": "^9.0.2",
    "mailparser": "^3.15.14",
    "nodemailer": "^11.4.0",
    "pino": "^9.6.0",
    "pino-http": "^10.4.0",
    "prisma": "^6.4.1",
    "zod": "^3.24.2"
  },
  "scripts": {
    "start": "node apps/api/dist/server.js",
    "prisma:generate": "prisma generate --schema apps/api/prisma/schema.prisma",
    "prisma:migrate": "prisma migrate deploy --schema apps/api/prisma/schema.prisma",
    "prisma:push": "prisma db push --schema apps/api/prisma/schema.prisma"
  }
}
'@
Set-Content -Path (Join-Path $ApiStage "package.json") -Value $cpanelPackageJson -Encoding UTF8

# Copy packages/shared (package.json + dist)
$SharedStage = Join-Path $ApiStage "packages\shared"
New-Item -ItemType Directory -Force -Path $SharedStage | Out-Null
Copy-Item -Force (Join-Path $Root "packages\shared\package.json") (Join-Path $SharedStage "package.json")
Copy-Item -Recurse -Force (Join-Path $Root "packages\shared\dist") (Join-Path $SharedStage "dist")

# Copy apps/api (package.json + dist + prisma)
$ApiAppStage = Join-Path $ApiStage "apps\api"
New-Item -ItemType Directory -Force -Path $ApiAppStage | Out-Null
Copy-Item -Force (Join-Path $Root "apps\api\package.json") (Join-Path $ApiAppStage "package.json")
Copy-Item -Recurse -Force (Join-Path $Root "apps\api\dist") (Join-Path $ApiAppStage "dist")
Copy-Item -Recurse -Force (Join-Path $Root "apps\api\prisma") (Join-Path $ApiAppStage "prisma")

# Rewrite '@fastline/shared' imports in staged apps/api/dist to direct relative paths
# so cPanel nodevenv/Passenger never fails with ERR_MODULE_NOT_FOUND on workspace symlinks
$sharedEntryFull = (Resolve-Path (Join-Path $ApiStage "packages\shared\dist\index.js")).Path
Get-ChildItem -Path (Join-Path $ApiAppStage "dist") -Recurse -Filter "*.js" | ForEach-Object {
    $content = [System.IO.File]::ReadAllText($_.FullName)
    if ($content.Contains("'@fastline/shared'") -or $content.Contains('"@fastline/shared"')) {
        $fromUri = New-Object System.Uri($_.FullName)
        $toUri = New-Object System.Uri($sharedEntryFull)
        $relPath = $fromUri.MakeRelativeUri($toUri).ToString()
        if (-not $relPath.StartsWith('.')) { $relPath = "./$relPath" }
        $updated = $content.Replace("'@fastline/shared'", "'$relPath'").Replace('"@fastline/shared"', "`"$relPath`"")
        [System.IO.File]::WriteAllText($_.FullName, $updated, (New-Object System.Text.UTF8Encoding($false)))
    }
}

# Create persistent & runtime directories
foreach ($dir in @("uploads", "backups", "tmp")) {
    $d = Join-Path $ApiStage $dir
    New-Item -ItemType Directory -Force -Path $d | Out-Null
    Set-Content -Path (Join-Path $d ".gitkeep") -Value "" -Encoding UTF8
}

# Copy instructions
Copy-Item -Force (Join-Path $CpanelDir "INSTRUCCIONES_CPANEL.md") (Join-Path $OutDir "INSTRUCCIONES_CPANEL.md")

# Generate version.json so the in-app updater knows the currently installed commit SHA
$gitSha = ""
try {
    $gitSha = (git -C $Root rev-parse --short=7 HEAD).Trim()
} catch {
    $gitSha = ""
}
$pkgVersion = (Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json).version
$versionMeta = [ordered]@{
    version = $pkgVersion
    tag     = "v$pkgVersion"
    sha     = $gitSha
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
} | ConvertTo-Json
Set-Content -Path (Join-Path $ApiStage "version.json") -Value $versionMeta -Encoding UTF8

# 5. Create POSIX-compatible ZIP archives (forward slashes '/' for Linux cPanel)
function New-PosixZip {
    param(
        [string]$SourceDir,
        [string]$ZipPath
    )
    if (Test-Path $ZipPath) {
        Remove-Item -Force $ZipPath
    }
    $resolvedSource = (Resolve-Path $SourceDir).Path.TrimEnd('\', '/')
    $zip = [System.IO.Compression.ZipFile]::Open($ZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        Get-ChildItem -Path $resolvedSource -Recurse -Force -File | ForEach-Object {
            $rel = $_.FullName.Substring($resolvedSource.Length + 1).Replace('\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip,
                $_.FullName,
                $rel,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        }
    } finally {
        $zip.Dispose()
    }
}

$PublicZip = Join-Path $OutDir "fastline-cpanel-public_html.zip"
$ApiZip = Join-Path $OutDir "fastline-cpanel-api.zip"

Write-Host "==> Generando archivos ZIP..." -ForegroundColor Yellow
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
New-PosixZip -SourceDir $PublicStage -ZipPath $PublicZip
New-PosixZip -SourceDir $ApiStage -ZipPath $ApiZip

$pubSize = [Math]::Round((Get-Item $PublicZip).Length / 1MB, 2)
$apiSize = [Math]::Round((Get-Item $ApiZip).Length / 1MB, 2)

Write-Host ""
Write-Host "Listo! Paquetes generados en: $OutDir" -ForegroundColor Green
Write-Host "  - fastline-cpanel-public_html.zip ($pubSize MB)" -ForegroundColor Green
Write-Host "  - fastline-cpanel-api.zip ($apiSize MB)" -ForegroundColor Green
Write-Host "  - INSTRUCCIONES_CPANEL.md" -ForegroundColor Green
