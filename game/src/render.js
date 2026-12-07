// render.js — everything the judge sees: stands + crowd, marked pitch, kits,
// ball with its curve trail, scoreboard + clock, chain meter, goal banners.

import { W, H, PITCH, GOAL_HALF, TEAM, clockText, THUNDER_CHAIN } from "./world.js";

// Seeded crowd so every render is stable frame to frame.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CROWD = [];
{
  const rnd = mulberry32(20261207);
  const palette = ["#f4f1de", "#e63946", "#ffd60a", "#2ec4b6", "#a8dadc", "#ff9f1c", "#ffffff"];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 150; i++) {
      CROWD.push({ x: 60 + (i / 150) * (W - 120) + (rnd() - 0.5) * 6, y: 34 + row * 16, c: palette[(rnd() * palette.length) | 0], ph: rnd() * 6.28, top: true });
    }
    for (let i = 0; i < 150; i++) {
      CROWD.push({ x: 60 + (i / 150) * (W - 120) + (rnd() - 0.5) * 6, y: H - 44 + row * 16, c: palette[(rnd() * palette.length) | 0], ph: rnd() * 6.28, top: false });
    }
  }
}

export function render(ctx, state) {
  drawArena(ctx, state);
  drawPitch(ctx);
  drawGoals(ctx);
  if (state.screen === "title") { drawTitle(ctx, state); drawBall(ctx, state); drawHud(ctx, state); return; }
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  drawConfetti(ctx, state);
  drawHud(ctx, state);
  if (state.screen === "goal" && state.banner) drawBanner(ctx, state.banner.text, state.banner.sub);
  if (state.screen === "end") drawEnd(ctx, state);
}

function drawArena(ctx, state) {
  // Night arena: dark surround, lit stands top and bottom.
  ctx.fillStyle = "#0d1b2e";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#14273f";
  ctx.fillRect(0, 0, W, 96);
  ctx.fillRect(0, H - 66, W, 66);
  ctx.fillStyle = "#1d3557";
  ctx.fillRect(0, 96, W, 4);
  ctx.fillRect(0, H - 70, W, 4);
  // Floodlight glow.
  const g = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 700);
  g.addColorStop(0, "rgba(255,255,220,0.10)");
  g.addColorStop(1, "rgba(255,255,220,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Crowd dots; they bounce when the crowd is excited.
  const t = state.visualTime;
  const excite = state.crowdExcite;
  for (const fan of CROWD) {
    const bounce = Math.abs(Math.sin(t * 6 + fan.ph)) * 7 * excite + Math.sin(t * 2 + fan.ph) * 0.8;
    ctx.fillStyle = fan.c;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y - bounce, 3.4, 0, 6.283);
    ctx.fill();
  }
  // Stand labels.
  ctx.fillStyle = "rgba(244,241,222,0.55)";
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("NORTH STAND", 24, 20);
  ctx.textAlign = "right";
  ctx.fillText("SOUTH STAND", W - 24, H - 12);
}

function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  // Mow stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? "#2a9d4a" : "#238a3f";
    ctx.fillRect(x + (i * w) / 10, y, w / 10, h);
  }
  // Touchlines.
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  // Halfway line + centre circle + spot.
  ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 62, 0, 6.283); ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 4, 0, 6.283); ctx.fill();
  // Penalty boxes + six-yard boxes + arcs + corner arcs.
  for (const side of [0, 1]) {
    const bx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(side === 0 ? x : x + w - 150, y + h / 2 - 130, 150, 260);
    ctx.strokeRect(side === 0 ? x : x + w - 62, y + h / 2 - 78, 62, 156);
    ctx.beginPath();
    ctx.arc(bx + dir * 150, y + h / 2, 54, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(bx, y, 14, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.arc(bx, y + h, 14, 0, 6.283); ctx.stroke();
    // Penalty spot.
    ctx.beginPath(); ctx.arc(bx + dir * 104, y + h / 2, 4, 0, 6.283); ctx.fill();
  }
}

function drawGoals(ctx) {
  const { x, y, w, h } = PITCH;
  const cy = y + h / 2;
  for (const side of [0, 1]) {
    const gx = side === 0 ? x : x + w;
    const dir = side === 0 ? -1 : 1;
    // Net box behind the line.
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(Math.min(gx, gx + dir * 26), cy - GOAL_HALF, 26, GOAL_HALF * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * (i * 26) / 4, cy - GOAL_HALF);
      ctx.lineTo(gx + dir * (i * 26) / 4, cy + GOAL_HALF);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, cy - GOAL_HALF + (i * GOAL_HALF * 2) / 6);
      ctx.lineTo(gx + dir * 26, cy - GOAL_HALF + (i * GOAL_HALF * 2) / 6);
      ctx.stroke();
    }
    // Posts + crossbar.
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(gx, cy - GOAL_HALF); ctx.lineTo(gx, cy + GOAL_HALF); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx, cy - GOAL_HALF); ctx.lineTo(gx + dir * 26, cy - GOAL_HALF); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx, cy + GOAL_HALF); ctx.lineTo(gx + dir * 26, cy + GOAL_HALF); ctx.stroke();
  }
}

