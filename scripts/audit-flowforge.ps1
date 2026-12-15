<#
  FlowForge - Phase 1 Codebase Audit Script (Windows PowerShell)
  ---------------------------------------------------------------
  READ-ONLY: this script does not modify any file.

  HOW TO RUN:
    1. Open PowerShell
    2. cd C:\FlowForge
    3. powershell -ExecutionPolicy Bypass -File .\audit-flowforge.ps1
       (or copy this file into C:\FlowForge first)

  OUTPUT:
    A file named  flowforge-audit.txt  is created inside C:\FlowForge
    Share its contents with me so the audit is based on REAL data.
#>

$ErrorActionPreference = 'SilentlyContinue'
$root  = Get-Location
$out   = Join-Path $root 'flowforge-audit.txt'
$lines = New-Object System.Collections.Generic.List[string]

function Add-Line([string]$text) {
    $lines.Add($text)
    Write-Host $text
}
function Add-Section([string]$title) {
    Add-Line ''
    Add-Line ('=' * 70)
    Add-Line $title
    Add-Line ('=' * 70)
}
function Show-File([string]$path, [int]$maxLines = 300) {
    if (Test-Path 'node_modules' -PathType Container) { }
    if (Test-Path $path -PathType Leaf) {
        Add-Line "----- $path -----"
        Get-Content $path -TotalCount $maxLines | ForEach-Object { Add-Line $_ }
    } else {
        Add-Line "----- $path  [NOT FOUND] -----"
    }
}

# ---------------------------------------------------------------- header
Add-Section "FLOWFORGE AUDIT - GENERATED $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Add-Line "Root: $root"
Add-Line "Node: $(node -v 2>&1)   npm: $(npm -v 2>&1)"

# ---------------------------------------------------------------- 1. structure
Add-Section "1. FOLDER STRUCTURE (excluding node_modules, .git, dist)"
Get-ChildItem -Recurse -Force |
  Where-Object { $_.FullName -notmatch '\\node_modules(\\|$)' -and
                 $_.FullName -notmatch '\\\.git(\\|$)'      -and
                 $_.FullName -notmatch '\\dist(\\|$)'       -and
                 $_.FullName -notmatch '\\\.vite(\\|$)' } |
  ForEach-Object {
    $rel = $_.FullName.Substring($root.Path.Length).TrimStart('\')
    if ($_.PSIsContainer) { Add-Line "[DIR]  $rel" } else { Add-Line "       $rel" }
  }

# ---------------------------------------------------------------- 2. package.json files
Add-Section "2. PACKAGE.JSON FILES (scripts + dependencies)"
$pkgFiles = Get-ChildItem -Recurse -Force -Filter 'package.json' |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' }
foreach ($p in $pkgFiles) {
    Add-Line "----- $($p.FullName) -----"
    try {
        $j = Get-Content $p.FullName -Raw | ConvertFrom-Json
        Add-Line "name: $($j.name)   version: $($j.version)   type: $($j.type)"
        Add-Line "scripts:"
        $j.scripts.PSObject.Properties | ForEach-Object { Add-Line "   $($_.Name) = $($_.Value)" }
        Add-Line "dependencies:"
        $j.dependencies.PSObject.Properties | ForEach-Object { Add-Line "   $($_.Name) = $($_.Value)" }
        Add-Line "devDependencies:"
        $j.devDependencies.PSObject.Properties | ForEach-Object { Add-Line "   $($_.Name) = $($_.Value)" }
    } catch { Add-Line "  (could not parse JSON: $($_.Exception.Message))" }
}

# ---------------------------------------------------------------- 3. env file KEYS only (no values!)
Add-Section "3. ENVIRONMENT FILES - VARIABLE NAMES ONLY (values hidden)"
foreach ($envFile in @('.env', 'backend\.env', 'frontend\.env', '.env.local', 'backend\.env.local')) {
    if (Test-Path $envFile -PathType Leaf) {
        Add-Line "----- $envFile (keys only) -----"
        Get-Content $envFile | ForEach-Object {
            $line = $_.Trim()
            if ($line -eq '' -or $line.StartsWith('#')) { Add-Line $line }
            elseif ($line -match '^([^=]+)=(.*)$') {
                $k = $Matches[1].Trim(); $v = $Matches[2].Trim()
                $status = if ($v.Length -eq 0) { 'EMPTY' } else { "set (length $($v.Length))" }
                Add-Line "$k -> $status"
            }
        }
    } else { Add-Line "----- $envFile [not found] -----" }
}

# ---------------------------------------------------------------- 4. auth-related source
Add-Section "4. AUTH FILES (backend)"
$authFiles = Get-ChildItem -Path 'backend' -Recurse -Include '*.ts' |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' -and $_.FullName -notmatch '\\dist\\' -and
                 ($_.Name -match 'auth|user|verif|mail|email' -or $_.FullName -match '\\auth\\|\\users?\\|\\middleware\\|\\models?\\') }
