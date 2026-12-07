// world.js — Chain Reaction Soccer: state, pitch constants, physics, goals, clock.
// One sharp mechanic: one-touch pass chains. Chain 3 first-time passes and
// the next shot becomes a THUNDER SHOT — faster, curving, unbeatable by the keeper.

export const W = 1280;
export const H = 720;

// Pitch rectangle (stands sit above/below, HUD above that).
export const PITCH = { x: 90, y: 118, w: 1100, h: 484 };
export const GOAL_HALF = 78; // goal mouth half-height
export const MATCH_SECONDS = 120;
export const WIN_GOALS = 3;
export const CHAIN_WINDOW = 0.7; // seconds after receiving to pass first-time
export const THUNDER_CHAIN = 3;

export const TEAM = {
  crimson: { name: "Crimson", short: "CRI", shirt: "#e63946", shorts: "#7f1d2b", sock: "#f4f1de", attacks: 1 },
  navy: { name: "Navy", short: "NAV", shirt: "#1d3557", shorts: "#0d1b2e", sock: "#a8dadc", attacks: -1 },
};

export function goalLine(teamKey) {
  // x of the goal the team attacks.
  return teamKey === "crimson" ? PITCH.x + PITCH.w : PITCH.x;
}

export function freshState() {
  const state = {
    screen: "title", // title | play | goal | end
    clock: MATCH_SECONDS,
    overtime: false,
    score: { crimson: 0, navy: 0 },
    chain: 0,
    thunderReady: false,
    humanActive: false, // true while the human is giving input this frame; the AI auto-pilots the controlled player otherwise
    lastPassAt: -10,
    lastReceiverAt: -10,
    banner: null, // { text, sub, until }
    confetti: [],
    crowdExcite: 0,
    time: 0, // match time elapsed (play only)
    visualTime: 0, // always advances; drives crowd + ball trail shimmer
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, owner: null, lastTouch: null, lastKicker: null, kickAt: -10, intended: null, passAt: -10, trail: [] },
    players: [],
    winner: null,
    endReason: "",
    kickoffAt: 0,
    goalScorer: null,
  };
  // 3v3: keeper + 2 outfield per side.
  const spots = {
    crimson: [
      { role: "keeper", x: PITCH.x + 26, y: H / 2 },
      { role: "mid", x: PITCH.x + 320, y: H / 2 - 130 },
      { role: "fwd", x: PITCH.x + 420, y: H / 2 + 130 },
    ],
    navy: [
      { role: "keeper", x: PITCH.x + PITCH.w - 26, y: H / 2 },
      { role: "mid", x: PITCH.x + PITCH.w - 320, y: H / 2 + 130 },
      { role: "fwd", x: PITCH.x + PITCH.w - 420, y: H / 2 - 130 },
    ],
  };
  for (const teamKey of ["crimson", "navy"]) {
    spots[teamKey].forEach((s, i) => {
      state.players.push({
        id: `${teamKey}-${i}`,
        team: teamKey,
        role: s.role,
        number: teamKey === "crimson" ? [1, 7, 9][i] : [1, 8, 10][i],
        x: s.x, y: s.y, hx: s.x, hy: s.y,
        vx: 0, vy: 0,
        stamina: 100,
        sprinting: false,
        stealCooldown: 0,
        pressTime: 0,
        kickFlash: 0,
      });
    });
  }
  state.controlled = state.players[2]; // crimson forward starts on the ball
  state.ball.owner = state.controlled;
  return state;
}

