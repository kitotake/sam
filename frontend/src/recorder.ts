// Enregistre une phrase : s'arrête après un silence, sans rien envoyer si personne n'a parlé.
export async function recordPhrase(signal: AbortSignal): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const context = new AudioContext();
  try {
    if (signal.aborted) return null;
    await context.resume();
    const node = context.createAnalyser(); node.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(node);
    const data = new Uint8Array(node.fftSize);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = event => { chunks.push(event.data); };
    recorder.start();
    const start = Date.now();
    let noise = 0.01, lastVoice = 0, voiced = 0;
    await new Promise<void>(resolve => {
      const timer = setInterval(() => {
        node.getByteTimeDomainData(data);
        const level = Math.sqrt(data.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / data.length);
        const now = Date.now();
        // Seuil relatif au bruit ambiant.
        if (level > Math.max(0.02, noise * 2.5)) { lastVoice = now; voiced++; }
        else noise = noise * 0.95 + level * 0.05;
        const silence = voiced >= 3 ? now - lastVoice > 1200 : now - start > 8000;
        if (signal.aborted || silence || now - start > 30000) { clearInterval(timer); resolve(); }
      }, 50);
    });
    await new Promise<void>(resolve => { recorder.onstop = () => resolve(); recorder.stop(); });
    return signal.aborted || voiced < 3 ? null : new Blob(chunks, { type: recorder.mimeType });
  } finally {
    stream.getTracks().forEach(track => track.stop());
    void context.close();
  }
}
