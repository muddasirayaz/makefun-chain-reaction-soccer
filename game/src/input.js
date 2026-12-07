// input.js — keyboard + mouse for the player-controlled Crimson outfielder.
// WASD/arrows move, Shift sprints (stamina), X or click passes, Space shoots.
// Click a teammate to pass to them; click the far goal to shoot at it.

import { PITCH, W, H, dist, passBall, shootBall, trySteal, goalLine } from "./world.js";

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
    pressed: new Set(), // edge-triggered keys, consumed once per frame
  };
  const code = (e) => e.code;
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => input.keys.delete(e.code));
  canvas.addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - r.left) / r.width) * W;
    input.mouse.y = ((e.clientY - r.top) / r.height) * H;
  });
  canvas.addEventListener("mousedown", (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.clickX = ((e.clientX - r.left) / r.width) * W;
    input.mouse.clickY = ((e.clientY - r.top) / r.height) * H;
    input.mouse.clicked = true;
  });
  window.addEventListener("blur", () => input.keys.clear());
  return input;
}

export function endFrame(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}

function nearestTeammateInDirection(state, from, tx, ty) {
  // Teammate best aligned with the from -> (tx,ty) direction.
  let best = null, bestScore = -1e9;
  const dx = tx - from.x, dy = ty - from.y;
  const len = Math.hypot(dx, dy) || 1;
  for (const p of state.players) {
    if (p.team !== from.team || p === from) continue;
    const px = p.x - from.x, py = p.y - from.y;
    const pd = Math.hypot(px, py) || 1;
    const align = (px * dx + py * dy) / (pd * len);
    const score = align * 2 - pd / 900;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function clickedGoal(state, x, y) {
  const gx = goalLine("crimson");
  return Math.abs(x - gx) < 70 && Math.abs(y - H / 2) < 110;
}

export function updatePlayer(state, input, dt) {
  if (state.screen !== "play") return;
  const p = state.controlled;
  if (!p) return;

  // Movement.
  let mx = 0, my = 0;
  const k = input.keys;
  if (k.has("KeyA") || k.has("ArrowLeft")) mx -= 1;
  if (k.has("KeyD") || k.has("ArrowRight")) mx += 1;
  if (k.has("KeyW") || k.has("ArrowUp")) my -= 1;
  if (k.has("KeyS") || k.has("ArrowDown")) my += 1;
  const sprint = k.has("ShiftLeft") || k.has("ShiftRight");
  const len = Math.hypot(mx, my);
  if (len > 0) {
    state.humanActive = true; // the human is driving this frame
    const base = 245 * (sprint ? 1.45 : 1) * (p.stamina < 20 ? 0.75 : 1);
    p.vx = (mx / len) * base; p.vy = (my / len) * base;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.sprinting = sprint;
  } else {
    p.vx *= 0.8; p.vy *= 0.8; p.sprinting = false;
  }
  p.x = Math.max(PITCH.x + 12, Math.min(PITCH.x + PITCH.w - 12, p.x));
  p.y = Math.max(PITCH.y + 12, Math.min(PITCH.y + PITCH.h - 12, p.y));

  // Pressing: shoulder-to-shoulder with the Navy carrier steals it.
  const b = state.ball;
  if (b.owner && b.owner.team === "navy") trySteal(state, p, b.owner, dt);

  // Pass: X key, or click (toward the click point).
  const wantPass = input.pressed.has("KeyX") || input.mouse.clicked;
  if (wantPass) state.humanActive = true;
  if (wantPass && b.owner === p) {
    if (input.mouse.clicked && clickedGoal(state, input.mouse.clickX, input.mouse.clickY)) {
      shootBall(state, p, input.mouse.clickY);
    } else {
      const tx = input.mouse.clicked ? input.mouse.clickX : p.x + 260;
      const ty = input.mouse.clicked ? input.mouse.clickY : p.y;
      const target = nearestTeammateInDirection(state, p, tx, ty);
      if (target) passBall(state, p, target);
    }
  }

  // Shoot: Space aims at the mouse height on the goal line.
  if (input.pressed.has("Space")) state.humanActive = true;
  if (input.pressed.has("Space") && b.owner === p) {
    shootBall(state, p, input.mouse.y || H / 2);
  }

  // Auto-switch control to whoever just received the ball.
  if (b.owner && b.owner.team === "crimson" && b.owner !== p) {
    state.controlled = b.owner;
  }
}

export function titleInput(state, input) {
  // Start the match from the title, restart from the end screen.
  const go = input.pressed.has("Enter") || input.pressed.has("Space") || input.mouse.clicked;
  if (state.screen === "title" && go) {
    state.screen = "play";
    return true;
  }
  if (state.screen === "end" && (input.pressed.has("KeyR") || go)) return "restart";
  return false;
}
