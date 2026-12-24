export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';
type P = [number, number, number];

const STATES = { // vitesse, rayon des anneaux, lueur
  idle: [0.25, 1, 0.55], listening: [0.45, 0.86, 0.75],
  thinking: [1.5, 0.96, 0.8], speaking: [0.6, 1.02, 0.9]
};

function onSphere(lat: number, lon: number, r: number): P {
  return [r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon)];
}

// Filaments en « circuit » : des petits pas alignés sur la latitude ou la longitude.
function shell(count: number, r: number, step: number): P[][] {
  return Array.from({ length: count }, () => {
    let lat = Math.asin(Math.random() * 2 - 1), lon = Math.random() * Math.PI * 2;
    const line = [onSphere(lat, lon, r)];
    for (let i = 0; i < 5; i++) {
      const d = (Math.random() - 0.5) * step * 2;
      if (i % 2) lat = Math.max(-1.5, Math.min(1.5, lat + d));
      else lon += d / Math.max(0.3, Math.cos(lat));
      line.push(onSphere(lat, lon, r));
    }
    return line;
  });
}

// Anneau : une bande d'arcs irréguliers.
function ring(r: number): P[][] {
  return Array.from({ length: 90 }, () => {
    const start = Math.random() * Math.PI * 2, length = 0.15 + Math.random() * 0.6;
    const radius = r + (Math.random() - 0.5) * 0.05, y = (Math.random() - 0.5) * 0.06;
    return Array.from({ length: 8 }, (_, i): P => {
      const a = start + length * i / 7;
      return [radius * Math.cos(a), y, radius * Math.sin(a)];
    });
  });
}

export function createOrb(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setState(_: OrbState) {}, setLevel(_: number) {}, destroy() {} };
  const outer = shell(520, 1, 0.14), core = shell(260, 0.42, 0.5);
  const rings = [ring(1.08), ring(1.02), ring(0.95)];
  const tilts = [[0.18, 0.05], [1.1, 0.7], [-0.8, -0.5]];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state: OrbState = 'idle', level = -1, frame = 0, last = 0, angle = 0;
  let [speed, radius, glow] = STATES.idle;

  function draw(lines: P[][], scale: number, ax: number, ay: number, az: number, alpha: number) {
    const half = canvas.width / 2, unit = canvas.width * 0.38 * scale;
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
    const back = new Path2D(), front = new Path2D();
    for (const line of lines) {
      let path = back;
      line.forEach(([x, y, z], i) => {
        const y1 = y * cx - z * sx, z1 = y * sx + z * cx;      // inclinaison
        const x2 = x * cz - y1 * sz, y2 = x * sz + y1 * cz;    // roulis
        const x3 = x2 * cy + z1 * sy, z3 = z1 * cy - x2 * sy;  // rotation
        const k = unit * 3.5 / (3.5 - z3);
        if (i === 0) { path = z3 > 0 ? front : back; path.moveTo(half + x3 * k, half + y2 * k); }
        else path.lineTo(half + x3 * k, half + y2 * k);
      });
    }
    for (const [path, a] of [[back, alpha * 0.4], [front, alpha]] as const) {
      ctx!.strokeStyle = `rgba(214,150,82,${a * 0.14})`; ctx!.lineWidth = canvas.width / 130; ctx!.stroke(path);
      ctx!.strokeStyle = `rgba(255,205,145,${a})`; ctx!.lineWidth = canvas.width / 900; ctx!.stroke(path);
    }
  }

  function render(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
    if (size && canvas.width !== size) canvas.width = canvas.height = size;
    const target = STATES[state], ease = Math.min(1, dt * 4);
    speed += (target[0] - speed) * ease; radius += (target[1] - radius) * ease; glow += (target[2] - glow) * ease;
    angle += dt * speed * (calm ? 0.2 : 1);
    // Sans niveau audio réel, la parole est simulée.
    const t = now / 1000;
    const voice = state !== 'speaking' || calm ? 0 : level >= 0 ? level : Math.abs(Math.sin(t * 7) * Math.sin(t * 2.3));
    const w = canvas.width, c = w / 2;
    ctx!.globalCompositeOperation = 'source-over';
    ctx!.clearRect(0, 0, w, w);
    ctx!.globalCompositeOperation = 'lighter';
    const halo = ctx!.createRadialGradient(c, c, 0, c, c, w * (0.22 + voice * 0.08));
    halo.addColorStop(0, `rgba(255,170,90,${0.28 * glow + voice * 0.3})`);
    halo.addColorStop(1, 'rgba(255,140,60,0)');
    ctx!.fillStyle = halo; ctx!.fillRect(0, 0, w, w);
    draw(outer, 1, 0.3, angle * 0.5, 0.1, 0.55 * glow + 0.1);
    draw(core, 1 + voice * 0.35, angle * 0.7, -angle, 0, 0.45 * glow);
    rings.forEach((r, i) => draw(r, radius + voice * 0.04, tilts[i][0], angle * (i ? (i === 1 ? 1.1 : -0.8) : 0.3), tilts[i][1], glow));
    frame = requestAnimationFrame(render);
  }
  frame = requestAnimationFrame(render);

  return {
    setState(next: OrbState) { state = next; },
    setLevel(value: number) { level = value; }, // 0 à 1
    destroy() { cancelAnimationFrame(frame); }
  };
}
