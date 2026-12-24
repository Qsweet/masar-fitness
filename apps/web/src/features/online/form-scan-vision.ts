"use client";

import { POSE_LANDMARK, POSE_SKELETON_CONNECTIONS, type PosePoint } from "@masar/domain";
import type * as MediaPipeVision from "@mediapipe/tasks-vision";
import { drawKineticGhostHud } from "./form-scan-ghost";

const MEDIAPIPE_WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const POSE_MODEL_FULL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
const POSE_MODEL_LITE_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

const MIN_CONFIDENCE = 0.62;
const MIN_DRAW_VISIBILITY = 0.5;
const IDEAL_WIDTH = 1280;
const IDEAL_HEIGHT = 720;
const FALLBACK_WIDTH = 640;
const FALLBACK_HEIGHT = 480;
const DASH_LEN = 6;
const LINE_PAD = 16;
const HALF = 2;
const FULL_CIRCLE = Math.PI * HALF;
const MIN_BONE_WIDTH = 2.5;
const BONE_WIDTH_RATIO = 0.0045;
const MIN_JOINT_RADIUS = 4;
const JOINT_RADIUS_RATIO = 0.007;
const JOINT_HALO_SCALE = 1.9;
const GUIDE_LINE_WIDTH = 1.5;

const DRAW_JOINT_INDICES: readonly number[] = [
  POSE_LANDMARK.LEFT_SHOULDER,
  POSE_LANDMARK.RIGHT_SHOULDER,
  POSE_LANDMARK.LEFT_ELBOW,
  POSE_LANDMARK.RIGHT_ELBOW,
  POSE_LANDMARK.LEFT_WRIST,
  POSE_LANDMARK.RIGHT_WRIST,
  POSE_LANDMARK.LEFT_HIP,
  POSE_LANDMARK.RIGHT_HIP,
  POSE_LANDMARK.LEFT_KNEE,
  POSE_LANDMARK.RIGHT_KNEE,
  POSE_LANDMARK.LEFT_ANKLE,
  POSE_LANDMARK.RIGHT_ANKLE,
];

export interface PoseDetectionFrame {
  readonly landmarks: readonly PosePoint[];
  readonly worldLandmarks: readonly PosePoint[] | null;
}

export interface PoseDetectorHandle {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): PoseDetectionFrame | null;
  close(): void;
}

export interface VideoInputDevice {
  readonly deviceId: string;
  readonly label: string;
}

async function initLandmarkerWithDelegate(
  vision: typeof MediaPipeVision,
  fileset: Awaited<ReturnType<typeof MediaPipeVision.FilesetResolver.forVisionTasks>>,
  delegate: "GPU" | "CPU",
  modelAssetPath: string,
) {
  return vision.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: MIN_CONFIDENCE,
    minPosePresenceConfidence: MIN_CONFIDENCE,
    minTrackingConfidence: MIN_CONFIDENCE,
  });
}

async function createBestLandmarker(
  vision: typeof MediaPipeVision,
  fileset: Awaited<ReturnType<typeof MediaPipeVision.FilesetResolver.forVisionTasks>>,
) {
  const attempts: readonly (readonly ["GPU" | "CPU", string])[] = [
    ["GPU", POSE_MODEL_FULL_URL],
    ["CPU", POSE_MODEL_FULL_URL],
    ["CPU", POSE_MODEL_LITE_URL],
  ];
  let lastError: unknown;
  for (const [delegate, modelUrl] of attempts) {
    try {
      return await initLandmarkerWithDelegate(vision, fileset, delegate, modelUrl);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("POSE_INIT_FAILED");
}

const VIDEO_READY_DATA = 2;

export async function createPoseDetector(): Promise<PoseDetectorHandle> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
  const landmarker = await createBestLandmarker(vision, fileset);
  let lastTs = -1;
  return {
    detectForVideo(video: HTMLVideoElement, timestampMs: number): PoseDetectionFrame | null {
      if (video.readyState < VIDEO_READY_DATA || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return null;
      }
      const monoTs = timestampMs > lastTs ? timestampMs : lastTs + 1;
      lastTs = monoTs;
      const result = landmarker.detectForVideo(video, monoTs);
      const pose = result.landmarks[0];
      if (!pose || pose.length === 0) return null;
      const world = result.worldLandmarks[0];
      return { landmarks: pose, worldLandmarks: world && world.length > 0 ? world : null };
    },
    close() {
      landmarker.close();
    },
  };
}

export async function listVideoInputDevices(): Promise<VideoInputDevice[]> {
  if (typeof navigator === "undefined" || !("mediaDevices" in navigator)) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  let counter = 0;
  return devices
    .filter((d) => d.kind === "videoinput" && d.deviceId.trim().length > 0)
    .map((d) => {
      counter += 1;
      const cleanLabel = d.label.trim();
      return { deviceId: d.deviceId, label: cleanLabel || `كاميرا ${String(counter)}` };
    });
}

export async function openCameraStream(options: {
  readonly deviceId?: string | undefined;
  readonly facingMode: "user" | "environment";
}): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !("mediaDevices" in navigator)) {
    throw new Error("CAMERA_UNSUPPORTED");
  }
  const videoConstraints: MediaTrackConstraints = options.deviceId
    ? {
        deviceId: { exact: options.deviceId },
        width: { ideal: IDEAL_WIDTH },
        height: { ideal: IDEAL_HEIGHT },
      }
    : {
        facingMode: { ideal: options.facingMode },
        width: { ideal: IDEAL_WIDTH },
        height: { ideal: IDEAL_HEIGHT },
      };
  try {
    return await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
  } catch (err) {
    const blocked =
      err instanceof Error &&
      (err.name === "NotAllowedError" ||
        err.name === "NotReadableError" ||
        err.message === "CAMERA_UNSUPPORTED");
    if (blocked || options.deviceId) throw err;
    return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}

