import {
  createPoseDetector,
  listVideoInputDevices,
  openCameraStream,
  type PoseDetectorHandle,
  type VideoInputDevice,
} from "./form-scan-vision";

export interface CameraRuntime {
  cameraRequest: symbol | null;
  stream: MediaStream | null;
  detector: PoseDetectorHandle | null;
}

interface CameraOptions {
  video: HTMLVideoElement;
  deviceId?: string | undefined;
  facingMode: "user" | "environment";
  onDevices: (list: VideoInputDevice[], activeId?: string) => void;
  onActive: () => void;
  setLoading: (loading: boolean) => void;
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

export function stopCamera(rt: CameraRuntime) {
  rt.cameraRequest = null;
  if (rt.stream) stopTracks(rt.stream);
  rt.stream = null;
}

// قد يصل إذن المستخدم بعد مغادرة الشاشة أو بعد فتح كاميرا ثانية.
export async function connectCamera(rt: CameraRuntime, options: CameraOptions, greet: () => void) {
  stopCamera(rt);
  const request = Symbol();
  rt.cameraRequest = request;
  const current = () => rt.cameraRequest === request;
  options.setLoading(true);
  try {
    const stream = await openCameraStream({
      deviceId: options.deviceId,
      facingMode: options.facingMode,
    });
    if (!current()) {
      stopTracks(stream);
      return null;
    }
    rt.stream = stream;
    const devices = await listVideoInputDevices();
    if (!current()) return null;
    options.onDevices(devices, stream.getVideoTracks()[0]?.getSettings().deviceId);
    options.video.srcObject = stream;
    await options.video.play();
    if (!current()) return null;
    options.onActive();
    greet();
    if (!rt.detector) {
      const detector = await createPoseDetector().catch(() => {
        throw new Error("VISION_ENGINE_LOAD_FAILED");
      });
      if (!current()) {
        detector.close();
        return null;
      }
      rt.detector = detector;
    }
    return rt.detector;
  } catch (error) {
    if (!current()) return null;
    throw error;
  } finally {
    if (current()) options.setLoading(false);
  }
}
