"use client";

import { POSE_LANDMARK, type PosePoint } from "@masar/domain";

const GHOST_CYCLE_MS = 5000;
const GHOST_DESCENT_MS = 3000;
const GHOST_HOLD_MS = 4000;
const MS_PER_SEC = 1000;
const HALF = 2;
const FULL_CIRCLE = Math.PI * HALF;
const MIN_VIS = 0.5;
const RAIL_X_OFFSET = 28;
const RAIL_TOP_RATIO = 0.14;
const RAIL_BOTTOM_RATIO = 0.86;
const RAIL_WIDTH = 10;
const RAIL_INSET = 1.5;
const RAIL_MIN_FILL = 4;
const PUCK_RADIUS = 11;
const USER_PUCK_RADIUS = 7;
const GLOW_BLUR = 16;
const HOLD_GLOW_MULT = 1.4;
const MATCH_TOLERANCE = 0.14;
const HIP_BASE_Y = 0.42;
const HIP_SPAN_Y = 0.34;
const LASER_MARGIN = 0.22;
const LASER_HIP_DROP = 0.16;
const LASER_STOP_IN = 0.2;
const LASER_STOP_OUT = 0.8;
const LASER_WIDTH = 2.5;
const BADGE_GAP = 10;
const BADGE_PAD_X = 18;
const BADGE_TEXT_PAD = 9;
const BADGE_HALF_H = 13;
const BADGE_H = 26;
const BADGE_STROKE = 1.25;
const PUCK_STROKE = 2;
const HALF_UNIT = 0.5;

function easeInOut(t: number): number {
  return t < HALF_UNIT ? HALF * t * t : 1 - (-HALF * t + HALF) ** HALF / HALF;
}

function computeGhostPhase(timestampMs: number): { depth: number; label: string; isHold: boolean } {
  const pos = timestampMs % GHOST_CYCLE_MS;
  if (pos < GHOST_DESCENT_MS) {
    const sec = Math.ceil((GHOST_DESCENT_MS - pos) / MS_PER_SEC);
    return {
      depth: easeInOut(pos / GHOST_DESCENT_MS),
      label: `نزول ${String(sec)}`,
      isHold: false,
    };
  }
  if (pos < GHOST_HOLD_MS) return { depth: 1, label: "اثبت", isHold: true };
  const t = (pos - GHOST_HOLD_MS) / (GHOST_CYCLE_MS - GHOST_HOLD_MS);
  return { depth: 1 - easeInOut(t), label: "ادفع!", isHold: false };
}

function drawTargetHorizonLaser(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: readonly PosePoint[] | null,
  accentRgb: string,
  depth: number,
) {
  if (!landmarks) return;
  const lHip = landmarks[POSE_LANDMARK.LEFT_HIP];
  const rHip = landmarks[POSE_LANDMARK.RIGHT_HIP];
  if (!lHip || !rHip || (lHip.visibility ?? 0) < MIN_VIS || (rHip.visibility ?? 0) < MIN_VIS)
    return;

  const hipY = ((lHip.y + rHip.y) / HALF) * height;
  const targetY = Math.min(height * RAIL_BOTTOM_RATIO, hipY + depth * height * LASER_HIP_DROP);
  const x1 = width * LASER_MARGIN;
  const x2 = width * (1 - LASER_MARGIN);

  ctx.save();
  const grad = ctx.createLinearGradient(x1, targetY, x2, targetY);
  grad.addColorStop(0, `rgba(${accentRgb}, 0)`);
  grad.addColorStop(LASER_STOP_IN, `rgba(${accentRgb}, 0.72)`);
  grad.addColorStop(LASER_STOP_OUT, `rgba(${accentRgb}, 0.72)`);
  grad.addColorStop(1, `rgba(${accentRgb}, 0)`);
  ctx.strokeStyle = grad;
  ctx.lineWidth = LASER_WIDTH;
  ctx.shadowColor = `rgba(${accentRgb}, 0.85)`;
  ctx.shadowBlur = GLOW_BLUR;
  ctx.beginPath();
  ctx.moveTo(x1, targetY);
  ctx.lineTo(x2, targetY);
  ctx.stroke();
  ctx.restore();
}