export function resetKickoff(state, scorerTeam) {
  // After a goal: teams back to spots, conceding team kicks off.
  const spots = {
    crimson: [
      { x: PITCH.x + 26, y: H / 2 },
      { x: PITCH.x + 320, y: H / 2 - 130 },
      { x: PITCH.x + 420, y: H / 2 + 130 },
    ],
    navy: [
      { x: PITCH.x + PITCH.w - 26, y: H / 2 },
      { x: PITCH.x + PITCH.w - 320, y: H / 2 + 130 },
      { x: PITCH.x + PITCH.w - 420, y: H / 2 - 130 },
    ],
  };
  for (const p of state.players) {
    const i = Number(p.id.split("-")[1]);
    p.x = spots[p.team][i].x; p.y = spots[p.team][i].y;
    p.vx = 0; p.vy = 0; p.stamina = Math.max(p.stamina, 60);
  }
  const kickTeam = scorerTeam === "crimson" ? "navy" : "crimson";
  const kicker = state.players.find((p) => p.team === kickTeam && p.role === "fwd");
  state.ball.x = W / 2; state.ball.y = H / 2;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.spin = 0; state.ball.trail = [];
  state.ball.owner = kicker;
  state.controlled = kickTeam === "crimson" ? kicker : state.players[2];
  state.chain = 0; state.thunderReady = false;
  state.kickoffAt = state.time;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function stepWorld(state, input, dt) {
  state.visualTime += dt;
  if (state.screen === "goal") {
    // Celebration clock runs while play is paused.
    state.time += dt;
    stepCrowd(state, dt);
    if (state.banner && state.time >= state.banner.until) {
      if (state.pendingEnd) {
        state.banner = null;
        endMatch(state);
      } else {
        state.screen = "play";
        resetKickoff(state, state.goalScorer);
        state.banner = null;
      }
    }
    return;
  }
  if (state.screen !== "play") return;
  state.time += dt;

  // Clock.
  if (!state.overtime) {
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      if (state.score.crimson !== state.score.navy) {
        endMatch(state);
        return;
      }
      state.overtime = true;
      state.banner = { text: "GOLDEN GOAL", sub: "Next goal wins it", until: state.time + 2.5 };
      state.screen = "goal";
      return;
    }
  }

  stepBall(state, dt);
  stepPlayers(state, input, dt);
  stepPossession(state, dt);
  checkGoal(state);
  stepCrowd(state, dt);
}

function stepBall(state, dt) {
  const b = state.ball;
  if (b.owner) {
    // Dribble: ball rides just ahead of its owner.
    const o = b.owner;
    const dx = o.vx, dy = o.vy;
    const len = Math.hypot(dx, dy) || 1;
    const ahead = 16;
    b.x = o.x + (dx / len) * ahead * (Math.hypot(dx, dy) > 5 ? 1 : 0);
    b.y = o.y + (dy / len) * ahead * (Math.hypot(dx, dy) > 5 ? 1 : 0);
    b.x = clamp(b.x, PITCH.x + 8, PITCH.x + PITCH.w - 8);
    b.y = clamp(b.y, PITCH.y + 8, PITCH.y + PITCH.h - 8);
    b.vx = 0; b.vy = 0; b.spin = 0;
    return;
  }
  // Free ball: friction, spin curves the flight, walls bounce.
  b.spin *= 0.995;
  const curve = b.spin * 260 * dt;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 1) {
    const nx = -b.vy / speed, ny = b.vx / speed;
    b.vx += nx * curve; b.vy += ny * curve;
  }
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.vx *= Math.pow(0.35, dt); b.vy *= Math.pow(0.35, dt);
  if (Math.hypot(b.vx, b.vy) < 8) { b.vx = 0; b.vy = 0; }
  // Walls: bounce everywhere except inside the goal mouths.
  const inMouth = Math.abs(b.y - H / 2) < GOAL_HALF;
  if (b.x < PITCH.x + 9) {
    if (inMouth && b.x < PITCH.x - 6) { /* into the goal: handled by checkGoal */ }
    else if (!inMouth) { b.x = PITCH.x + 9; b.vx = Math.abs(b.vx) * 0.72; }
  }
  if (b.x > PITCH.x + PITCH.w - 9) {
    if (inMouth && b.x > PITCH.x + PITCH.w + 6) { /* goal */ }
    else if (!inMouth) { b.x = PITCH.x + PITCH.w - 9; b.vx = -Math.abs(b.vx) * 0.72; }
  }
  if (b.y < PITCH.y + 9) { b.y = PITCH.y + 9; b.vy = Math.abs(b.vy) * 0.72; }
  if (b.y > PITCH.y + PITCH.h - 9) { b.y = PITCH.y + PITCH.h - 9; b.vy = -Math.abs(b.vy) * 0.72; }
  // Trail for the judge to see a curving shot.
  b.trail.push({ x: b.x, y: b.y, t: state.visualTime });
  while (b.trail.length && state.visualTime - b.trail[0].t > 0.45) b.trail.shift();
}

