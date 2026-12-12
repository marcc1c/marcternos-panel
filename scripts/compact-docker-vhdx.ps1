$ErrorActionPreference = "Stop"
$vhdx = "$env:LOCALAPPDATA\Docker\wsl\disk\docker_data.vhdx"

function Get-FreeGB { [math]::Round((Get-PSDrive C).Free/1GB, 2) }
function Get-VhdxGB { [math]::Round((Get-Item $vhdx).Length/1GB, 2) }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host "ERROR: Abre este script como Administrador (clic derecho -> Ejecutar como administrador)." -ForegroundColor Red
  exit 1
}
if (-not (Test-Path $vhdx)) {
  Write-Host "ERROR: No existe $vhdx" -ForegroundColor Red
  exit 1
}

Write-Host "C: libre ANTES: $(Get-FreeGB) GB"
Write-Host "VHDX ANTES:     $(Get-VhdxGB) GB"

Write-Host "`nParando Docker Desktop..."
Get-Process | Where-Object { $_.ProcessName -match '^(Docker Desktop|com\.docker\.backend|com\.docker\.build|docker-sandbox)$' } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Write-Host "wsl --shutdown..."
wsl --shutdown
Start-Sleep -Seconds 3

# Prefer Optimize-VHD if Hyper-V present
$compacted = $false
try {
  Import-Module Hyper-V -ErrorAction Stop
  Write-Host "Compactando con Optimize-VHD -Mode Full..."
  Optimize-VHD -Path $vhdx -Mode Full
  $compacted = $true
} catch {
  Write-Host "Hyper-V no disponible; usando diskpart..."
  $dp = Join-Path $env:TEMP "compact-docker-vhdx.txt"
  @"
select vdisk file="$vhdx"
attach vdisk readonly
compact vdisk
detach vdisk
exit
"@ | Set-Content -Path $dp -Encoding ASCII
  $out = diskpart /s $dp
  $out | ForEach-Object { Write-Host $_ }
  if ($out -match 'error|Error|denegad') {
    Write-Host "diskpart reporto problemas." -ForegroundColor Yellow
  } else {
    $compacted = $true
  }
}

Write-Host "`nC: libre DESPUES: $(Get-FreeGB) GB"
Write-Host "VHDX DESPUES:     $(Get-VhdxGB) GB"
if ($compacted) {
  Write-Host "`nListo. Puedes volver a abrir Docker Desktop." -ForegroundColor Green
} else {
  Write-Host "`nCompactacion incompleta. Revisa el output arriba." -ForegroundColor Yellow
}