function drawPhaseBadge(
  ctx: CanvasRenderingContext2D,
  puckY: number,
  label: string,
  puckColor: string,
  matched: boolean,
) {
  ctx.shadowBlur = 0;
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const badgeX = RAIL_X_OFFSET + PUCK_RADIUS + BADGE_GAP;
  const textW = ctx.measureText(label).width + BADGE_PAD_X;
  ctx.fillStyle = "rgba(9, 10, 14, 0.86)";
  ctx.strokeStyle = `rgba(${puckColor}, 0.65)`;
  ctx.lineWidth = BADGE_STROKE;
  ctx.beginPath();
  ctx.roundRect(badgeX, puckY - BADGE_HALF_H, textW, BADGE_H, BADGE_HALF_H);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = matched ? "#6ee7b7" : "#ffffff";
  ctx.fillText(label, badgeX + BADGE_TEXT_PAD, puckY);
}

function estimateUserDepth(landmarks: readonly PosePoint[] | null): number | null {
  const hip = landmarks?.[POSE_LANDMARK.LEFT_HIP] ?? landmarks?.[POSE_LANDMARK.RIGHT_HIP];
  if (!hip || (hip.visibility ?? 0) < MIN_VIS) return null;
  return Math.max(0, Math.min(1, (hip.y - HIP_BASE_Y) / HIP_SPAN_Y));
}

export function drawKineticGhostHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timestampMs: number,
  accentRgb: string,
  landmarks: readonly PosePoint[] | null,
): void {
  const { depth, label, isHold } = computeGhostPhase(timestampMs);
  const topY = height * RAIL_TOP_RATIO;
  const span = height * (RAIL_BOTTOM_RATIO - RAIL_TOP_RATIO);
  const puckY = topY + depth * span;
  const userDepth = estimateUserDepth(landmarks);
  const matched = userDepth !== null && Math.abs(userDepth - depth) <= MATCH_TOLERANCE;
  const puckColor = matched ? "52, 211, 153" : accentRgb;

  ctx.save();
  ctx.fillStyle = "rgba(9, 10, 14, 0.72)";
  ctx.strokeStyle = `rgba(${accentRgb}, 0.32)`;
  ctx.lineWidth = RAIL_INSET;
  ctx.beginPath();
  ctx.roundRect(RAIL_X_OFFSET - RAIL_WIDTH / HALF, topY, RAIL_WIDTH, span, RAIL_WIDTH);
  ctx.fill();
  ctx.stroke();

  const fillGrad = ctx.createLinearGradient(RAIL_X_OFFSET, topY, RAIL_X_OFFSET, puckY);
  fillGrad.addColorStop(0, `rgba(${puckColor}, 0.12)`);
  fillGrad.addColorStop(1, `rgba(${puckColor}, 0.85)`);
  ctx.fillStyle = fillGrad;
  ctx.beginPath();
  ctx.roundRect(
    RAIL_X_OFFSET - RAIL_WIDTH / HALF + RAIL_INSET,
    topY + RAIL_INSET,
    RAIL_WIDTH - RAIL_INSET * HALF,
    Math.max(RAIL_MIN_FILL, puckY - topY),
    RAIL_WIDTH,
  );
  ctx.fill();

  ctx.shadowColor = `rgba(${puckColor}, 0.9)`;
  ctx.shadowBlur = isHold ? GLOW_BLUR * HOLD_GLOW_MULT : GLOW_BLUR;
  ctx.fillStyle = `rgb(${puckColor})`;
  ctx.beginPath();
  ctx.arc(RAIL_X_OFFSET, puckY, PUCK_RADIUS, 0, FULL_CIRCLE);
  ctx.fill();
  ctx.strokeStyle = "#0b0b0f";
  ctx.lineWidth = PUCK_STROKE;
  ctx.stroke();

  if (userDepth !== null) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(RAIL_X_OFFSET, topY + userDepth * span, USER_PUCK_RADIUS, 0, FULL_CIRCLE);
    ctx.fill();
  }
  drawPhaseBadge(ctx, puckY, label, puckColor, matched);
  ctx.restore();

  drawTargetHorizonLaser(ctx, width, height, landmarks, accentRgb, depth);
}
