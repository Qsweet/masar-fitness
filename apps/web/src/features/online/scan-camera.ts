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

/**
 * تحميل محرك الرؤية وحده هو «جارٍ التحميل»: انتظار إذن الكاميرا قبله ليس تحميلًا، فلا يُعطَّل فيه زر
 * البدء ولا يُكتب «جارٍ تحميل المحرك» والمتصفح ما زال يسأل الزائر، ويبقى له أن يلغي أو يغادر.
 */
async function loadDetector(
  rt: CameraRuntime,
  setLoading: (loading: boolean) => void,
  current: () => boolean,
): Promise<PoseDetectorHandle | null> {
  setLoading(true);
  try {
    const detector = await createPoseDetector().catch(() => {
      throw new Error("VISION_ENGINE_LOAD_FAILED");
    });
    if (!current()) {
      detector.close();
      return null;
    }
    rt.detector = detector;
    return detector;
  } finally {
    // طلب قديم لا يطفئ مؤشر طلب أحدث؛ إيقاف الجلسة يطفئه في الشاشة نفسها
    if (current()) setLoading(false);
  }
}

// قد يصل إذن المستخدم بعد مغادرة الشاشة أو بعد فتح كاميرا ثانية.
export async function connectCamera(rt: CameraRuntime, options: CameraOptions, greet: () => void) {
  stopCamera(rt);
  const request = Symbol();
  rt.cameraRequest = request;
  const current = () => rt.cameraRequest === request;
  // طلب سابق أُلغي وهو يحمّل المحرك لا يترك مؤشره مضاءً على هذا الطلب (إذن مرفوض مثلًا)
  options.setLoading(false);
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
    return rt.detector ?? (await loadDetector(rt, options.setLoading, current));
  } catch (error) {
    if (!current()) return null;
    throw error;
  }
}
