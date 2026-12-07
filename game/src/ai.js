// ai.js — team brains: crimson teammates make runs, navy presses, keepers guard.
// The player controls one crimson outfielder; the rest of both teams is AI.

import { PITCH, W, H, GOAL_HALF, dist, trySteal, goalLine, shootBall, passBall } from "./world.js";

const OUT_SPEED = 250;
const KEEPER_SPEED = 250;

function moveToward(p, tx, ty, speed, dt, sprint) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; p.sprinting = false; return; }
  const sp = speed * (sprint ? 1.45 : 1) * (p.stamina < 20 ? 0.75 : 1);
  p.vx = (dx / d) * sp; p.vy = (dy / d) * sp;
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.sprinting = sprint;
}

function nearestTeammate(state, p, exclude) {
  let best = null, bestD = 1e9;
  for (const q of state.players) {
    if (q.team !== p.team || q === p || q === exclude) continue;
    const d = dist(p.x, p.y, q.x, q.y);
    if (d < bestD) { bestD = d; best = q; }
  }
  return best;
}

function ballThreat(state) {
  // Where the ball will be in half a second — keepers and pressers chase this.
  const b = state.ball;
  return { x: b.x + (b.vx || 0) * 0.5, y: b.y + (b.vy || 0) * 0.5 };
}

export function updateAI(state, dt) {
  if (state.screen !== "play") return;
  const b = state.ball;
  const crimson = state.players.filter((p) => p.team === "crimson");
  const navy = state.players.filter((p) => p.team === "navy");
  const threat = ballThreat(state);

  // --- Crimson teammates (not player-controlled) ---
  for (const p of crimson) {
    // The keeper always runs guardGoal — even when human-controlled, so a
    // keeper holding the ball auto-clears instead of freezing the game
    // (the human gets a longer window to act first).
    if (p.role === "keeper") { guardGoal(state, p, dt, p === state.controlled); continue; }
    // The human drives the controlled player only while giving input; an
    // idle human's player is auto-piloted so the match never soft-locks.
    if (p === state.controlled && state.humanActive) continue;
    if (b.owner === p) {
      carrierAct(state, p, dt, 340);
      continue;
    }
    if (b.owner && b.owner.team === "crimson") {
      // Make a run: spread wide and push up the pitch.
      const lane = p.role === "mid" ? -1 : 1;
      const tx = Math.min(PITCH.x + PITCH.w - 140, Math.max(p.hx, b.x + 160));
      const ty = H / 2 + lane * 150;
      moveToward(p, tx, ty, OUT_SPEED, dt, false);
    } else if (b.owner && b.owner.team === "navy") {
      // Defend: drop between the ball and our goal.
      moveToward(p, b.x - 130, b.y + (p.role === "mid" ? -90 : 90), OUT_SPEED, dt, false);
    } else {
      // Loose ball: nearest crimson outfielder chases it.
      const chaser = nearestOutfielder(state, "crimson", threat);
      if (chaser === p) moveToward(p, threat.x, threat.y, OUT_SPEED, dt, true);
      else moveToward(p, p.hx, p.hy, OUT_SPEED * 0.8, dt, false);
    }
  }

  // --- Navy (all AI) ---
  for (const p of navy) {
    if (p.role === "keeper") { guardGoal(state, p, dt, false); continue; }
    if (b.owner === p) {
      carrierAct(state, p, dt, 340);
      continue;
    }
    if (b.owner && b.owner.team === "crimson") {
      // Press: nearest navy outfielder hunts the carrier; the other marks.
      const presser = nearestOutfielder(state, "navy", { x: b.owner.x, y: b.owner.y });
      if (presser === p) {
        // Press at a jog up close — a sprinting presser glued to the carrier
        // could never be beaten. Sprint only to close a gap.
        const d = dist(p.x, p.y, b.owner.x, b.owner.y);
        moveToward(p, b.owner.x, b.owner.y, OUT_SPEED * (d > 100 ? 1.0 : 0.85), dt, d > 100);
        trySteal(state, p, b.owner, dt);
      } else {
        const mate = nearestTeammate(state, b.owner);
        const tx = mate ? mate.x - 60 : b.x - 200;
        const ty = mate ? mate.y : b.y;
        moveToward(p, tx, ty, OUT_SPEED, dt, false);
      }
    } else if (!b.owner) {
      const chaser = nearestOutfielder(state, "navy", threat);
      if (chaser === p) moveToward(p, threat.x, threat.y, OUT_SPEED, dt, true);
      else moveToward(p, p.hx, p.hy, OUT_SPEED * 0.8, dt, false);
    } else {
      // Navy has it elsewhere: support the carrier.
      moveToward(p, b.x - 170, H / 2 + (p.role === "mid" ? 120 : -120), OUT_SPEED, dt, false);
    }
  }
}

function carrierAct(state, p, dt, shootRange) {
  // The ball-carrier's brain, shared by both teams.
  const gx = goalLine(p.team);
  const dGoal = Math.hypot(gx - p.x, H / 2 - p.y);
  // Pressed hard outside the final third? Pass — but only to a teammate
  // clearly further upfield, and only when the tackle is truly on.
  // Inside the final third the carrier drives and shoots: no safe pass out.
  const presser = nearestOpponent(state, p, 35);
  if (presser && dGoal > 420) {
    const mate = bestPassTarget(state, p);
    const forward = mate ? (p.team === "crimson" ? mate.x - p.x : p.x - mate.x) : -1e9;
    if (mate && forward > 40) { passBall(state, p, mate); return; }
  }
  if (dGoal < shootRange) {
    // Shoot at the far post.
    const aimY = H / 2 + (p.y > H / 2 ? -52 : 52);
    shootBall(state, p, aimY);
    return;
  }
  // Dribble at the goal, veering away from the nearest presser.
  let ty = H / 2 + (p.y > H / 2 ? 60 : -60);
  if (presser) ty = p.y + (p.y > presser.y ? 90 : -90);
  const tx = p.team === "crimson" ? gx - 60 : gx + 60;
  moveToward(p, tx, ty, OUT_SPEED * (p.team === "navy" ? 0.92 : 1), dt, !!presser);
}