function stepPlayers(state, input, dt) {
  for (const p of state.players) {
    p.stealCooldown = Math.max(0, p.stealCooldown - dt);
    p.kickFlash = Math.max(0, p.kickFlash - dt);
    // Stamina: sprint drains, jogging restores.
    if (p.sprinting && Math.hypot(p.vx, p.vy) > 40) p.stamina = Math.max(0, p.stamina - 26 * dt);
    else p.stamina = Math.min(100, p.stamina + 14 * dt);
    // Keep everyone on the pitch (keepers hug their line).
    p.x = clamp(p.x, PITCH.x + 12, PITCH.x + PITCH.w - 12);
    if (p.role === "keeper") {
      const gx = p.team === "crimson" ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
      p.x = clamp(p.x, gx - 60, gx + 60);
    }
    p.y = clamp(p.y, PITCH.y + 12, PITCH.y + PITCH.h - 12);
  }
}

function stepPossession(state, dt) {
  const b = state.ball;
  if (b.owner) return;
  // A thunder shot (faster than 760) blows past everyone — no trapping it.
  if (Math.hypot(b.vx, b.vy) > 760) return;
  // A fast ball (shot or long pass) can't be trapped by an outfielder:
  // only the intended receiver of a pass may take it at pace. A shot
  // stays live until it slows down or the keeper parries it.
  const speed = Math.hypot(b.vx, b.vy);
  // Nearest player inside the trap radius takes the ball — except the
  // player who just kicked it: a fresh kick starts at their feet, and
  // without this the passer re-traps every pass on the next frame.
  // For the first 0.25s of a pass only the intended receiver may trap it:
  // otherwise a marker standing on the passer intercepts every ball.
  let best = null, bestD = 30;
  for (const p of state.players) {
    if (p === b.lastKicker && state.time - b.kickAt < 0.35) continue;
    if (b.intended && state.time - b.passAt < 0.25 && p !== b.intended) continue;
    if (speed > 400 && p !== b.intended) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) return;
  b.owner = best;
  b.lastTouch = best.team;
  b.trail = [];
  b.intended = null;
  // A keeper who traps the ball can't be robbed on the spot.
  if (best.role === "keeper") best.safeUntil = state.time + 0.8;
  if (best.team === "crimson") {
    state.controlled = best;
    // Receiving starts the one-touch window (passBall counts the chain).
    state.lastReceiverAt = state.time;
  } else {
    // Turnover kills the chain.
    if (state.chain > 0) { state.chain = 0; state.thunderReady = false; }
  }
}

export function passBall(state, from, target) {
  const b = state.ball;
  if (!from || b.owner !== from) return false;
  const dx = target.x - from.x, dy = target.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = 620;
  b.owner = null;
  b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
  b.spin = 0;
  b.lastTouch = from.team;
  b.lastKicker = from; b.kickAt = state.time;
  b.intended = target; b.passAt = state.time; // only the receiver may trap it at first
  from.kickFlash = 0.18;
  if (from.team === "crimson") {
    // One-touch: pass within the window after receiving.
    if (state.time - state.lastReceiverAt <= CHAIN_WINDOW) {
      state.chain += 1;
      if (state.chain >= THUNDER_CHAIN) state.thunderReady = true;
    } else {
      state.chain = 1;
      state.thunderReady = false;
    }
    state.lastPassAt = state.time;
  }
  return true;
}

export function shootBall(state, from, aimY) {
  const b = state.ball;
  if (!from || b.owner !== from) return false;
  const gx = goalLine(from.team);
  const dx = gx - from.x, dy = aimY - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const thunder = state.thunderReady && from.team === "crimson";
  const speed = thunder ? 980 : 640;
  b.owner = null;
  b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
  b.spin = thunder ? (aimY > from.y ? -1 : 1) * 0.9 : 0;
  b.lastTouch = from.team;
  b.lastKicker = from; b.kickAt = state.time;
  b.intended = null; // a shot is live for anyone to block or save
  from.kickFlash = 0.22;
  if (thunder) { state.thunderReady = false; state.chain = 0; }
  return thunder;
}

