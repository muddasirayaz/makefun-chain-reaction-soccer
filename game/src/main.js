// main.js — Chain Reaction Soccer boot + loop.
// Serves the canvas, steps world/AI/input each frame, renders every frame.
// ?shot=kickoff|chain|goal freezes a deterministic scene for screenshots.

import { W, H, freshState, stepWorld } from "./world.js";
import { updateAI, keeperSave } from "./ai.js";
import { createInput, updatePlayer, titleInput, endFrame } from "./input.js";
import { render } from "./render.js";
import { shotScene } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const input = createInput(canvas);

const params = new URLSearchParams(location.search);
const shotName = params.get("shot");
let state;
let frozen = false;

if (shotName) {
  const scene = shotScene(shotName);
  state = scene.state;
  state.screen = scene.screen;
  frozen = true; // hold the scene still; the loop only re-renders it
} else {
  state = freshState();
}

// Tiny synthesized sounds: whistle + kick thump, no audio files.
let audio = null;
function blip(freq, dur, type = "sine", gain = 0.05) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch { /* sound is garnish; a silent browser still plays */ }
}

let last = performance.now();
let lastScore = { ...state.score };
let lastScreen = state.screen;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) {
    if (state.screen === "title" || state.screen === "end") {
      const r = titleInput(state, input);
      if (r === "restart") state = freshState();
      else if (r === true) blip(880, 0.25, "sine", 0.06);
      state.visualTime += dt;
    } else {
      state.humanActive = false; // fresh each frame; updatePlayer sets it when the human acts
      updatePlayer(state, input, dt);
      updateAI(state, dt);
      stepWorld(state, input, dt);
      // Keepers smother slow balls at their feet.
      for (const p of state.players) {
        if (p.role === "keeper") keeperSave(state, p);
      }
      // Goal whistle + kick thump.
      if (state.screen === "goal" && lastScreen !== "goal") blip(1174, 0.5, "triangle", 0.07);
      if (state.score.crimson !== lastScore.crimson || state.score.navy !== lastScore.navy) {
        lastScore = { ...state.score };
      }
    }
    lastScreen = state.screen;
  }
  render(ctx, state);
  endFrame(input);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