function nearestOutfielder(state, team, point) {
  let best = null, bestD = 1e9;
  for (const p of state.players) {
    if (p.team !== team || p.role === "keeper") continue;
    const d = dist(p.x, p.y, point.x, point.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function nearestOpponent(state, p, within) {
  let best = null, bestD = within;
  for (const q of state.players) {
    if (q.team === p.team) continue;
    const d = dist(p.x, p.y, q.x, q.y);
    if (d < bestD) { bestD = d; best = q; }
  }
  return best;
}

function bestPassTarget(state, p) {
  // The teammate furthest upfield with the most space around them.
  let best = null, bestScore = -1e9;
  const gx = goalLine(p.team);
  for (const q of state.players) {
    if (q.team !== p.team || q === p || q.role === "keeper") continue;
    const forward = p.team === "crimson" ? q.x - p.x : p.x - q.x;
    let nearestFoe = 1e9;
    for (const foe of state.players) {
      if (foe.team === p.team) continue;
      nearestFoe = Math.min(nearestFoe, dist(q.x, q.y, foe.x, foe.y));
    }
    const score = forward * 1.2 + Math.min(nearestFoe, 220);
    if (score > bestScore) { bestScore = score; best = q; }
  }
  return best;
}

function guardGoal(state, keeper, dt, isControlled = false) {
  const b = state.ball;
  const gx = keeper.team === "crimson" ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
  // A keeper who smothers the ball clears it upfield — holding it invites a robbery.
  // A human-controlled keeper gets a longer window to act before the auto-clear.
  if (b.owner === keeper) {
    keeper.holdT = (keeper.holdT || 0) + dt;
    if (keeper.holdT > (isControlled ? 1.2 : 0.45)) {
      keeper.holdT = 0;
      const up = bestPassTarget(state, keeper) || nearestTeammate(state, keeper);
      if (up) passBall(state, keeper, up);
    }
    return;
  }
  keeper.holdT = 0;
  // Stand on the line between the ball and the centre of our goal.
  const goalX = keeper.team === "crimson" ? PITCH.x : PITCH.x + PITCH.w;
  const t = 0.22;
  const tx = gx;
  const ty = H / 2 + (b.y - H / 2) * t;
  // Dive at a fast incoming shot — at the point where it crosses our line,
  // not where the ball is now (chasing the ball's current spot always lags).
  // A keeper needs a beat to react: well-placed close shots beat him.
  const ballSpeed = Math.hypot(b.vx || 0, b.vy || 0);
  const comingAtUs = keeper.team === "crimson" ? (b.vx || 0) < -300 : (b.vx || 0) > 300;
  if (!b.owner && ballSpeed > 420 && comingAtUs && Math.abs(b.x - goalX) < 420) {
    if (!keeper.reactT) keeper.reactT = 0.22; // first sight of the shot
    keeper.reactT -= dt;
    if (keeper.reactT > 0) {
      moveToward(keeper, tx, ty, KEEPER_SPEED, dt, false);
      return;
    }
    const t = (goalX - b.x) / (b.vx || 1);
    const yAtLine = b.y + (b.vy || 0) * Math.max(0, t);
    const diveY = Math.max(H / 2 - GOAL_HALF, Math.min(H / 2 + GOAL_HALF, yAtLine));
    moveToward(keeper, gx, diveY, KEEPER_SPEED * 1.28, dt, true);
    return;
  }
  keeper.reactT = 0;
  moveToward(keeper, tx, ty, KEEPER_SPEED, dt, false);
}

// The keeper can smother a slow ball at his feet; a fast shot is parried,
// not caught — the dive earns the block, the smother is for loose balls.
export function keeperSave(state, keeper) {
  const b = state.ball;
  if (b.owner) return false;
  // A keeper can't smother his own just-cleared ball: it starts at his
  // feet, and without this the clearance is caught again on the next frame.
  if (keeper === b.lastKicker && state.time - b.kickAt < 0.35) return false;
  // No instant reaction to a fresh kick: a point-blank shot arrives in
  // ~0.04s, faster than any keeper can react.
  if (state.time - b.kickAt < 0.15) return false;
  if (dist(keeper.x, keeper.y, b.x, b.y) > 30) return false;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 760) return false; // thunder shot: unsaveable
  if (speed > 400) {
    // Parry: deflect the shot back upfield and kill its pace so it
    // becomes a loose ball. The keeper does not own it.
    const dir = keeper.team === "crimson" ? 1 : -1; // away from our goal
    b.vx = dir * Math.max(180, speed * 0.35);
    b.vy = (b.vy || 0) * 0.3 + (b.y > keeper.y ? 60 : -60);
    b.trail = [];
    keeper.kickFlash = 0.2;
    return true;
  }
  b.owner = keeper;
  b.lastTouch = keeper.team;
  keeper.kickFlash = 0.2;
  keeper.holdStart = state.time; // the clear clock starts on the catch
  keeper.safeUntil = state.time + 0.8; // a smothered ball can't be robbed
  return true;
}
