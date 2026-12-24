"use client";

import { useRef } from "react";
import styles from "./form-scan-cockpit.module.css";
import { RppgHeroCard, RppgLiveSidebar, RppgReportCard, RppgViewport } from "./rppg-scan-parts";
import { ScanSaveFailure } from "./scan-save-failure";
import { useRppgController } from "./use-rppg-controller";

export function RppgScanCockpit() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const c = useRppgController(videoRef);

  return (
    <div className={styles.shell}>
      <RppgHeroCard />
      {c.report && <ScanSaveFailure save={c.reportSave} />}
      {c.report ? (
        <RppgReportCard
          report={c.report}
          onRetake={() => {
            void c.startScan();
          }}
        />
      ) : (
        <div className={styles.stageGrid}>
          <RppgViewport videoRef={videoRef} c={c} />
          <RppgLiveSidebar active={c.active} live={c.live} />
        </div>
      )}
    </div>
  );
}
