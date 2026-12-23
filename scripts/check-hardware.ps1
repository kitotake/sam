$ErrorActionPreference = 'Stop'
Write-Output 'GPU détectés par NVIDIA'
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  & nvidia-smi --query-gpu=name,memory.total,memory.free,driver_version --format=csv,noheader
} else {
  Write-Output 'nvidia-smi indisponible.'
}
Write-Output 'Python et PyTorch'
if (Get-Command python -ErrorAction SilentlyContinue) {
  try {
    & python --version
    if ($LASTEXITCODE -eq 0) {
      & python -c "import torch; print('PyTorch:', torch.__version__); print('CUDA disponible:', torch.cuda.is_available()); print('Mémoire CUDA:', torch.cuda.mem_get_info() if torch.cuda.is_available() else 'indisponible')"
      if ($LASTEXITCODE -ne 0) { Write-Output 'PyTorch indisponible dans cet environnement.' }
    }
  } catch {
    Write-Output 'Python indisponible dans cet environnement.'
  }
} else {
  Write-Output 'Python indisponible.'
}
