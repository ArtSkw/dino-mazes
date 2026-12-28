/**
 * The small creatures of the worlds, drawn by code (no painted art was made
 * for them): warm top-left light, a darker outline and soft shapes, so they
 * sit with the painted pieces at the 20–70 px they are shown at. All face
 * right (+x).
 */
type Pen = CanvasRenderingContext2D;

function sheet(w: number, h: number, draw: (g: Pen) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g);
  return c;
}

const oval = (g: Pen, x: number, y: number, rx: number, ry: number, turn = 0): void => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
};

/** Body only; the wings are their own picture so they can beat. */
function dragonflyBody(): HTMLCanvasElement {
  return sheet(136, 40, (g) => {
    const line = '#14506a';
    g.lineWidth = 3;
    g.strokeStyle = line;
    const tail = g.createLinearGradient(0, 12, 0, 28);
    tail.addColorStop(0, '#7fe3ea');
    tail.addColorStop(1, '#1f8fb4');
    g.fillStyle = tail;
    // The long tail, in segments that taper to its tip.
    g.beginPath();
    g.moveTo(6, 20);
    g.quadraticCurveTo(10, 15, 24, 16.5);
    g.lineTo(80, 14.5);
    g.lineTo(80, 25.5);
    g.lineTo(24, 23.5);
    g.quadraticCurveTo(10, 25, 6, 20);
    g.fill();
    g.stroke();
    g.lineWidth = 2;
    for (const x of [24, 37, 50, 63]) {
      g.beginPath();
      g.moveTo(x, 16);
      g.lineTo(x, 24);
      g.stroke();
    }
    g.lineWidth = 3;
    oval(g, 92, 20, 15, 10.5);
    g.fill();
    g.stroke();
    oval(g, 114, 20, 9, 9);
    g.fill();
    g.stroke();
    for (const y of [12.5, 27.5]) {
      oval(g, 118, y, 6.5, 6);
      g.fillStyle = '#f0913a';
      g.fill();
      g.stroke();
      oval(g, 116.5, y - 2, 2, 1.7);
      g.fillStyle = '#fff3dc';
      g.fill();
    }
    oval(g, 89, 15.5, 7, 2.2, -0.1);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fill();
  });
}

function dragonflyWings(): HTMLCanvasElement {
  return sheet(96, 176, (g) => {
    g.lineWidth = 2.5;
    g.strokeStyle = 'rgba(48, 116, 140, 0.8)';
    for (const [x, y, len, turn] of [
      [52, 80, 74, -1.36],
      [36, 80, 66, -1.86],
      [52, 96, 74, 1.36],
      [36, 96, 66, 1.86],
    ] as const) {
      const cx = x + (Math.cos(turn) * len) / 2;
      const cy = y + (Math.sin(turn) * len) / 2;
      oval(g, cx, cy, len / 2, 10.5, turn);
      g.fillStyle = 'rgba(222, 250, 255, 0.72)';
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(turn) * len * 0.86, y + Math.sin(turn) * len * 0.86);
      g.save();
      g.lineWidth = 1.2;
      g.stroke();
      g.restore();
      oval(g, x + Math.cos(turn) * len * 0.86, y + Math.sin(turn) * len * 0.86, 4.5, 2.6, turn);
      g.fillStyle = 'rgba(38, 96, 124, 0.75)';
      g.fill();
    }
  });
}

/** A fish seen through the water: a soft dark shape, no detail. */
function fishBody(): HTMLCanvasElement {
  return sheet(132, 72, (g) => {
    g.fillStyle = '#04384a';
    g.shadowColor = '#04384a';
    g.shadowBlur = 5;
    g.beginPath();
    g.moveTo(16, 36);
    g.bezierCurveTo(40, 16, 92, 12, 122, 36);
    g.bezierCurveTo(92, 60, 40, 56, 16, 36);
    g.fill();
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(84, 36 + s * 14);
      g.quadraticCurveTo(70, 36 + s * 32, 56, 36 + s * 30);
      g.quadraticCurveTo(62, 36 + s * 20, 64, 36 + s * 14);
      g.fill();
    }
  });
}

function fishTail(): HTMLCanvasElement {
  return sheet(56, 56, (g) => {
    g.fillStyle = '#04384a';
    g.shadowColor = '#04384a';
    g.shadowBlur = 5;
    g.beginPath();
    g.moveTo(50, 28);
    g.quadraticCurveTo(30, 22, 8, 8);
    g.quadraticCurveTo(18, 28, 8, 48);
    g.quadraticCurveTo(30, 34, 50, 28);
    g.fill();
  });
}

