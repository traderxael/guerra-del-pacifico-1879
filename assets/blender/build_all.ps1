$ErrorActionPreference = "Stop"
$Blender = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"

if (-not (Test-Path $Blender)) {
  Write-Error "Blender 5.3 not found at $Blender"
  exit 1
}

$Scripts = @(
  "assets\blender\build_ships.py",
  "assets\blender\build_soldiers.py",
  "assets\blender\export_arturo_prat_recon.py",
  "assets\blender\build_weapons_props.py",
  "assets\blender\verify_assets.py"
)

foreach ($s in $Scripts) {
  Write-Host "=== Running $s ===" -ForegroundColor Cyan
  & $Blender -b --factory-startup --python-exit-code 1 -P $s
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Blender script failed: $s (exit $LASTEXITCODE)"
    exit $LASTEXITCODE
  }
}

Write-Host "=== All Blender 5.3 assets built and verified ===" -ForegroundColor Green
