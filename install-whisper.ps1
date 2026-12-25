$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
& $python -m pip install 'faster-whisper==1.2.1' 'av==15.1.0'
if ($LASTEXITCODE -ne 0) { throw 'Installation de faster-whisper impossible.' }
$size = if ($env:SAM_WHISPER_MODEL) { $env:SAM_WHISPER_MODEL } else { 'small' }
$folder = Join-Path $PSScriptRoot "data\whisper\$size"
& $python -c "import sys; from faster_whisper import download_model; download_model(sys.argv[1], output_dir=sys.argv[2])" $size $folder
if ($LASTEXITCODE -ne 0) { throw 'Téléchargement du modèle impossible.' }
Write-Host 'Whisper installé. Redémarrez SAM.'
