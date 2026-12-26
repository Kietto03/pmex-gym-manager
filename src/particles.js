/* ═══════════════════════════════════════════════════════════════
   The pixel particles around a Gym Leader under the pointer, one for each type, in the manner of the DS games (Black and
   White): the drawn pixels are as fine as the leader's own, light falls from the top left in five tones, the outline takes
   the type's colour and is lighter on the lit side, and eight frames make each one turn, flicker or beat.
   A drawing is a function of (x, y, t): x and y from -1 to 1, t the moment from 0 to 1. It gives how light that pixel is
   (0 to 1), or null outside. How the particles fly is in styles.css, "The particles of each type".
   ═══════════════════════════════════════════════════════════════ */
const { PI, sin, cos, abs, hypot, atan2, max, min, floor } = Math, TAU = PI * 2;
const turn = (x, y, a) => [x * cos(a) + y * sin(a), y * cos(a) - x * sin(a)];
const ball = (x, y, r) => .52 - (x * .5 + y * .62) / r;   // a round body lit from the top left

const flame = (sway, lean) => (x, y, t) => {
  const up = (.86 - y) / 1.72; if (up < 0 || up > 1) return null;   // 0 at the foot, 1 at the tip
  const cx = lean * sin(TAU * t + up * 4) * up, w = .62 * (up < .3 ? .55 + .45 * sin(up / .3 * PI / 2) : ((1 - up) / .7) ** .85) + sway * sin(TAU * t * 2 + up * 11) * up * (1 - up);
  const d = abs(x - cx) / max(w, .01); if (d > 1) return null;
  return 1.12 - d * .62 - abs(up - .26) * 1.05;
};
const stone = (corners, a0) => (x, y, t) => {   // flat faces around a top face
  const a = TAU * t + a0, [u, v] = turn(x, y, a), n = corners.length;
  let th = atan2(v, u); if (th < 0) th += TAU;
  const i = floor(th / TAU * n) % n, p = k => { const q = TAU * (k % n) / n, r = corners[k % n]; return [r * cos(q), r * sin(q)]; }, [ax, ay] = p(i), [bx, by] = p(i + 1);
  const nx = by - ay, ny = ax - bx, l = hypot(nx, ny), d = (u * nx + v * ny) / (ax * nx + ay * ny); if (d > 1) return null;
  if (d < .5) return .68;
  const [wx, wy] = turn(nx / l, ny / l, -a);
  return .42 - (wx * .55 + wy * .7) * .5;
};
const star = (points, inner, size) => (x, y, t) => {
  const r = hypot(x, y), a = atan2(y, x) + PI / 2 + TAU * t / points, k = (a / TAU * points % 1 + 1) % 1, m = abs(k - .5) * 2;   // m: 1 on a point, 0 between two
  const half = PI / points, th = (1 - m) * half, edge = inner * sin(half) / (sin(half - th) * inner + sin(th)) * size(t) || size(t);
  if (r > edge) return null;
  return r < .14 ? .9 : k < .5 ? .36 : .7;
};
const BOLT = [[.3, -.95], [-.55, .1], [-.08, .1], [-.32, .95], [.58, -.18], [.1, -.18], [.62, -.95]];
const inside = (pts, x, y) => pts.reduce((on, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !on : on; }, false);

