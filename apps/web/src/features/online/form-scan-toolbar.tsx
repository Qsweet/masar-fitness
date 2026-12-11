"use client";

import { useRef } from "react";
import type { ScanSourceMode } from "./form-scan-parts";
import type { VideoInputDevice } from "./form-scan-vision";
import styles from "./form-scan-cockpit.module.css";

function UploadToolbar({
  engineLoading,
  analyzingUpload,
  onPickVideoFile,
}: {
  readonly engineLoading: boolean;
  readonly analyzingUpload: boolean;
  readonly onPickVideoFile: (file: File) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const label = engineLoading
    ? "جارٍ تحميل المحرك..."
    : analyzingUpload
      ? "جارٍ تحليل الفيديو..."
      : "اختيار فيديو تمرين من جهازك";

  return (
    <div className={styles.toolbar}>
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className={styles.uploadInput}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPickVideoFile(file);
          e.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className="mo-primary"
        disabled={engineLoading || analyzingUpload}
        onClick={() => {
          fileInputRef.current?.click();
        }}
      >
        {label}
      </button>
    </div>
  );
}

export interface ScanToolbarProps {
  readonly mode: ScanSourceMode;
  readonly cameraActive: boolean;
  readonly engineLoading: boolean;
  readonly analyzingUpload: boolean;
  readonly facingMode: "user" | "environment";
  readonly mirrored: boolean;
  readonly devices: readonly VideoInputDevice[];
  readonly selectedDeviceId: string;
  readonly onStartCamera: () => void;
  readonly onFinishCamera: () => void;
  readonly onSwitchFacing: () => void;
  readonly onToggleMirror: () => void;
  readonly onSelectDevice: (deviceId: string) => void;
  readonly onPickVideoFile: (file: File) => void;
}

export function ScanToolbar(props: ScanToolbarProps) {
  if (props.mode === "upload") {
    return (
      <UploadToolbar
        engineLoading={props.engineLoading}
        analyzingUpload={props.analyzingUpload}
        onPickVideoFile={props.onPickVideoFile}
      />
    );
  }
  const primaryLabel = props.cameraActive
    ? "إنهاء الجولة وعرض التقرير"
    : props.engineLoading
      ? "جارٍ تحميل المحرك..."
      : "تشغيل الكاميرا وبدء التحليل";

  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className="mo-primary"
        disabled={!props.cameraActive && props.engineLoading}
        onClick={props.cameraActive ? props.onFinishCamera : props.onStartCamera}
      >
        {primaryLabel}
      </button>
      <button type="button" className="mo-secondary" onClick={props.onSwitchFacing}>
        {props.facingMode === "user" ? "الكاميرا الخلفية" : "الكاميرا الأمامية"}
      </button>
      {props.facingMode === "user" && (
        <button type="button" className="mo-secondary" onClick={props.onToggleMirror}>
          {props.mirrored ? "إلغاء المرآة" : "وضع المرآة"}
        </button>
      )}
      {props.devices.length > 1 && (
        <select
          aria-label="اختيار الكاميرا المتصلة"
          className={styles.deviceSelect}
          value={props.selectedDeviceId}
          onChange={(e) => {
            props.onSelectDevice(e.target.value);
          }}
        >
          {props.devices.map((dev) => (
            <option key={dev.deviceId} value={dev.deviceId}>
              {dev.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
