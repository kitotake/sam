import { useEffect, useRef } from 'react';
import { createOrb, type OrbState } from './orb';

export function SamOrb({ state = 'idle', getLevel, size = 320 }: { state?: OrbState; getLevel?: () => number; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const orb = useRef<ReturnType<typeof createOrb> | null>(null);
  useEffect(() => {
    orb.current = createOrb(canvas.current!);
    return () => orb.current?.destroy();
  }, []);
  useEffect(() => { orb.current?.setState(state); }, [state]);
  useEffect(() => {
    if (state !== 'speaking' || !getLevel) return;
    let frame = requestAnimationFrame(function follow() {
      orb.current?.setLevel(getLevel());
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [state, getLevel]);
  // Le fond doit rester sombre : la lueur s'additionne.
  return <canvas ref={canvas} role="img" aria-label={'SAM : ' + state} style={{ width: size, maxWidth: '100%', aspectRatio: '1' }} />;
}