function drawPlayers(ctx, state) {
  // Keepers first, then outfielders, controlled player last (on top).
  const order = [...state.players].sort((a, b) => (a === state.controlled ? 1 : 0) - (b === state.controlled ? 1 : 0));
  for (const p of order) drawPlayer(ctx, state, p);
}

function drawPlayer(ctx, state, p) {
  const team = TEAM[p.team];
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 13, 14, 5, 0, 0, 6.283); ctx.fill();
  // Controlled-player ring.
  if (p === state.controlled && state.screen === "play") {
    ctx.strokeStyle = "#ffd60a";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, 6.283); ctx.stroke();
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 34); ctx.lineTo(p.x - 7, p.y - 24); ctx.lineTo(p.x + 7, p.y - 24); ctx.closePath(); ctx.fill();
  }
  // Body: shirt circle + shorts + head.
  ctx.fillStyle = team.shorts;
  ctx.beginPath(); ctx.arc(p.x, p.y + 7, 11, 0, 6.283); ctx.fill();
  ctx.fillStyle = team.shirt;
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 6.283); ctx.fill();
  ctx.fillStyle = p.role === "keeper" ? "#ffd60a" : team.sock;
  ctx.beginPath(); ctx.arc(p.x, p.y - 12, 7, 0, 6.283); ctx.fill();
  // Shirt number.
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(String(p.number), p.x, p.y + 1);
  // Kick flash.
  if (p.kickFlash > 0) {
    ctx.strokeStyle = `rgba(255,214,10,${p.kickFlash / 0.22})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 18 + (0.22 - p.kickFlash) * 60, 0, 6.283); ctx.stroke();
  }
  // Stamina arc under the controlled player.
  if (p === state.controlled && state.screen === "play") {
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 27, -Math.PI / 2, -Math.PI / 2 + 6.283); ctx.stroke();
    ctx.strokeStyle = p.stamina < 25 ? "#ff5964" : "#2ec4b6";
    ctx.beginPath(); ctx.arc(p.x, p.y, 27, -Math.PI / 2, -Math.PI / 2 + 6.283 * (p.stamina / 100)); ctx.stroke();
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  // Curve trail — the visible record of a bending shot.
  if (b.trail.length > 1) {
    for (let i = 1; i < b.trail.length; i++) {
      const a = i / b.trail.length;
      ctx.strokeStyle = `rgba(255,214,10,${a * 0.85})`;
      ctx.lineWidth = 2 + a * 3;
      ctx.beginPath();
      ctx.moveTo(b.trail[i - 1].x, b.trail[i - 1].y);
      ctx.lineTo(b.trail[i].x, b.trail[i].y);
      ctx.stroke();
    }
  }
  // Shadow + ball + panels.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(b.x + 3, b.y + 8, 9, 4, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, 6.283); ctx.fill();
  ctx.strokeStyle = "#1d3557";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, 6.283); ctx.stroke();
  ctx.fillStyle = "#1d3557";
  ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x - 6, b.y - 4, 1.8, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 6, b.y - 4, 1.8, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x, b.y + 6, 1.8, 0, 6.283); ctx.fill();
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
    ctx.fillStyle = c.c;
    ctx.fillRect(c.x, c.y, c.s, c.s * 0.6);
  }
  ctx.globalAlpha = 1;
}

function drawHud(ctx, state) {
  // Scoreboard pill, top centre.
  ctx.fillStyle = "rgba(13,27,46,0.92)";
  roundRect(ctx, W / 2 - 210, 8, 420, 44, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, W / 2 - 210, 8, 420, 44, 10);
  ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "800 22px system-ui, sans-serif";
  ctx.fillStyle = "#ff8080";
  ctx.fillText("CRI", W / 2 - 150, 31);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${state.score.crimson} – ${state.score.navy}`, W / 2, 31);
  ctx.fillStyle = "#8ecae6";
  ctx.fillText("NAV", W / 2 + 150, 31);
  ctx.font = "700 20px system-ui, sans-serif";
  ctx.fillStyle = state.overtime ? "#ffd60a" : "#ffffff";
  ctx.fillText(state.overtime ? "GOLDEN GOAL" : clockText(state), W / 2 + 96, 31);
  // Chain meter: three pips on a dark pill so they read over the crowd.
  ctx.fillStyle = "rgba(13,27,46,0.85)";
  roundRect(ctx, W / 2 - 128, 54, 300, 26, 8);
  ctx.fill();
  const cx = W / 2 - 34;
  for (let i = 0; i < THUNDER_CHAIN; i++) {
    const filled = i < state.chain;
    ctx.fillStyle = filled ? "#ffd60a" : "rgba(255,255,255,0.25)";
    ctx.beginPath(); ctx.arc(cx + i * 34, 66, 9, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx + i * 34, 66, 9, 0, 6.283); ctx.stroke();
  }
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.textAlign = "left";
  ctx.fillText("PASS CHAIN", cx + 100, 66);
  if (state.thunderReady) {
    const pulse = 0.6 + 0.4 * Math.sin(state.visualTime * 8);
    ctx.fillStyle = `rgba(255,214,10,${pulse})`;
    ctx.font = "800 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⚡ THUNDER SHOT READY — press SPACE", W / 2, 92);
  }
  // Controls hint, bottom left, on a dark strip so it reads over the crowd.
  ctx.fillStyle = "rgba(13,27,46,0.85)";
  ctx.fillRect(0, H - 24, W, 24);
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,241,222,0.9)";
  ctx.textAlign = "left";
  ctx.fillText("WASD move · SHIFT sprint · X / click pass · SPACE shoot · chain 3 first-time passes for a Thunder Shot", 24, H - 8);
}

