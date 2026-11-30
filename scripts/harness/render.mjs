// A harness drawn front and back on the body, for checking by eye
// (scripts/harness/build.mjs --png): the skin's points and the ropes as the
// poser draws them, written as JSON for scripts/harness/render.py.
import { writeFileSync } from "node:fs";
import { ropeRuns, bends } from "../../public/js/pose-cinch.js";
import { figure } from "./lib.mjs";

export function dump(pose, file) {
  const fig = figure(pose);
  const skin = [];
  for (let i = 0; i < fig.skin.length; i += 3) skin.push([+fig.skin[i].toFixed(1), +fig.skin[i + 1].toFixed(1), +fig.skin[i + 2].toFixed(1)]);
  const bent = bends(fig.skeleton, pose);
  const ropes = pose.ropes.map((_, i) => ropeRuns(fig.skeleton, pose, i, bent).map((run) => run.map((p) => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)])));
  writeFileSync(file, JSON.stringify({ skin, ropes, colors: pose.ropes.map((r) => r.c) }));
}
