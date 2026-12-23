"use client";

import type { BodyScanView, FramingCheckResult } from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import type { VideoInputDevice } from "./form-scan-vision";
import styles from "./form-scan-cockpit.module.css";

function BodyScanStepsStrip({
  view,
  hasReport,
}: {
  readonly view: BodyScanView;
  readonly hasReport: boolean;
}) {
  return (
    <div className={styles.stepsStrip} aria-label="خطوات التقييم الأول">
      <span
        className={styles.stepPill}
        data-state={hasReport || view === "side" ? "done" : "active"}
      >
        1. اللقطة الأمامية (الكتفان والحوض)
      </span>
      <span
        className={styles.stepPill}
        data-state={hasReport ? "done" : view === "side" ? "active" : "idle"}
      >
        2. اللقطة الجانبية 90° (الظهر والرقبة)
      </span>
      <span className={styles.stepPill} data-state={hasReport ? "active" : "idle"}>
        3. تقرير التناسق والأولويات العضلية
      </span>
    </div>
  );
}

export function BodyScanSideGuide({
  view,
  framing,
  countdown,
  voiceOn,
  cameraActive,
  onToggleVoice,
}: {
  readonly view: BodyScanView;
  readonly framing: FramingCheckResult;
  readonly countdown: number | null;
  readonly voiceOn: boolean;
  readonly cameraActive: boolean;
  readonly onToggleVoice: () => void;
}) {
  return (
    <aside className={styles.telemetryCard} aria-label="الموجّه الصوتي للتقييم">
      <div className={styles.telemetryHead}>
        <h2 className={styles.telemetryTitle}>
          {view === "front" ? "الخطوة 1: التقييم الأمامي" : "الخطوة 2: التقييم الجانبي (90°)"}
        </h2>
        <span className={styles.statusTag} data-live={framing.ready ? "true" : "false"}>
          {framing.ready ? "الوضعية مثالية ✓" : cameraActive ? "جارٍ ضبط الكادر" : "بانتظار البدء"}
        </span>
      </div>
      <div className={styles.liveBigRow}>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>التقاط تلقائي</span>
          <strong className={styles.liveStatValue}>
            {countdown !== null ? `${String(countdown)} ث` : framing.ready ? "اثبت..." : "تلقائي"}
          </strong>
        </div>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>الموجّه الصوتي</span>
          <strong className={styles.liveStatValue}>{voiceOn ? "مفعّل" : "مكتوم"}</strong>
        </div>
      </div>
      <button type="button" className="mo-secondary" onClick={onToggleVoice}>
        {voiceOn ? "كتم التوجيه الصوتي" : "تفعيل التوجيه الصوتي العربي"}
      </button>
      <p className={styles.mutedNote}>
        يرشدك النظام صوتياً (ابتعد، اقترب، لليمين، لليسار، استدر جانباً) ثم يلتقط اللقطتين تلقائياً
        دون الحاجة للمس الشاشة — ويبقى الفيديو على جهازك 100%.
      </p>
    </aside>
  );
}

export function BodyScanToolbar(props: {
  readonly cameraActive: boolean;
  readonly loading: boolean;
  readonly view: BodyScanView;
  readonly facingMode: "user" | "environment";
  readonly devices: readonly VideoInputDevice[];
  readonly selectedDeviceId: string;
  readonly onStart: () => void;
  readonly onCapture: () => void;
  readonly onStop: () => void;
  readonly onSwitchFacing: () => void;
  readonly onSelectDevice: (id: string) => void;
}) {
  return (
    <div className={styles.toolbar}>
      {!props.cameraActive ? (
        <button
          type="button"
          className="mo-primary"
          disabled={props.loading}
          onClick={props.onStart}
        >
          {props.loading ? "جارٍ التهيئة..." : "ابدأ تقييم الجسم بالصوت الذكي"}
        </button>
      ) : (
        <>
          <button type="button" className="mo-primary" onClick={props.onCapture}>
            {props.view === "front" ? "التقاط الأمامية الآن" : "التقاط الجانبية وإصدار التقرير"}
          </button>
          <button type="button" className="mo-secondary" onClick={props.onStop}>
            إيقاف
          </button>
        </>
      )}
      <button type="button" className="mo-secondary" onClick={props.onSwitchFacing}>
        {props.facingMode === "user" ? "الكاميرا الخلفية" : "الكاميرا الأمامية"}
      </button>
      {props.devices.length > 1 && (
        <select
          aria-label="اختيار الكاميرا المتصلة"
          className={styles.deviceSelect}
          value={props.selectedDeviceId}
          onChange={(e) => {
            props.onSelectDevice(e.target.value);
          }}
        >
          {props.devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function BodyScanHeroCard({
  view,
  hasReport,
}: {
  readonly view: BodyScanView;
  readonly hasReport: boolean;
}) {
  return (
    <section className={styles.heroCard} aria-label="الجلسة الأولى: تقييم الجسم والشكل والعضلات">
      <div className={styles.heroTop}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>الجلسة الأولى · تقييم الجسم والقوام بالصوت الذكي</span>
          </span>
          <h1 className={styles.title}>تقييم الجسم والشكل والتناسق العضلي</h1>
          <p className={styles.subtitle}>
            قبل بدء التمارين، نأخذ خط الأساس لقوامك وتناسق عضلاتك بالكاميرا مع توجيه صوتي حي (يمين،
            يسار، ابتعد، اقترب) لتحديد أولوياتك التدريبية بدقة.
          </p>
        </div>
        <span className={styles.privacyPill}>
          <span className={styles.privacyDot} aria-hidden="true" />
          <span>100% على جهازك · 0 صور محفوظة</span>
        </span>
      </div>
      <BodyScanStepsStrip view={view} hasReport={hasReport} />
    </section>
  );
}

export function BodyScanEmptyStage({ loading }: { readonly loading: boolean }) {
  return (
    <div className={styles.emptyStage}>
      <div className={styles.emptyInner}>
        <span className={styles.emptyIcon}>
          <Icon name="spark" />
        </span>
        <h2 className={styles.emptyTitle}>
          {loading ? "جارٍ تهيئة محرك التقييم..." : "جاهز لتقييم جسمك وقوامك (اليوم 1)"}
        </h2>
        <p className={styles.emptyText}>
          قف على بُعد مترين أمام الكاميرا وسيقوم الموجّه الصوتي بإرشادك تلقائياً لأفضل زاوية أمامية
          وجانبية.
        </p>
      </div>
    </div>
  );
}