/** Reads on the dark grass and on the pale path: a warm body in its own halo, not only added light. */
function firefly(): HTMLCanvasElement {
  return sheet(64, 64, (g) => {
    const halo = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    halo.addColorStop(0, 'rgba(255, 226, 120, 0.9)');
    halo.addColorStop(0.3, 'rgba(255, 206, 84, 0.42)');
    halo.addColorStop(1, 'rgba(255, 196, 70, 0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 64, 64);
    oval(g, 32, 32, 6.5, 6.5);
    g.fillStyle = '#ffc93a';
    g.fill();
    oval(g, 31, 31, 3.6, 3.6);
    g.fillStyle = '#fffbe0';
    g.fill();
  });
}

/** A small turquoise lizard from above, tail on the left. */
function lizard(): HTMLCanvasElement {
  return sheet(260, 112, (g) => {
    const line = '#17594f';
    // Spine from the tail's tip to the snout: x, y, half-width.
    const spine: Array<[number, number, number]> = [
      [10, 74, 2], [36, 84, 4.4], [64, 78, 7.5], [92, 64, 11.5], [118, 57, 18], [146, 55, 22], [172, 56, 19], [190, 57, 14.5], [208, 56, 19], [226, 56, 16.5], [241, 56, 9], [247, 56, 3],
    ];
    const side = (s: number): Array<[number, number]> =>
      spine.map(([x, y, w], i) => {
        const a = spine[Math.max(0, i - 1)]!;
        const b = spine[Math.min(spine.length - 1, i + 1)]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [x - ((b[1] - a[1]) / l) * w * s, y + ((b[0] - a[0]) / l) * w * s];
      });
    const outline = [...side(-1), ...side(1).reverse()];
    const body = (): void => {
      g.beginPath();
      outline.forEach(([x, y], i) => {
        const [nx, ny] = outline[(i + 1) % outline.length]!;
        if (i === 0) g.moveTo((x + nx) / 2, (y + ny) / 2);
        else g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      });
      g.closePath();
    };
    // Legs first: a thick dark stroke under a coloured one.
    const legs: Array<[number, number, number, number, number, number]> = [
      [176, 44, 186, 26, 200, 20], [176, 68, 186, 88, 200, 94], [126, 44, 112, 28, 100, 22], [126, 68, 112, 86, 100, 92],
    ];
    const strokeLegs = (width: number, color: string): void => {
      g.strokeStyle = color;
      for (const [x0, y0, x1, y1, x2, y2] of legs) {
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x1, y1, x2, y2);
        g.stroke();
        g.lineWidth = width * 0.5;
        const a = Math.atan2(y2 - y1, x2 - x1);
        for (const d of [-0.7, 0, 0.7]) {
          g.beginPath();
          g.moveTo(x2, y2);
          g.lineTo(x2 + Math.cos(a + d) * 9, y2 + Math.sin(a + d) * 9);
          g.stroke();
        }
      }
    };
    g.save();
    g.shadowColor = 'rgba(80, 40, 24, 0.5)';
    g.shadowBlur = 7;
    g.shadowOffsetX = 3;
    g.shadowOffsetY = 6;
    strokeLegs(16, line);
    body();
    g.fillStyle = line;
    g.fill();
    g.restore();
    strokeLegs(16, line);
    strokeLegs(9.5, '#41b8a0');
    const skin = g.createLinearGradient(0, 36, 0, 78);
    skin.addColorStop(0, '#7fe0c4');
    skin.addColorStop(0.5, '#43bda5');
    skin.addColorStop(1, '#25897c');
    body();
    g.fillStyle = skin;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = line;
    g.stroke();
    // A row of warm spots down the back.
    for (const [x, y, r] of [[74, 73, 2.6], [96, 62, 3.6], [120, 56, 5], [142, 54, 5.6], [164, 55, 5], [184, 57, 3.4]] as const) {
      oval(g, x, y, r * 1.2, r);
      g.fillStyle = '#ffd98a';
      g.fill();
    }
    oval(g, 146, 43, 24, 3.4, 0.02);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fill();
    for (const y of [41, 71]) {
      oval(g, 219, y, 6.5, 5.5);
      g.fillStyle = '#fff4d6';
      g.fill();
      g.lineWidth = 2.5;
      g.stroke();
      oval(g, 221, y, 3.2, 3.6);
      g.fillStyle = '#2c2420';
      g.fill();
    }
  });
}

/**
 * A lizard's den: a warm hollow with a collar of round stones, open to the
 * right where the lizard goes in. Lit evenly, because it is laid at any angle.
 */
function burrow(): HTMLCanvasElement {
  return sheet(128, 144, (g) => {
    g.save();
    g.shadowColor = 'rgba(70, 22, 10, 0.8)';
    g.shadowBlur = 12;
    g.fillStyle = '#6e3220';
    g.beginPath();
    g.ellipse(66, 72, 40, 44, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const hollow = g.createRadialGradient(58, 72, 6, 66, 72, 46);
    hollow.addColorStop(0, '#43190d');
    hollow.addColorStop(0.6, '#5a2413');
    hollow.addColorStop(1, '#8a4326');
    g.fillStyle = hollow;
    g.beginPath();
    g.ellipse(66, 72, 38, 42, 0, 0, Math.PI * 2);
    g.fill();
    // [angle°, radius of the stone, colour]; the gap around 0° is the way in.
    const stones: ReadonlyArray<readonly [number, number, string]> = [
      [58, 13, '#d98a55'], [92, 16, '#e6a570'], [128, 14, '#cf7b48'], [162, 17, '#e09a63'],
      [200, 14, '#d58450'], [235, 16, '#e6a570'], [270, 14, '#cf7b48'], [303, 13, '#df9760'],
    ];
    for (const [deg, r, color] of stones) {
      const t = (deg * Math.PI) / 180;
      const x = 66 + Math.cos(t) * 43;
      const y = 72 + Math.sin(t) * 48;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.8, t + Math.PI / 2, 0, Math.PI * 2);
      const face = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      face.addColorStop(0, color);
      face.addColorStop(1, '#a9552f');
      g.fillStyle = face;
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = '#6e3220';
      g.stroke();
    }
  });
}

