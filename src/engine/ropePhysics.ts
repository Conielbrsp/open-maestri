import type { NodeFrame, Point } from '../types';

const SEGMENTS = 20;
const VERTEX_COUNT = SEGMENTS + 1;
const GRAVITY = 1600;
const DT = 1 / 60;
const DAMPING = 0.965;
const SLACK = 1.05;
const ITERATIONS = 8;

export class VerletRope {
  points: Point[];
  prev: Point[];
  pinStart: Point;
  pinEnd: Point;
  lastMovement = 1;

  constructor(start: Point, end: Point) {
    this.pinStart = { ...start };
    this.pinEnd = { ...end };
    this.points = interpolateLine(start, end, VERTEX_COUNT);
    this.prev = this.points.map((p) => ({ ...p }));
  }

  updateEndpoints(start: Point, end: Point): void {
    const moved =
      Math.hypot(start.x - this.pinStart.x, start.y - this.pinStart.y) +
      Math.hypot(end.x - this.pinEnd.x, end.y - this.pinEnd.y);
    this.pinStart = { ...start };
    this.pinEnd = { ...end };
    if (moved > 0.5) {
      this.lastMovement = Math.max(this.lastMovement, moved);
    }
  }

  step(obstacles: NodeFrame[] = []): void {
    const pts = this.points;
    const prev = this.prev;
    const n = pts.length;
    const gravStep = GRAVITY * DT * DT;

    for (let i = 1; i < n - 1; i++) {
      const p = pts[i];
      const pr = prev[i];
      const vx = (p.x - pr.x) * DAMPING;
      const vy = (p.y - pr.y) * DAMPING;
      prev[i] = { x: p.x, y: p.y };
      pts[i] = { x: p.x + vx, y: p.y + vy + gravStep };
    }

    pts[0] = { ...this.pinStart };
    prev[0] = { ...this.pinStart };
    pts[n - 1] = { ...this.pinEnd };
    prev[n - 1] = { ...this.pinEnd };

    const dist = Math.hypot(this.pinEnd.x - this.pinStart.x, this.pinEnd.y - this.pinStart.y);
    const segLen = Math.max(dist * SLACK, 40) / SEGMENTS;

    for (let iter = 0; iter < ITERATIONS; iter++) {
      for (let i = 0; i < n - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.001) continue;
        const diff = ((d - segLen) / d) * 0.5;
        const ox = dx * diff;
        const oy = dy * diff;
        if (i !== 0) {
          a.x += ox;
          a.y += oy;
        }
        if (i + 1 !== n - 1) {
          b.x -= ox;
          b.y -= oy;
        }
      }

      if (obstacles.length > 0) {
        for (let i = 1; i < n - 1; i++) {
          pushOutsideRects(pts[i], obstacles);
        }
      }

      pts[0] = { ...this.pinStart };
      pts[n - 1] = { ...this.pinEnd };
    }

    let movement = 0;
    for (let i = 1; i < n - 1; i++) {
      movement += Math.abs(pts[i].x - prev[i].x) + Math.abs(pts[i].y - prev[i].y);
    }
    this.lastMovement = movement;
  }
}

function interpolateLine(a: Point, b: Point, count: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function pushOutsideRects(p: Point, rects: NodeFrame[]): void {
  const pad = 10;
  for (const r of rects) {
    const left = r.x - pad;
    const right = r.x + r.width + pad;
    const top = r.y - pad;
    const bottom = r.y + r.height + pad;
    if (p.x > left && p.x < right && p.y > top && p.y < bottom) {
      const dl = p.x - left;
      const dr = right - p.x;
      const dt = p.y - top;
      const db = bottom - p.y;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) p.x = left;
      else if (m === dr) p.x = right;
      else if (m === dt) p.y = top;
      else p.y = bottom;
    }
  }
}

export function getAnchorPoint(from: NodeFrame, to: NodeFrame): Point {
  const cx1 = from.x + from.width / 2;
  const cy1 = from.y + from.height / 2;
  const cx2 = to.x + to.width / 2;
  const cy2 = to.y + to.height / 2;
  const dx = cx2 - cx1;
  const dy = cy2 - cy1;

  if (Math.abs(dx) > Math.abs(dy)) {
    return { x: dx >= 0 ? from.x + from.width : from.x, y: cy1 };
  }
  return { x: cx1, y: dy >= 0 ? from.y + from.height : from.y };
}

export function pointsToSmoothSvgPath(pts: Point[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function buildCircuitPath(start: Point, end: Point, radius = 14): string {
  const midX = (start.x + end.x) / 2;
  const pts: Point[] = [
    start,
    { x: midX, y: start.y },
    { x: midX, y: end.y },
    end
  ];
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const v1x = p0.x - p1.x;
    const v1y = p0.y - p1.y;
    const v2x = p2.x - p1.x;
    const v2y = p2.y - p1.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    if (r < 1) {
      d += ` L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      continue;
    }
    const aX = p1.x + (v1x / l1) * r;
    const aY = p1.y + (v1y / l1) * r;
    const bX = p1.x + (v2x / l2) * r;
    const bY = p1.y + (v2y / l2) * r;
    d += ` L ${aX.toFixed(1)} ${aY.toFixed(1)} Q ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${bX.toFixed(1)} ${bY.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}
