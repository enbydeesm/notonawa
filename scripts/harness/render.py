# Draws scripts/harness's JSON (render.mjs) front and back as one PNG.
import json, sys
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
d = json.load(open(sys.argv[1])); out = sys.argv[2]
skin = np.array(d["skin"])
fig, axes = plt.subplots(1, 3, figsize=(15, 8))
views = [("Front", 1, 0), ("Back", -1, 0), ("Left side", 1, 2)]
for ax, (name, sign, hz) in zip(axes, views):
    if hz == 0:
        X, Z = sign * skin[:, 0], sign * skin[:, 2]
    else:
        X, Z = -skin[:, 2], skin[:, 0]
    Y = skin[:, 1]
    # depth buffer on a 0.5 cm grid: the skin nearest the viewer
    gx = np.round(X / 0.6).astype(int); gy = np.round(Y / 0.6).astype(int)
    depth = {}
    for a, b, z in zip(gx, gy, Z):
        k = (a, b)
        if k not in depth or z > depth[k]: depth[k] = z
    xs = [k[0] for k in depth]; ys = [k[1] for k in depth]
    x0, y0 = min(xs), min(ys)
    img = np.full((max(ys) - y0 + 1, max(xs) - x0 + 1), np.nan)
    for (a, b), z in depth.items(): img[b - y0, a - x0] = z
    ax.imshow(img, origin="lower", cmap="Greys_r", extent=((x0 - .5) * .6, (max(xs) + .5) * .6, (y0 - .5) * .6, (max(ys) + .5) * .6),
              vmin=np.nanmin(img) - 25, vmax=np.nanmax(img) + 5, interpolation="nearest")
    for runs, col in zip(d["ropes"], d["colors"]):
        c = {"jute": "#b8925a", "red": "#d63031", "black": "#222", "blue": "#2f6bd6", "green": "#2e9145"}.get(col, "#b8925a")
        for run in runs:
            r = np.array(run)
            if hz == 0: rx, rz = sign * r[:, 0], sign * r[:, 2]
            else: rx, rz = -r[:, 2], r[:, 0]
            ry = r[:, 1]
            vis = []
            for a, b, z in zip(rx, ry, rz):
                best = -1e9
                for da in (-1, 0, 1):
                    for db in (-1, 0, 1):
                        best = max(best, depth.get((int(round(a / 0.6)) + da, int(round(b / 0.6)) + db), -1e9))
                vis.append(z >= best - 0.6)
            vis = np.array(vis)
            for i in range(len(rx) - 1):
                if vis[i] and vis[i + 1]:
                    ax.plot(rx[i:i + 2], ry[i:i + 2], color=c, lw=2.2, solid_capstyle="round")
    ax.set_title(name); ax.set_aspect("equal"); ax.set_xlim(-40, 40); ax.set_ylim(95, 185); ax.axis("off")
plt.tight_layout(); plt.savefig(out, dpi=70)