// tones: outline, outline on the lit side, then the body from dark to light
const DRAWN = {
  Grass: { pal: ['#123f22', '#2c6b2b', '#2b7f38', '#48a83f', '#79cf4c', '#b4ec74', '#effcc0'], draw(x, y, t) {   // Razor Leaf, tumbling
    let [u, v] = turn(x, y, -.75 + sin(TAU * t) * .9); const open = cos(TAU * t), s = (u + .95) / 1.8;
    if (s < 0 || s > 1) return abs(v) < .07 && u > .8 && u < 1.05 ? .3 : null;
    v += .16 * (1 - (2 * s - 1) ** 2) - .08;
    const w = .5 * sin(PI * s ** .8) * (.46 + .54 * abs(open)); if (abs(v) > w) return null;
    if (abs(v) < .065) return .8;
    const vein = (s * 5 + abs(v) * 2.4) % 1 < .24 ? -.17 : 0, lit = v * (open < 0 ? -1 : 1) < 0;
    return (lit ? .56 : .3) + vein + (lit && abs(v) > w * .62 ? .1 : 0);
  } },
  Fire: { pal: ['#a3200f', '#c93416', '#d93a1a', '#f4701f', '#ffac2c', '#ffe15c', '#fffbe2'], draw: flame(.26, .22) },
  Ghost: { pal: ['#2c1b5c', '#4a3190', '#50379c', '#7355c8', '#9c82ea', '#cbbcff', '#ffffff'], draw: flame(.16, .42) },
  Dragon: { pal: ['#1d1a78', '#3431b0', '#3a34c4', '#5b55ec', '#5f9cff', '#8fe6ff', '#f4ffff'], draw: flame(.42, .16) },
  Water: { pal: ['#173a86', '#2f62c4', '#2a62cf', '#3f8bee', '#6fb8fb', '#b2e2ff', '#ffffff'], draw(x, y, t) {   // one drop's whole flight to the right: up, over, down, and it breaks on the ground
    const f = floor(t * 8 + .01);
    if (f === 7) return crown(x * .92, y * 1.15 - .12, .36);
    const [u, v] = turn(x, y, [-1.3, -1.15, -.8, -.1, .6, 1.05, 1.25][f]), tail = [1.3, 1.2, .9, .5, .8, 1.1, 1.3][f], r = f === 3 ? .56 : .46, c = .36;   // the round end goes first
    if (u > c ? hypot(u - c, v) > r : abs(v) > r * max(0, 1 + (u - c) / tail) ** .9) return null;
    const [hx, hy] = turn(c, 0, -[-1.3, -1.15, -.8, -.1, .6, 1.05, 1.25][f]);
    return hypot(x - hx + .16, y - hy + .16) < .17 ? 1 : ball(x - hx, y - hy, .8) - (u < c - .3 ? -.12 : .06);
  } },
  Electric: { pal: ['#9a5c00', '#d18f0c', '#e59a10', '#fbbd22', '#ffdc42', '#fff08c', '#ffffff'], draw(x, y, t) {
    const f = floor(t * 8), m = f % 4 < 2 ? 1 : -1, k = f % 2 ? .86 : 1, u = x * m / k, v = y / k;
    if (!inside(BOLT, u, v)) return null;
    return inside(BOLT, u - .2, v) ? (f % 2 ? .9 : .7) : inside(BOLT, u + .2, v) ? .5 : .25;
  } },
  Ice: { pal: ['#2a6f9e', '#58a9cf', '#4fa3d0', '#7ccbe8', '#aee7f6', '#dcf8fd', '#ffffff'], draw(x, y, t) {   // a cut crystal that turns
    const [u, v] = turn(x, y, .45), w = .46 * min(1, (.95 - abs(v)) / .42); if (abs(u) > w || abs(v) > .95) return null;
    const p = u / .46, e = ((t * 2) % 1) * 2 - 1, tip = v < -.53 ? .12 : v > .53 ? -.14 : 0;   // the edge between two faces moves across
    if (abs(p - e) < .16) return 1;
    return (p < e ? .66 : .3) + tip * 1.4;
  } },
  Normal: { pal: ['#7b6231', '#ab8c4a', '#bf9c52', '#dcbd70', '#f2dc98', '#fdf2c6', '#ffffff'], draw: star(5, .45, () => .95) },
  Steel: { pal: ['#566b86', '#8ea4be', '#8299b5', '#a9bdd3', '#cfdde9', '#edf4f9', '#ffffff'], draw(x, y, t) {   // a glint
    const s = .7 + .3 * sin(TAU * t), d = (abs(x) / s) ** .55 + (abs(y) / s) ** .55; return d > 1 ? null : 1.25 - d * .95;
  } },
  Fighting: { pal: ['#a52a12', '#d5491d', '#df4a20', '#f77a2a', '#ffb23c', '#ffe27a', '#ffffff'], draw(x, y, t) {   // the flash of a hit
    const s = .72 + .26 * sin(TAU * t), a = atan2(y, x) + .2, r = hypot(x, y), edge = s * (.55 + .45 * abs(cos(a * 4)) ** 2.2); return r > edge ? null : 1.18 - r / edge * .95;
  } },
  Poison: { pal: ['#42185f', '#7a3a9e', '#742f9b', '#9a4cc2', '#bf78e0', '#e2b2f5', '#ffffff'], draw(x, y, t) {
    const q = 1 + .09 * sin(TAU * t), u = x * q, v = y / q, r = hypot(u, v); if (r > .84) return null;
    if (hypot(u + .32, v + .36) < .2) return 1;
    return r > .62 && u + v > .55 ? .74 : ball(u, v, 1.6) - .12;
  } },
  Ground: { pal: ['#54331a', '#8a5f34', '#85582d', '#a97840', '#cb9b5b', '#e6c48b', '#fbe9c4'], draw: stone([.8, .62, .84, .7, .86, .66, .78], .4) },
  Rock: { pal: ['#3f3526', '#74664a', '#6c5f45', '#8f8060', '#b3a37e', '#d6c9a4', '#f4ecd2'], draw: stone([.95, .72, .9, .82, .94], 1) },
  Flying: { pal: ['#53699f', '#8fa6d6', '#93abdc', '#b7c9ee', '#d8e3fa', '#f0f5ff', '#ffffff'], draw(x, y, t) {   // a feather
    let [u, v] = turn(x, y, -.8 + sin(TAU * t) * .55); const s = (u + .98) / 1.96; if (s < 0 || s > 1) return null;
    v += .2 * (1 - (2 * s - 1) ** 2) - .1;
    if (s < .2) return abs(v) < .06 ? .3 : null;
    const w = .36 * sin(PI * ((s - .2) / .8) ** .6) * (.45 + .55 * abs(cos(TAU * t))); if (abs(v) > w || (v > w * .45 && abs(s - .55) < .035)) return null;
    return abs(v) < .055 ? .12 : v < 0 ? .92 : (s * 7 + v * 3) % 1 < .3 ? .34 : .6;
  } },
  Psychic: { pal: ['#8d1c58', '#c64283', '#c93a7e', '#ec5b9a', '#ff8dba', '#ffc4dc', '#ffffff'], draw(x, y, t) {   // a ring that tilts
    const [u, v0] = turn(x, y, .5), v = v0 / (.5 + .5 * abs(cos(PI * t))), r = hypot(u, v); if (r > .92 || r < .56) return null;
    const side = -(u * .6 + v * .8) / r; return abs(r - .74) < .09 && side > .55 ? 1 : .5 + side * .34;
  } },
  Bug: { pal: ['#465312', '#7b8f22', '#7d9420', '#a3bd30', '#c8dc54', '#e8f49a', '#ffffff'], draw(x, y, t) {   // a small moth
    if (abs(x) < .09 && abs(y) < .6) return .05;
    const u = abs(x) / (.42 + .58 * abs(cos(TAU * t))), top = hypot((u - .5) / .46, (y + .28 + (u - .5) * .4) / .44), low = hypot((u - .38) / .34, (y - .42) / .36);
    if (min(top, low) > 1) return null;
    return top < .36 ? 1 : top <= 1 ? .86 - top * .34 : .5 - low * .15;
  } },
  Dark: { pal: ['#14101d', '#4b3f66', '#2d2440', '#4a3d66', '#74649a', '#ab9dce', '#f0eaff'], draw(x, y, t) {   // Night Slash
    const [u, v] = turn(x, y, TAU * t), r = hypot(u, v), hole = hypot(u - .4, v + .08); if (r > .9 || hole < .74) return null;
    return hole < .84 ? .98 : hole < .98 ? .66 : .28;
  } },
  Fairy: { pal: ['#9c2a63', '#d65c98', '#d54a8d', '#f071ab', '#ff9ac6', '#ffcbe2', '#ffffff'], draw(x, y, t) {
    const q = .86 + .1 * sin(TAU * t), u = x / q, v = (y + .06) / q, h = (u * 1.18) ** 2 + (v * -1.15 - abs(u) ** .75 * .62 + .02) ** 2; if (h > .82) return null;
    return hypot(u + .4, v + .36) < .17 ? 1 : ball(u, v, 1.5) - .08;
  } },
};
// The crown of water that jumps up at the feet, wider than it is high
const crown = (x, y, t) => {
  const u = x / (.42 + .55 * t); if (abs(u) > 1) return null;
  const foot = .7 + .24 * (1 - u * u) ** .5, up = t < .3 ? .25 + t / .4 : max(0, 1 - (t - .3) / .55), spike = abs(cos(u * 7.2)) ** 2.2;
  const top = foot - .1 - 1.6 * up * (.22 + .78 * abs(u) ** 1.2) * (.3 + .7 * spike);
  if (y > foot || y < top || (up < .2 && abs(u) < .7 - up && t > .5)) return null;
  return y < top + .26 ? .95 : .62 - (y - top) * .22 + (abs(cos(u * 8.5)) > .8 ? .14 : 0);
};
export const PARTICLE_TYPES = Object.keys(DRAWN), FRAMES = 8, LARGE = 13, SMALL = 9, CROWN = { w: 37, h: 19 };