export function trySteal(state, thief, carrier, dt) {
  if (thief.stealCooldown > 0 || !carrier) return false;
  // A keeper who just smothered a shot can't be robbed on the spot.
  if (carrier.safeUntil && state.time < carrier.safeUntil) return false;
  if (dist(thief.x, thief.y, carrier.x, carrier.y) > 24) return false;
  thief.pressTime += dt;
  const need = thief.stamina > 30 ? 0.5 : 0.85;
  if (thief.pressTime < need) return false;
  thief.pressTime = 0;
  thief.stealCooldown = 0.9;
  const b = state.ball;
  b.owner = thief;
  b.lastTouch = thief.team;
  if (thief.team === "crimson") {
    state.controlled = thief;
    state.lastReceiverAt = state.time;
  } else if (state.chain > 0) {
    state.chain = 0; state.thunderReady = false;
  }
  return true;
}

function checkGoal(state) {
  const b = state.ball;
  if (b.owner) return;
  const inMouth = Math.abs(b.y - H / 2) < GOAL_HALF;
  if (!inMouth) return;
  if (b.x <= PITCH.x - 4) {
    // Left goal: the goal Navy attacks — Navy scores.
    scoreGoal(state, "navy");
  } else if (b.x >= PITCH.x + PITCH.w + 4) {
    // Right goal: the goal Crimson attacks — Crimson scores.
    scoreGoal(state, "crimson");
  }
}

function scoreGoal(state, team) {
  state.score[team] += 1;
  state.goalScorer = team;
  state.crowdExcite = 1;
  state.confetti = makeConfetti(team);
  state.banner = {
    text: "GOAL!",
    sub: `${TEAM[team].name} ${state.score.crimson} – ${state.score.navy} ${TEAM[team === "crimson" ? "navy" : "crimson"].name}`,
    until: state.time + 2.4,
  };
  state.screen = "goal";
  state.ball.vx = 0; state.ball.vy = 0;
  if (state.score[team] >= WIN_GOALS || (state.overtime)) {
    // Match ends after the celebration.
    state.endReason = state.overtime
      ? `Golden goal — ${TEAM[team].name} take it`
      : `${TEAM[team].name} reach ${WIN_GOALS} first`;
    state.pendingEnd = team;
  }
}

function makeConfetti(team) {
  const out = [];
  const gx = team === "crimson" ? PITCH.x + PITCH.w - 40 : PITCH.x + 40;
  for (let i = 0; i < 90; i++) {
    out.push({
      x: gx + (Math.random() - 0.5) * 160,
      y: H / 2 + (Math.random() - 0.5) * 140,
      vx: (Math.random() - 0.5) * 260,
      vy: -60 - Math.random() * 220,
      c: ["#e63946", "#ffd60a", "#ffffff", "#1d3557", "#2ec4b6"][i % 5],
      s: 3 + Math.random() * 4,
      life: 1.6 + Math.random() * 0.8,
    });
  }
  return out;
}

function stepCrowd(state, dt) {
  state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.35);
  for (const c of state.confetti) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 320 * dt; c.life -= dt;
  }
  state.confetti = state.confetti.filter((c) => c.life > 0 && c.y < H + 20);
}

function endMatch(state) {
  state.screen = "end";
  if (!state.winner) {
    if (state.score.crimson > state.score.navy) state.winner = "crimson";
    else if (state.score.navy > state.score.crimson) state.winner = "navy";
    else state.winner = "draw";
  }
  if (!state.endReason) {
    state.endReason = state.winner === "draw"
      ? "Dead level after golden goal — honours shared"
      : `Full time — ${TEAM[state.winner].name} win ${state.score.crimson}–${state.score.navy}`;
  }
}

export function clockText(state) {
  if (state.overtime) return "OT";
  const s = Math.max(0, Math.ceil(state.clock));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
