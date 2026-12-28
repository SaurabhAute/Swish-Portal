import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import land from './globeLand.json';
import './SwishGlobe.css';

const circle = Math.PI * 2;
// Natural Earth 1:110m land via world-atlas. Rows run from 87°N to 87°S
// in 3° steps, with fewer samples near the poles for even dot spacing.
const points = land.flatMap((row, i) => {
  const lat = (87 - i * 3) * Math.PI / 180;
  return [...row].map((bit, j) => {
    const lon = (j + (i % 2) / 2) * circle / row.length - Math.PI;
    return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat),
      Math.cos(lat) * Math.cos(lon), bit === '1'];
  });
});

function draw(ctx, angle, orbit, colors) {
  const { paper, green, red, ink, mustard } = colors;
  ctx.clearRect(-250, -156, 500, 312);
  function dot(x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, circle);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function ring(front) {
    ctx.save();
    ctx.rotate(-.36);
    ctx.beginPath();
    ctx.ellipse(0, 0, 201, 59, 0, front ? 0 : Math.PI, front ? Math.PI : circle);
    ctx.strokeStyle = red;
    ctx.lineWidth = 3;
    ctx.stroke();
    ['@', '♥', '✦'].forEach((icon, i) => {
      const phase = orbit + i * circle / 3;
      if ((Math.sin(phase) >= 0) !== front) return;
      ctx.save();
      ctx.translate(201 * Math.cos(phase), 59 * Math.sin(phase));
      ctx.rotate(.36);
      dot(0, 0, 26, [mustard, red, ink][i]);
      ctx.fillStyle = i ? paper : ink;
      ctx.font = 'bold 29px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(icon, 0, 9);
      ctx.restore();
    });
    ctx.restore();
  }
  ring(false);
  dot(0, 0, 124, green);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  ctx.save();
  ctx.rotate(.17);
  for (const [x, y, z, solid] of points) {
    const depth = z * cos - x * sin;
    if (depth <= 0) continue;
    dot(122 * (x * cos + z * sin), 122 * y,
      (.48 + .52 * depth) * (solid ? 2.55 : 1), solid ? paper : '#79a58f');
  }
  ctx.restore();
  ring(true);
}

export default function SwishGlobe() {
  const canvas = useRef(null);
  const [paused, setPaused] = useState(false);
  const rotation = useRef({ angle: -.55, orbit: .25, shift: 0 });
  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext('2d');
    const style = getComputedStyle(el);
    const colors = Object.fromEntries(['paper', 'green', 'red', 'ink', 'mustard']
      .map(name => [name, style.getPropertyValue('--' + name).trim()]));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const state = rotation.current;
    let frame, last, target = 0;
    function tick(now) {
      const dt = Math.min((now - last) / 1000, .06);
      if (dt >= .03) {
        last = now;
        state.angle += dt * .34;
        state.orbit += dt * .48;
        state.shift += (target - state.shift) * .12;
        draw(ctx, state.angle + state.shift, state.orbit, colors);
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      draw(ctx, state.angle + state.shift, state.orbit, colors);
      if (!paused && !reduced.matches && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function move(e) {
      target = e.type === 'pointerleave' ? 0 : (e.offsetX / el.clientWidth - .5) * 2;
    }
    ctx.setTransform(3, 0, 0, 3, 750, 468);
    sync();
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', move);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', move);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
    };
  }, [paused]);

  return (
    <div className="swish-globe">
      <canvas ref={canvas} width="1500" height="936" aria-hidden="true" />
      <button type="button" onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Play globe animation' : 'Pause globe animation'}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </div>
  );
}
