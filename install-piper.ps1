$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
& $python -m pip install 'piper-tts==1.9.2'
if ($LASTEXITCODE -ne 0) { throw 'Installation de Piper impossible.' }
& $python -m piper_tts.download_voices fr_FR-siwis-medium --data-dir (Join-Path $PSScriptRoot 'data\piper')
if ($LASTEXITCODE -ne 0) { throw 'Téléchargement de la voix impossible.' }
Write-Host 'Piper installé. Redémarrez SAM, puis choisissez la voix Piper dans les réglages.'
