import type { PosePoint } from "./form-scan-specs";

const TEN = 10;
const FULL_STRAIGHT_DEG = 180;
const RAD_TO_DEG = FULL_STRAIGHT_DEG / Math.PI;
const EPSILON = 1e-5;
const SMALL_DX = 1e-4;

function round1(value: number): number {
  return Math.round(value * TEN) / TEN;
}

export function jointAngleDeg(a: PosePoint, b: PosePoint, c: PosePoint): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const baz = (a.z ?? 0) - (b.z ?? 0);
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const bcz = (c.z ?? 0) - (b.z ?? 0);
  const magA = Math.hypot(bax, bay, baz);
  const magC = Math.hypot(bcx, bcy, bcz);
  if (magA < EPSILON || magC < EPSILON) return FULL_STRAIGHT_DEG;
  const dot = bax * bcx + bay * bcy + baz * bcz;
  const cos = Math.max(-1, Math.min(1, dot / (magA * magC)));
  return round1(Math.acos(cos) * RAD_TO_DEG);
}

export function verticalTiltDeg(top: PosePoint, bottom: PosePoint): number {
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(bottom.y - top.y);
  if (dx < EPSILON && dy < EPSILON) return 0;
  return round1(Math.atan2(dx, Math.max(dy, EPSILON)) * RAD_TO_DEG);
}

export function horizontalTiltDeg(left: PosePoint, right: PosePoint): number {
  const dx = Math.abs(right.x - left.x);
  const dy = Math.abs(right.y - left.y);
  if (dx < SMALL_DX) return 0;
  return round1(Math.atan2(dy, dx) * RAD_TO_DEG);
}
