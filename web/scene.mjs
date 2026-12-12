import { active, position } from '../src/contacts.mjs';
import { clamp } from '../src/rules.mjs';

const colors = {
  mode: '#7bc4ef', gravity: '#72d4c9', speed: '#b8f58a', pad: '#f0b16a', dual: '#b6a7fb',
  size: '#82a2ef', tempo: '#a4dada', camera: '#9aab9e', checkpoint: '#c6ec85', loop: '#72d4c9',
  key: '#f0d583', token: '#f0b16a'
};

function line(context, x1, y1, x2, y2) {
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}

function field(ctx, width, height) {
  const wash = ctx.createRadialGradient(width * .48, height * .56, 5, width * .48, height * .56, width * .72);
  wash.addColorStop(0, '#24372b');
  wash.addColorStop(.52, '#14241f');
  wash.addColorStop(1, '#0b1515');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#6b947828';
  for (let x = 10; x < width; x += 16) for (let y = 10; y < height; y += 16) ctx.fillRect(x, y, 1, 1);
}

function hatch(ctx, left, top, width, height, color, direction = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let edge = left - height; edge < left + width + height; edge += 9) {
    line(ctx, edge, top + height, edge + height * direction, top);
  }
  ctx.restore();
}

function rails(ctx, width, ceiling, floor) {
  for (const [y, sign] of [[ceiling, -1], [floor, 1]]) {
    ctx.fillStyle = '#131f1d';
    ctx.fillRect(0, sign < 0 ? y - 13 : y, width, 13);
    hatch(ctx, 0, sign < 0 ? y - 13 : y, width, 13, '#78c59d4f', sign);
    ctx.strokeStyle = '#739e83';
    ctx.lineWidth = 1;
    line(ctx, 0, y + .5, width, y + .5);
  }
}