/** A closed bud's width, as a share of its tuft: a good third of the open flower's area. */
export const BUD_SIZE = 0.7;

/** A closed poppy: petals folded to a point in a cup of leaves, lit from the top left, its warm colour kept low until the lantern comes. */
function bud(): HTMLCanvasElement {
  return sheet(96, 112, (g) => {
    const leaf = (angle: number, length: number, color: string): void => {
      g.save();
      g.translate(48, 76);
      g.rotate(angle);
      g.beginPath();
      g.moveTo(-8, 4);
      g.quadraticCurveTo(-15, -length * 0.5, 0, -length);
      g.quadraticCurveTo(15, -length * 0.5, 8, 4);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.lineWidth = 2.2;
      g.strokeStyle = '#28384f';
      g.stroke();
      g.restore();
    };
    leaf(-1.75, 38, '#587a8a');
    leaf(1.75, 38, '#4b6c7e');
    const petals = g.createLinearGradient(24, 24, 72, 84);
    petals.addColorStop(0, '#ffdf9c');
    petals.addColorStop(0.45, '#eeb066');
    petals.addColorStop(1, '#a9605a');
    g.beginPath();
    g.moveTo(50, 8);
    g.bezierCurveTo(76, 30, 80, 62, 66, 78);
    g.bezierCurveTo(58, 88, 38, 88, 30, 78);
    g.bezierCurveTo(16, 62, 22, 30, 50, 8);
    g.closePath();
    g.fillStyle = petals;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#6a3c50';
    g.stroke();
    // The outer petal wraps over the inner one.
    g.lineCap = 'round';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(120, 62, 66, 0.8)';
    g.beginPath();
    g.moveTo(50, 10);
    g.bezierCurveTo(38, 34, 40, 60, 58, 80);
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(120, 62, 66, 0.45)';
    g.beginPath();
    g.moveTo(54, 18);
    g.bezierCurveTo(66, 38, 68, 56, 62, 72);
    g.stroke();
    leaf(-0.95, 36, '#6f94a0');
    leaf(0.95, 36, '#5a7e8e');
    leaf(0, 24, '#658a98');
  });
}

/** One leaf of the hedge, its foot on the left. */
function leaf(): HTMLCanvasElement {
  return sheet(116, 60, (g) => {
    const outline = (): void => {
      g.beginPath();
      g.moveTo(5, 30);
      g.bezierCurveTo(24, 4, 66, -1, 111, 29);
      g.bezierCurveTo(70, 61, 26, 57, 5, 30);
      g.closePath();
    };
    const green = g.createLinearGradient(20, 4, 60, 58);
    green.addColorStop(0, '#a5d438');
    green.addColorStop(0.5, '#6fb52c');
    green.addColorStop(1, '#3a8526');
    g.fillStyle = green;
    outline();
    g.fill();
    g.save();
    outline();
    g.clip();
    // The lower half lies in its own shade.
    g.fillStyle = 'rgba(22, 84, 30, 0.28)';
    g.beginPath();
    g.moveTo(5, 30);
    g.quadraticCurveTo(58, 25, 111, 29);
    g.lineTo(111, 60);
    g.lineTo(5, 60);
    g.fill();
    g.strokeStyle = 'rgba(206, 234, 120, 0.42)';
    g.lineWidth = 2;
    for (const x of [28, 46, 64, 81]) {
      for (const up of [-1, 1]) {
        g.beginPath();
        g.moveTo(x, 28);
        g.quadraticCurveTo(x + 9, 28 + up * 9, x + 15, 28 + up * 19);
        g.stroke();
      }
    }
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(5, 30);
    g.quadraticCurveTo(58, 25, 106, 29);
    g.stroke();
    g.restore();
    // The hedge is painted without outlines: no more than a darker edge.
    g.strokeStyle = 'rgba(38, 98, 32, 0.6)';
    g.lineWidth = 2;
    outline();
    g.stroke();
  });
}

/** Texture keys of the creatures, made once when a world first needs them. */
export const SPRITES = {
  'life-dragonfly': dragonflyBody,
  'life-dragonfly-wings': dragonflyWings,
  'life-fish': fishBody,
  'life-fish-tail': fishTail,
  'life-firefly': firefly,
  'life-lizard': lizard,
  'life-burrow': burrow,
  'life-bud': bud,
  'life-leaf': leaf,
} as const;
export type SpriteKey = keyof typeof SPRITES;