foreach ($f in $authFiles) { Show-File $f.FullName 400 }

# ---------------------------------------------------------------- 5. server entry + app setup
Add-Section "5. BACKEND ENTRY POINT"
foreach ($cand in @('backend\src\server.ts','backend\src\index.ts','backend\src\app.ts','backend\src\server.js','backend\src\index.js','backend\server.ts','backend\index.ts','backend\server.js','backend\index.js')) {
    if (Test-Path $cand) { Show-File $cand 400 }
}

# ---------------------------------------------------------------- 6. routes listing
Add-Section "6. BACKEND ROUTES (route files)"
$routeFiles = Get-ChildItem -Path 'backend' -Recurse -Include '*.ts','*.js' |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' -and $_.FullName -notmatch '\\dist\\' -and $_.FullName -match '\\routes?\\' }
foreach ($f in $routeFiles) { Show-File $f.FullName 300 }

# ---------------------------------------------------------------- 7. models
Add-Section "7. DATABASE MODELS"
$modelFiles = Get-ChildItem -Path 'backend' -Recurse -Include '*.ts','*.js' |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' -and $_.FullName -notmatch '\\dist\\' -and $_.FullName -match '\\models?\\' }
foreach ($f in $modelFiles) { Show-File $f.FullName 300 }

# ---------------------------------------------------------------- 8. frontend auth pieces
Add-Section "8. FRONTEND AUTH + API CLIENT FILES"
$feFiles = Get-ChildItem -Path 'frontend\src' -Recurse -Include '*.ts','*.tsx' |
  Where-Object { $_.Name -match 'auth|login|register|regist|verif|axios|api|context' -or $_.FullName -match '\\api\\|\\services\\|\\contexts?\\' }
foreach ($f in $feFiles) { Show-File $f.FullName 300 }

# ---------------------------------------------------------------- 9. frontend structure summary + routes
Add-Section "9. FRONTEND SRC TREE"
Get-ChildItem -Path 'frontend\src' -Recurse -Force |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
  ForEach-Object { Add-Line $_.FullName.Substring($root.Path.Length).TrimStart('\') }
Add-Section "9b. REACT ROUTER / ROUTES FILE"
foreach ($cand in @('frontend\src\App.tsx','frontend\src\routes.tsx','frontend\src\routes.ts','frontend\src\main.tsx')) {
    if (Test-Path $cand) { Show-File $cand 250 }
}

# ---------------------------------------------------------------- 10. git + misc
Add-Section "10. GIT + CONFIG FILES"
Add-Line "git branch: $(git rev-parse --abbrev-ref HEAD 2>&1)"
Add-Line "last commits:"
git log --oneline -10 2>&1 | ForEach-Object { Add-Line $_ }
Add-Line "git status:"
git status --short 2>&1 | ForEach-Object { Add-Line $_ }
foreach ($cand in @('tsconfig.json','backend\tsconfig.json','frontend\tsconfig.json','frontend\vite.config.ts','.gitignore')) {
    if (Test-Path $cand) { Show-File $cand 120 }
}

$lines | Set-Content -Path $out -Encoding UTF8
Write-Host ''
Write-Host "DONE. Audit saved to: $out"
Write-Host 'Next: open flowforge-audit.txt and share it (or paste its contents) with me.'
