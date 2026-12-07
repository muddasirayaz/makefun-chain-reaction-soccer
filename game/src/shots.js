// shots.js — deterministic scenes for screenshots (?shot=...).
// Each scene puts a real game state on screen and holds it still; the loop
// keeps rendering it across frames so headless captures composite fully.

import { freshState, PITCH, W, H } from "./world.js";

export function shotScene(name) {
  const state = freshState();
  state.time = 60;
  state.visualTime = 2.4;
  if (name === "kickoff") {
    // Cover scene: title over a spread line-up, scoreboard 0–0, clock 2:00.
    // Players hold the wings so the title text stays clear.
    const p = state.players;
    p[0].x = 130; p[0].y = 360; // crimson keeper
    p[1].x = 330; p[1].y = 210; // crimson mid
    p[2].x = 420; p[2].y = 540; // crimson forward
    p[3].x = 1150; p[3].y = 360; // navy keeper
    p[4].x = 950; p[4].y = 210; // navy mid
    p[5].x = 860; p[5].y = 540; // navy forward
    state.ball.x = 640; state.ball.y = 580;
    return { state, screen: "title" };
  }
  if (name === "chain") {
    // Mid-match: chain at 3, Thunder Shot ready, ball curving at the Navy goal.
    state.screen = "play";
    state.clock = 74;
    state.score = { crimson: 1, navy: 1 };
    state.chain = 3;
    state.thunderReady = true;
    const striker = state.players[2];
    striker.x = 930; striker.y = 330; striker.vx = 120; striker.vy = 40;
    state.controlled = striker;
    const mate = state.players[1];
    mate.x = 760; mate.y = 470;
    const keeper = state.players[3];
    keeper.x = PITCH.x + PITCH.w - 30; keeper.y = 330;
    const presser = state.players[4];
    presser.x = 990; presser.y = 300; presser.vx = -60; presser.vy = 20;
    const marker = state.players[5];
    marker.x = 860; marker.y = 250;
    state.ball.owner = null;
    state.ball.x = 985; state.ball.y = 315;
    state.ball.vx = 620; state.ball.vy = -140; state.ball.spin = 0.9;
    state.ball.trail = [
      { x: 930, y: 330, t: 2.0 }, { x: 948, y: 326, t: 2.1 },
      { x: 966, y: 322, t: 2.2 }, { x: 985, y: 315, t: 2.4 },
    ];
    state.crowdExcite = 0.35;
    return { state, screen: "play" };
  }
  if (name === "goal") {
    // Celebration: GOAL! banner, confetti, crowd up, score 2–1, clock 0:47.
    state.screen = "goal";
    state.clock = 47;
    state.score = { crimson: 2, navy: 1 };
    state.crowdExcite = 1;
    state.banner = { text: "GOAL!", sub: "Crimson 2 – 1 Navy", until: 99 };
    state.ball.x = PITCH.x + PITCH.w - 12; state.ball.y = H / 2 + 10; // in the Navy goal
    state.ball.owner = null;
    const striker = state.players[2];
    striker.x = PITCH.x + PITCH.w - 160; striker.y = H / 2 - 40;
    state.confetti = [];
    for (let i = 0; i < 120; i++) {
      state.confetti.push({
        x: PITCH.x + PITCH.w - 200 + ((i * 37) % 420) - 100,
        y: H / 2 - 160 + ((i * 53) % 300),
        vx: 0, vy: 0,
        c: ["#e63946", "#ffd60a", "#ffffff", "#1d3557", "#2ec4b6"][i % 5],
        s: 6, life: 2,
      });
    }
    return { state, screen: "goal" };
  }
  // Default: title.
  return { state, screen: "title" };
}
