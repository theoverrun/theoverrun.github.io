// Player movement physics. Pure functions so the same code runs in the game and in tests.
import { PHYS, TILE } from './config.js';
import { T_ONEWAY, T_SPIKE } from './world.js';

export function makeBody(x, y, w, h) {
  return {
    x, y, w, h, vx: 0, vy: 0, facing: 1,
    onGround: false, onOneway: false, coyote: 0, jumpBuf: 0, jumping: false,
    dashT: 0, dashCd: 0, airDash: true, canDouble: true,
    wallDir: 0, wallLock: 0, wallCoyote: 0, lastWall: 0,
    grapple: null, hang: false, dropT: 0, ignoreDyn: false,
    landed: false, justJumped: false, spike: false, justDashed: false, justWallJumped: false, justDoubleJumped: false,
  };
}

function solid(world, tx, ty, b) { return world.solidAt(tx, ty, b.ignoreDyn); }

// true when the body's box covers any solid tile
export function overlapsSolid(world, b) {
  const x0 = Math.floor((b.x + 1) / TILE), x1 = Math.floor((b.x + b.w - 1) / TILE);
  const y0 = Math.floor((b.y + 1) / TILE), y1 = Math.floor((b.y + b.h - 1) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid(world, tx, ty, b)) return true;
  return false;
}

// if something put the body inside a wall or the ground, move it to the nearest free spot (up first)
export function unstick(world, b) {
  if (!overlapsSolid(world, b)) return false;
  const ox = b.x, oy = b.y;
  for (let r = 2; r <= TILE * 6; r += 2) {
    for (const [dx, dy] of [[0, -r], [-r, 0], [r, 0], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]]) {
      b.x = ox + dx; b.y = oy + dy;
      if (!overlapsSolid(world, b)) { b.vx = 0; b.vy = 0; b.dashT = 0; b.unstuck = true; return true; }
    }
  }
  b.x = ox; b.y = oy; return false;
}

function collideX(world, b, dx) {
  // move in steps no bigger than a quarter tile so a fast dash can't skip through a thin wall
  const n = Math.max(1, Math.ceil(Math.abs(dx) / (TILE / 4)));
  if (n > 1) { for (let i = 0; i < n; i++) { const h = collideX1(world, b, dx / n); if (h) return h; } return 0; }
  return collideX1(world, b, dx);
}

function collideX1(world, b, dx) {
  b.x += dx;
  const top = Math.floor((b.y + 1) / TILE), bot = Math.floor((b.y + b.h - 1) / TILE);
  if (dx > 0) {
    const tx = Math.floor((b.x + b.w) / TILE);
    for (let ty = top; ty <= bot; ty++) if (solid(world, tx, ty, b)) { b.x = tx * TILE - b.w - 0.001; b.vx = 0; return 1; }
  } else if (dx < 0) {
    const tx = Math.floor(b.x / TILE);
    for (let ty = top; ty <= bot; ty++) if (solid(world, tx, ty, b)) { b.x = (tx + 1) * TILE + 0.001; b.vx = 0; return -1; }
  }
  return 0;
}

function collideY(world, b, dy) {
  const prevBottom = b.y + b.h;
  b.y += dy;
  const left = Math.floor((b.x + 1) / TILE), right = Math.floor((b.x + b.w - 1) / TILE);
  if (dy > 0) {
    const ty = Math.floor((b.y + b.h) / TILE);
    for (let tx = left; tx <= right; tx++) {
      const t = world.tile(tx, ty);
      const isOne = t === T_ONEWAY && b.dropT <= 0 && prevBottom <= ty * TILE + 0.5;
      if (solid(world, tx, ty, b) || isOne) {
        b.y = ty * TILE - b.h; b.vy = 0; b.onOneway = !solid(world, tx, ty, b) && isOne; return 1;
      }
    }
  } else if (dy < 0) {
    const ty = Math.floor(b.y / TILE);
    // v2.15: corner correction. Clipping a ceiling corner by a few pixels slides you past it instead of stopping the jump
    const hitL = solid(world, left, ty, b), hitR = solid(world, right, ty, b);
    let mid = false; for (let tx = left + 1; tx < right; tx++) if (solid(world, tx, ty, b)) mid = true;
    if (!mid && hitL !== hitR) {
      const push = hitL ? (left + 1) * TILE - b.x + 0.01 : -((b.x + b.w) - right * TILE + 0.01);
      if (Math.abs(push) <= 9) {
        const ox = b.x; b.x += push;
        if (!overlapsSolid(world, b)) return 0;
        b.x = ox;
      }
    }
    for (let tx = left; tx <= right; tx++) if (solid(world, tx, ty, b)) { b.y = (ty + 1) * TILE + 0.001; b.vy = 0; return -1; }
  }
  return 0;
}