function ring(ctx, x, y, color, size, outline = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  if (!outline) {
    ctx.fillStyle = color;
    ctx.fillRect(-size / 2, -size / 2, size, size);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.1;
  ctx.strokeRect(-size / 2, -size / 2, size, size);
  ctx.restore();
}

function routePath(ctx, states, x, y, side, color) {
  ctx.strokeStyle = color;
  ctx.setLineDash(side ? [2, 6] : [3, 4]);
  ctx.lineWidth = 1.55;
  ctx.beginPath();
  let last;
  for (const sample of states) {
    const body = sample.avatars[side];
    if (!body) {
      last = null;
      continue;
    }
    const px = x(body.x);
    const py = y(body.y);
    if (last && body.x >= last.x - 14 && Math.abs(body.y - last.y) < 36) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
    last = body;
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawObject(ctx, item, visible, state, screen) {
  const { x, y, sx, sy } = screen;
  const at = position(item, state.tick);
  const left = x(at.x);
  const top = y(at.y);
  const width = sx * item.w;
  const height = sy * item.h;
  if (left + width < 0 || left > screen.width) return;
  const color = colors[item.type] ?? '#f09273';
  if (item.type === 'block') {
    ctx.fillStyle = '#43554d';
    ctx.fillRect(left, top, width, height);
    hatch(ctx, left, top, width, height, '#8daea137');
    ctx.strokeStyle = '#829686';
    ctx.strokeRect(left, top, width, height);
    return;
  }
  if (item.type === 'hazard') {
    ctx.fillStyle = visible ? '#61362d99' : '#4a2c2834';
    ctx.fillRect(left, top, width, height);
    if (visible) hatch(ctx, left, top, width, height, '#f092737f');
    ctx.setLineDash(visible ? [] : [3, 4]);
    ctx.strokeStyle = visible ? '#ef987d' : '#e5947370';
    ctx.lineWidth = 1.15;
    ctx.strokeRect(left, top, width, height);
    ctx.setLineDash([]);
    if (item.when?.period) {
      ctx.fillStyle = visible ? '#f2a18a' : '#c58978';
      ctx.font = '9px monospace';
      ctx.fillText('SHUTTER', left - 2, top - 8);
    }
    return;
  }
  if (item.type === 'token' || item.type === 'key') {
    if (!(state.collected & item.bit)) ring(ctx, left + width / 2, top + height / 2, color, 7, item.type === 'key');
    return;
  }
  ctx.globalAlpha = visible ? 1 : .3;
  ctx.fillStyle = color + '22';
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = color + 'ad';
  ctx.setLineDash([3, 5]);
  line(ctx, left + width / 2, top + 1, left + width / 2, top + height - 1);
  ctx.setLineDash([]);
  ring(ctx, left + width / 2, top + height / 2, color, 9);
  ctx.globalAlpha = 1;
}

function avatar(ctx, body, x, y, color, ghost) {
  const centerX = x(body.x);
  const centerY = y(body.y);
  const radius = Math.max(6, Math.abs(x(body.x + body.size) - centerX), Math.abs(y(body.y + body.size) - centerY));
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  if (ghost) ctx.setLineDash([2, 3]);
  else {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color + 'bf';
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.shadowBlur = 0;
  }
  ctx.strokeRect(-radius, -radius, radius * 2, radius * 2);
  ctx.setLineDash([]);
  ctx.fillStyle = '#183628';
  if (!ghost) ctx.fillRect(-radius / 3, -radius / 3, radius / 1.5, radius / 1.5);
  ctx.restore();
}

function labels(ctx, screen, level) {
  const { x, y, width } = screen;
  const exit = x(level.length);
  const top = y(level.ceiling);
  const bottom = y(level.floor);
  ctx.font = '9px monospace';
  ctx.fillStyle = '#a1b7a5';
  ctx.strokeStyle = '#8fad9c52';
  ctx.setLineDash([2, 4]);
  line(ctx, exit, top, exit, bottom);
  ctx.setLineDash([]);
  if (exit < width - 12 && exit > 20) ctx.fillText(level.kind === 'finite' ? 'EXIT' : 'RETURN', exit - 11, top - 8);
  ctx.fillStyle = '#627f6d';
  for (let tick = 0; tick <= level.length; tick += 20) {
    const px = x(tick);
    if (px < 12 || px > width - 20) continue;
    line(ctx, px, bottom + 13, px, bottom + 18);
    if (tick % 40 === 0) ctx.fillText(String(tick).padStart(3, '0'), px - 6, bottom + 31);
  }
}

export function sceneRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  return function draw(world, actor, route, ghost) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const level = world.level;
    const margin = width > 500 ? 38 : 21;
    const capacity = width > 500 ? Math.min(300, level.length + 14) : Math.min(125, level.length + 14);
    const sx = (width - margin * 2) / capacity;
    const sy = (height - 143) / (level.floor - level.ceiling);
    const offset = capacity >= level.length + 14 ? actor.camera * .52 :
      clamp(actor.avatars[0].x - capacity * .31 + actor.camera, 0, level.length + 14 - capacity);
    const x = value => margin + (value - offset) * sx;
    const y = value => 70 + (value - level.ceiling) * sy;
    field(ctx, width, height);
    const top = y(level.ceiling);
    const bottom = y(level.floor);
    ctx.fillStyle = '#5b816514';
    ctx.fillRect(0, top, width, bottom - top);
    ctx.strokeStyle = '#6a9a7b35';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);
    line(ctx, 0, (top + bottom) / 2, width, (top + bottom) / 2);
    ctx.setLineDash([]);
    rails(ctx, width, top, bottom);
    const screen = { x, y, sx, sy, width };
    for (const item of world.objects) {
      drawObject(ctx, item, active(item, actor.tick, actor.keys, actor.avatars[0].mode, world.keyBits), actor, screen);
    }
    labels(ctx, screen, level);
    if (route) {
      routePath(ctx, route.states, x, y, 0, '#c2f68db3');
      routePath(ctx, route.states, x, y, 1, '#89d0d9a9');
    }
    if (ghost) {
      for (const body of ghost.avatars) avatar(ctx, body, x, y, '#bdecf2', true);
    }
    actor.avatars.forEach((body, index) => avatar(ctx, body, x, y, index ? '#7ad5d1' : '#bcf77e', false));
  };
}