// The frames of a type, `w` pixels wide and `h` high: rows of tones (0 and 1 the outline, 2 to 6 the body), -1 where it is empty
export function frames(type, w, h = w, draw = DRAWN[type].draw) {
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  return Array.from({ length: FRAMES }, (_, f) => {
    const body = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
      const l = x && y && x < w - 1 && y < h - 1 ? draw((x - cx) / (cx - .5), (y - cy) / (cy - .5), f / FRAMES) : null;   // one pixel is left for the outline
      return l == null ? -1 : 2 + min(4, max(0, floor(l * 5)));
    }));
    const on = (x, y) => body[y]?.[x] >= 0;
    return body.map((row, y) => row.map((v, x) => (v >= 0 ? v : on(x - 1, y) || on(x, y - 1) ? 0 : on(x + 1, y) || on(x, y + 1) ? 1 : -1)));
  });
}
export const crownFrames = () => frames('Water', CROWN.w, CROWN.h, crown);

// The frames side by side as one SVG picture, each run of one tone a single line
export function sheet(type, list) {
  const paths = {}, w = list[0][0].length, h = list[0].length;
  list.forEach((rows, f) => rows.forEach((row, y) => { for (let x = 0; x < w;) { let e = x + 1; while (e < w && row[e] === row[x]) e++; if (row[x] >= 0) paths[row[x]] = (paths[row[x]] || '') + `M${f * w + x} ${y}h${e - x}v1h${x - e}z`; x = e; } }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * FRAMES}" height="${h}" shape-rendering="crispEdges">${Object.entries(paths).map(([k, p]) => `<path fill="${DRAWN[type].pal[k]}" d="${p}"/>`).join('')}</svg>`;
}

// A type is drawn the first time one of its leaders is shown
let css; const ready = new Set();
function prepare(type) {
  if (ready.has(type)) return; ready.add(type);
  css ||= document.head.appendChild(document.createElement('style'));
  const url = list => `url("data:image/svg+xml,${encodeURIComponent(sheet(type, list))}")`;
  css.append(`.stand[data-type="${type}"]{--fx:${url(frames(type, LARGE))};--fx-s:${url(frames(type, SMALL))}${type === 'Water' ? `;--fx-c:${url(crownFrames())}` : ''}}\n`);
}

// The particles of one leader. x: how far to the side, in % of the picture (when thrown: where it lands, in pixels);
// y: how high it starts in % (thrown: how high it flies, in pixels); at: how far along its flight; v: its own pace;
// then large or small. The ones that would cross the leader's face fly behind, and some of the others.
const AROUND = [[-12, 4, .32, .9, 1], [-46, 30, .05, 1, 1], [46, 72, .55, 1.1, 1], [24, 46, .8, 1.15, 0], [-48, 74, .7, 1.05, 0], [44, 22, .2, .85, 0]];
const SHOWER = [[-14, 0, .5, .9, 1], [-46, 0, .12, 1, 1], [44, 0, .34, 1.12, 1], [22, 0, .8, .85, 0], [-38, 0, .66, 1.2, 0], [54, 0, .9, .95, 0]];
const THROWN = [[-24, 80, .2, 1, 1], [-48, 60, .1, 1, 1], [46, 66, .6, 1, 1], [22, 86, .66, 1, 0], [56, 40, .14, 1, 0], [-58, 44, .58, 1, 0]];
const DROPS = [...THROWN, [30, 90, .16, 1, 0], [-38, 88, .64, 1, 0], [62, 54, .7, 1, 0]];
const PLACES = { Grass: SHOWER, Flying: SHOWER, Ice: SHOWER, Fire: SHOWER, Dragon: SHOWER, Poison: SHOWER, Fairy: SHOWER, Water: DROPS, Rock: THROWN, Ground: THROWN };
const layer = (list, side, more = '') => `<span class="fx ${side}" aria-hidden="true">${more}${list.map(([x, y, at, v, big]) => `<i ${big ? '' : 'class="s"'} style="--x:${x};--y:${y};--at:${at};--v:${v};--d:${x < 0 ? -1 : 1}"></i>`).join('')}</span>`;
export function particles(type) {
  if (!DRAWN[type]) return { back: '', front: '' };
  prepare(type); const list = PLACES[type] || AROUND, water = type === 'Water' ? '<i class="crown"></i>' : '';
  const front = ([x], i) => Math.abs(x) >= 36 && i % 3 > 0;
  return { back: layer(list.filter((p, i) => !front(p, i)), 'back'), front: layer(list.filter(front), 'front', water) };
}
