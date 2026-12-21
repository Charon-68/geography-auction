import { useEffect, useRef } from 'react';

interface StarParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  twinklePhase: number;
  hue: string;
  cross: boolean;
}

/**
 * Lightweight 2D cursor-tracer overlay emitting delicate twinkling stars
 * along pointer movement and sparkling bursts on click across pitch-black space.
 */
export function StarCursorTracer({ mode = 'cities' }: { mode?: 'cities' | 'countries' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles: StarParticle[] = [];
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    let lastSpawn = 0;

    const handleResize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };

    const pickColor = () => {
      const r = Math.random();
      if (r < 0.5) return '#FFFFFF';
      if (modeRef.current === 'countries') {
        return r < 0.8 ? '#7CE0FF' : '#C8E9FF';
      }
      return r < 0.8 ? '#F2D272' : '#DCEBFF';
    };

    const spawn = (x: number, y: number, count: number, speed = 28) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const mag = Math.random() * speed;
        particles.push({
          x: x + (Math.random() - 0.5) * 6,
          y: y + (Math.random() - 0.5) * 6,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - 4,
          size: 1.2 + Math.random() * 2.4,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          twinklePhase: Math.random() * Math.PI * 2,
          hue: pickColor(),
          cross: Math.random() > 0.55,
        });
      }
      if (particles.length > 140) {
        particles.splice(0, particles.length - 140);
      }
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastSpawn > 18) {
        lastSpawn = now;
        spawn(e.clientX, e.clientY, 2, 22);
      }
    };

    const handleDown = (e: PointerEvent) => {
      spawn(e.clientX, e.clientY, 10, 82);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerdown', handleDown, { passive: true });

    let frameId = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;

        const progress = p.life / p.maxLife;
        const fade = Math.sin(progress * Math.PI) * (1 - progress * 0.35);
        const twinkle = 0.65 + 0.35 * Math.sin(p.life * 22 + p.twinklePhase);
        const alpha = Math.max(0, fade * twinkle);
        const r = p.size * (1 - progress * 0.35);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.fillStyle = p.hue;

        if (p.cross) {
          // 4-point twinkling star sparkle
          const len = r * 2.8;
          ctx.beginPath();
          ctx.moveTo(0, -len);
          ctx.quadraticCurveTo(0, 0, len, 0);
          ctx.quadraticCurveTo(0, 0, 0, len);
          ctx.quadraticCurveTo(0, 0, -len, 0);
          ctx.quadraticCurveTo(0, 0, 0, -len);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      frameId = requestAnimationFrame(draw);
    };

    frameId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerdown', handleDown);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[2] pointer-events-none"
    />
  );
}
