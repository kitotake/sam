$ErrorActionPreference = 'Stop'

$environment = Join-Path $PSScriptRoot '.venv-tts'
if (-not (Test-Path -LiteralPath (Join-Path $environment 'Scripts\python.exe'))) {
  $basePython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
  if (-not (Test-Path -LiteralPath $basePython)) { $basePython = (Get-Command python -ErrorAction Stop).Source }
  & $basePython -m venv $environment
  if ($LASTEXITCODE -ne 0) { throw 'Impossible de créer l’environnement Qwen3-TTS.' }
}
$python = Join-Path $environment 'Scripts\python.exe'
& $python -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw 'Mise à jour de pip impossible.' }
$trainingPackages = Join-Path $PSScriptRoot '.venv-training\Lib\site-packages'
if (-not (Test-Path -LiteralPath (Join-Path $trainingPackages 'torch\__init__.py'))) {
  throw 'Environnement CUDA QLoRA introuvable. Gardez .venv-training installé.'
}
$sitePackages = Join-Path $environment 'Lib\site-packages'
Set-Content -LiteralPath (Join-Path $sitePackages 'sam-training-packages.pth') -Value $trainingPackages -Encoding ascii
& $python -m pip install --no-deps 'qwen-tts==0.1.1'
if ($LASTEXITCODE -ne 0) { throw 'Installation de Qwen3-TTS impossible.' }
& $python -m pip install --no-deps 'torchaudio==2.6.0' --index-url https://download.pytorch.org/whl/cu126
if ($LASTEXITCODE -ne 0) { throw 'Installation de torchaudio CUDA impossible.' }
& $python -m pip install 'transformers==4.57.3' 'accelerate==1.12.0' gradio librosa soundfile onnxruntime einops sox huggingface-hub
if ($LASTEXITCODE -ne 0) { throw 'Installation de Qwen3-TTS impossible.' }
Write-Host 'Environnement Qwen3-TTS installé.'