function touchingWall(world, b, dir) {
  const tx = dir > 0 ? Math.floor((b.x + b.w + 1) / TILE) : Math.floor((b.x - 1) / TILE);
  const t1 = Math.floor((b.y + 6) / TILE), t2 = Math.floor((b.y + b.h - 8) / TILE);
  for (let ty = t1; ty <= t2; ty++) if (solid(world, tx, ty, b)) return true;
  return false;
}

export function groundCheck(world, b) {
  const ty = Math.floor((b.y + b.h + 1) / TILE);
  const left = Math.floor((b.x + 1) / TILE), right = Math.floor((b.x + b.w - 1) / TILE);
  let on = false, one = false;
  for (let tx = left; tx <= right; tx++) {
    if (solid(world, tx, ty, b)) on = true;
    else if (world.tile(tx, ty) === T_ONEWAY && b.dropT <= 0 && Math.abs(b.y + b.h - ty * TILE) < 2) { on = true; one = true; }
  }
  return { on, one: one && !on ? true : one };
}

export function touchesSpike(world, b) {
  const l = Math.floor((b.x + 4) / TILE), r = Math.floor((b.x + b.w - 4) / TILE);
  const t = Math.floor((b.y + 8) / TILE), bt = Math.floor((b.y + b.h - 2) / TILE);
  for (let ty = t; ty <= bt; ty++) for (let tx = l; tx <= r; tx++) {
    if (world.tile(tx, ty) === T_SPIKE) {
      // spikes occupy the lower ~60% of their tile
      if (b.y + b.h - 2 > ty * TILE + 12) return true;
    }
  }
  return false;
}