function drawBanner(ctx, text, sub) {
  ctx.fillStyle = "rgba(13,27,46,0.72)";
  ctx.fillRect(0, H / 2 - 78, W, 156);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffd60a";
  ctx.font = "900 84px system-ui, sans-serif";
  ctx.fillText(text, W / 2, H / 2 - 18);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText(sub, W / 2, H / 2 + 46);
}

function drawTitle(ctx, state) {
  ctx.fillStyle = "rgba(13,27,46,0.55)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffd60a";
  ctx.font = "900 64px system-ui, sans-serif";
  ctx.fillText("CHAIN REACTION", W / 2, 210);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 64px system-ui, sans-serif";
  ctx.fillText("SOCCER", W / 2, 282);
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillStyle = "#f4f1de";
  ctx.fillText("One-touch passes build your shot. Chain three — and the keeper can't save it.", W / 2, 348);
  ctx.fillText("First to 3, or best after 2:00. Tied? Golden goal decides it.", W / 2, 382);
  const pulse = 0.6 + 0.4 * Math.sin(state.visualTime * 4);
  ctx.fillStyle = `rgba(255,214,10,${pulse})`;
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("Press ENTER or click to kick off", W / 2, 452);
  ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,241,222,0.8)";
  ctx.fillText("WASD move · SHIFT sprint · X / click pass · SPACE shoot", W / 2, 500);
  // Line-up without the controlled-player ring (title screen).
  drawPlayers(ctx, state);
}

function drawEnd(ctx, state) {
  ctx.fillStyle = "rgba(13,27,46,0.66)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const win = state.winner === "crimson";
  ctx.fillStyle = win ? "#ffd60a" : state.winner === "draw" ? "#f4f1de" : "#ff5964";
  ctx.font = "900 58px system-ui, sans-serif";
  ctx.fillText(
    state.winner === "draw" ? "DRAW" : win ? "CRIMSON WIN!" : "NAVY WIN!",
    W / 2, 300,
  );
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 30px system-ui, sans-serif";
  ctx.fillText(`${state.score.crimson} – ${state.score.navy}`, W / 2, 360);
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillStyle = "#f4f1de";
  ctx.fillText(state.endReason, W / 2, 402);
  const pulse = 0.6 + 0.4 * Math.sin(state.visualTime * 4);
  ctx.fillStyle = `rgba(255,214,10,${pulse})`;
  ctx.font = "800 22px system-ui, sans-serif";
  ctx.fillText("Press R or click for a rematch", W / 2, 462);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