function drawCenterGuide(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  accentRgb: string,
) {
  ctx.save();
  ctx.strokeStyle = `rgba(${accentRgb}, 0.28)`;
  ctx.lineWidth = GUIDE_LINE_WIDTH;
  ctx.setLineDash([DASH_LEN, DASH_LEN]);
  ctx.beginPath();
  ctx.moveTo(width / HALF, LINE_PAD);
  ctx.lineTo(width / HALF, height - LINE_PAD);
  ctx.stroke();
  ctx.restore();
}

function drawBones(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly PosePoint[],
  mapX: (n: number) => number,
  mapY: (n: number) => number,
  width: number,
) {
  ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
  ctx.lineWidth = Math.max(MIN_BONE_WIDTH, width * BONE_WIDTH_RATIO);
  for (const [fromIdx, toIdx] of POSE_SKELETON_CONNECTIONS) {
    const a = landmarks[fromIdx];
    const b = landmarks[toIdx];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < MIN_DRAW_VISIBILITY || (b.visibility ?? 1) < MIN_DRAW_VISIBILITY) {
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(mapX(a.x), mapY(a.y));
    ctx.lineTo(mapX(b.x), mapY(b.y));
    ctx.stroke();
  }
}

function drawJoints(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly PosePoint[],
  mapX: (n: number) => number,
  mapY: (n: number) => number,
  width: number,
  accentRgb: string,
) {
  const radius = Math.max(MIN_JOINT_RADIUS, width * JOINT_RADIUS_RATIO);
  for (const idx of DRAW_JOINT_INDICES) {
    const pt = landmarks[idx];
    if (!pt || (pt.visibility ?? 1) < MIN_DRAW_VISIBILITY) continue;
    const x = mapX(pt.x);
    const y = mapY(pt.y);
    ctx.beginPath();
    ctx.arc(x, y, radius * JOINT_HALO_SCALE, 0, FULL_CIRCLE);
    ctx.fillStyle = `rgba(${accentRgb}, 0.28)`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, FULL_CIRCLE);
    ctx.fillStyle = `rgb(${accentRgb})`;
    ctx.fill();
    ctx.strokeStyle = "#0b0b0f";
    ctx.lineWidth = GUIDE_LINE_WIDTH;
    ctx.stroke();
  }
}

function syncCanvasSize(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
): { width: number; height: number } {
  const width = video.videoWidth || canvas.clientWidth || FALLBACK_WIDTH;
  const height = video.videoHeight || canvas.clientHeight || FALLBACK_HEIGHT;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return { width, height };
}

export function drawPoseOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  landmarks: readonly PosePoint[] | null,
  options: {
    readonly mirrored: boolean;
    readonly accentRgb: string;
    readonly showGhost?: boolean;
    readonly ghostTimeMs?: number;
  },
): void {
  const { width, height } = syncCanvasSize(canvas, video);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  drawCenterGuide(ctx, width, height, options.accentRgb);
  if (options.showGhost === true) {
    drawKineticGhostHud(ctx, width, height, options.ghostTimeMs ?? 0, options.accentRgb, landmarks);
  }
  if (!landmarks || landmarks.length === 0) return;

  const mapX = (normX: number) => (options.mirrored ? (1 - normX) * width : normX * width);
  const mapY = (normY: number) => normY * height;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  drawBones(ctx, landmarks, mapX, mapY, width);
  drawJoints(ctx, landmarks, mapX, mapY, width, options.accentRgb);
  ctx.restore();
}