// anchors: array of {x,y} pixel positions. abil: {dash, walljump, grapple, double}
export function stepBody(b, inp, world, dt, abil, anchors = [], speedMul = 1) {
  b.landed = b.justJumped = b.spike = b.justDashed = b.justWallJumped = b.justDoubleJumped = false;
  const P = PHYS;
  b.unstuck = false;
  unstick(world, b);
  b.dropT = Math.max(0, b.dropT - dt);
  b.dashCd = Math.max(0, b.dashCd - dt);
  b.wallLock = Math.max(0, b.wallLock - dt);
  b.wallCoyote = Math.max(0, b.wallCoyote - dt);
  if (inp.jumpPressed) b.jumpBuf = P.jumpBuffer; else b.jumpBuf = Math.max(0, b.jumpBuf - dt);

  const move = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  if (move && !b.wallLock && !b.grapple) b.facing = move;

  // ---- grapple ----
  if (inp.grapplePressed && abil.grapple) {
    if (b.grapple) { b.grapple = null; b.hang = false; }
    else {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      let best = null, bd = P.grappleRange;
      for (const a of anchors) {
        const d = Math.hypot(a.x - cx, a.y - cy);
        if (d < bd && a.y < cy + 40 && world.los(cx, cy - 10, a.x, a.y + 6)) { bd = d; best = a; }
      }
      if (best) { b.grapple = best; b.hang = false; b.dashT = 0; }
    }
  }
  if (b.grapple) {
    const tx = b.grapple.x - b.w / 2, ty = b.grapple.y + 14;
    const dx = tx - b.x, dy = ty - b.y;
    const d = Math.hypot(dx, dy);
    if (d < 10) { b.hang = true; b.vx = 0; b.vy = 0; b.x = tx; b.y = ty; }
    else { b.vx = (dx / d) * P.grappleSpeed; b.vy = (dy / d) * P.grappleSpeed; }
    b.canDouble = true; b.airDash = true;
    if (b.jumpBuf > 0 && (b.hang || d < 80)) {
      b.grapple = null; b.hang = false; b.jumpBuf = 0;
      b.vy = -P.jumpV * 0.9; b.vx = move * P.runSpeed; b.justJumped = true; b.jumping = true;
    }
    if (b.grapple) {
      const hx = collideX(world, b, b.vx * dt), hy = collideY(world, b, b.vy * dt);
      if ((hx || hy) && !b.hang && d > 30) { /* blocked: keep pulling but avoid sticking */ if (hy === -1 || hx) b.grapple = null; }
      b.onGround = false;
      b.spike = touchesSpike(world, b);
      return b;
    }
  }

  // ---- dash ----
  if (inp.dashPressed && abil.dash && b.dashCd <= 0 && (b.onGround || b.airDash) && b.dashT <= 0) {
    b.dashT = P.dashTime; b.dashCd = P.dashCooldown; b.justDashed = true;
    if (!b.onGround) b.airDash = false;
    b.vx = b.facing * P.dashSpeed; b.vy = 0;
  }
  if (b.dashT > 0) {
    b.dashT -= dt;
    b.vx = b.facing * P.dashSpeed; b.vy = 0;
    const hit = collideX(world, b, b.vx * dt);
    if (hit) b.dashT = 0;
    const g = groundCheck(world, b);
    b.onGround = g.on; b.onOneway = g.one;
    if (b.onGround) { b.canDouble = true; b.lastWall = 0; }
    b.spike = touchesSpike(world, b);
    return b;
  }

  // ---- horizontal ----
  const maxV = P.runSpeed * speedMul;
  if (!b.wallLock) {
    const acc = b.onGround ? P.accelGround : P.accelAir;
    if (move) {
      b.vx += move * acc * dt;
      if (Math.abs(b.vx) > maxV) b.vx = Math.sign(b.vx) * Math.max(maxV, Math.abs(b.vx) - P.friction * dt);
    } else if (b.onGround) {
      const f = P.friction * dt;
      b.vx = Math.abs(b.vx) <= f ? 0 : b.vx - Math.sign(b.vx) * f;
    } else {
      b.vx *= Math.pow(0.15, dt);
    }
  }

  // ---- wall slide ----
  b.wallDir = 0;
  if (abil.walljump && !b.onGround) {
    for (const dir of [-1, 1]) {
      if (move === dir && touchingWall(world, b, dir) && b.lastWall !== dir) {
        b.wallDir = dir; b.wallCoyote = 0.1; b.wallSide = dir;
      }
    }
    if (b.wallDir && b.vy > P.wallSlide) b.vy = P.wallSlide;
  }

  // ---- jump ----
  if (b.onGround) { b.coyote = P.coyote; b.canDouble = true; b.airDash = true; b.lastWall = 0; }
  else b.coyote = Math.max(0, b.coyote - dt);

  if (inp.downPressed && b.onGround && b.onOneway) { b.dropT = 0.22; b.onGround = false; b.y += 2; }

  if (b.jumpBuf > 0) {
    if (b.coyote > 0) {
      b.vy = -P.jumpV; b.coyote = 0; b.jumpBuf = 0; b.jumping = true; b.justJumped = true; b.onGround = false;
    } else if (abil.walljump && (b.wallDir || b.wallCoyote > 0) && b.wallSide && b.lastWall !== b.wallSide) {
      const side = b.wallSide;
      b.vx = -side * P.wallJumpVX; b.vy = -P.wallJumpVY; b.wallLock = 0.16; b.lastWall = side;
      b.facing = -side; b.jumpBuf = 0; b.jumping = true; b.justWallJumped = true; b.wallCoyote = 0; b.wallDir = 0;
      b.airDash = true;
    } else if (abil.double && b.canDouble) {
      b.vy = -P.doubleJumpV; b.canDouble = false; b.jumpBuf = 0; b.jumping = true; b.justDoubleJumped = true;
    }
  }
  if (!inp.jumpHeld && b.jumping && b.vy < 0) { b.vy *= P.jumpCut; b.jumping = false; }
  if (b.vy >= 0) b.jumping = false;

  // ---- gravity ----
  b.vy = Math.min(P.maxFall, b.vy + P.gravity * dt);

  collideX(world, b, b.vx * dt);
  const wasGround = b.onGround;
  const hy = collideY(world, b, b.vy * dt);
  if (hy === -1) b.jumping = false;
  const g = groundCheck(world, b);
  b.onGround = g.on && b.vy >= 0;
  b.onOneway = g.one;
  if (b.onGround && !wasGround) b.landed = true;
  b.spike = touchesSpike(world, b);
  return b;
}
