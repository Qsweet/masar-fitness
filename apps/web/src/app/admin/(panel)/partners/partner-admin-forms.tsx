"use client";

import { useState, useTransition, type SyntheticEvent } from "react";
import {
  createPartnerAction,
  createPartnerOfferAction,
  uploadOfferCodesAction,
  type PartnerActionFeedback,
} from "@/server/admin/actions/partners";
import styles from "./partner-admin.module.css";

export interface PartnerOption {
  readonly id: string;
  readonly nameAr: string;
}

export interface OfferOption {
  readonly id: string;
  readonly label: string;
}

function FeedbackBanner({ feedback }: { readonly feedback: PartnerActionFeedback | null }) {
  if (feedback === null) return null;
  return (
    <p className={feedback.ok ? styles.noticeOk : styles.noticeErr} role="status">
      {feedback.message}
    </p>
  );
}

/** صف رمز البوابة ونسبة العمولة: فُصل عن حقول الشريك ليبقى ضمن حد طول الدالة. */
function PartnerAccessFields() {
  return (
    <div className={styles.fieldsRow}>
      <label className={styles.field}>
        <span>رمز دخول بوابة الشريك (PIN)</span>
        <input
          name="portalPin"
          dir="ltr"
          className={styles.input}
          placeholder="482910"
          autoComplete="off"
        />
      </label>
      <label className={styles.field}>
        <span>نسبة العمولة (bps — 500 = 5%)</span>
        <input
          name="commissionBps"
          type="number"
          dir="ltr"
          min={0}
          max={10000}
          defaultValue={0}
          className={styles.input}
        />
      </label>
    </div>
  );
}

function PartnerFields() {
  return (
    <>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>اسم الشريك (عربي)</span>
          <input name="nameAr" required className={styles.input} placeholder="مطعم كالوري هيلثي" />
        </label>
        <label className={styles.field}>
          <span>المعرّف الإنجليزي (slug)</span>
          <input
            name="slug"
            dir="ltr"
            required
            className={styles.input}
            placeholder="calo-riyadh"
          />
        </label>
      </div>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>التصنيف</span>
          <select name="category" defaultValue="meals" className={styles.select}>
            <option value="meals">مطاعم صحية</option>
            <option value="coffee">مقاهي مختصة</option>
            <option value="nutrition">مكملات وتغذية</option>
            <option value="recovery">استشفاء وعيادات</option>
            <option value="labs">مختبرات وفحوصات</option>
            <option value="apparel">ملابس رياضية</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>المدينة</span>
          <input name="cityAr" defaultValue="الرياض" className={styles.input} />
        </label>
      </div>
      <PartnerAccessFields />
    </>
  );
}

export function CreatePartnerForm() {
  const [feedback, setFeedback] = useState<PartnerActionFeedback | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const res = await createPartnerAction(data);
      setFeedback(res);
      if (res.ok) form.reset();
    });
  }

  return (
    <form className={styles.card} onSubmit={onSubmit}>
      <h2 className={styles.cardTitle}>1. إضافة شريك سعودي جديد</h2>
      <p className={styles.meta}>
        أضف مطعمًا صحيًا أو متجر مكملات أو عيادة استشفاء، مع رمز PIN اختياري لتسجيل دخوله في
        `/partner`.
      </p>
      <PartnerFields />
      <button type="submit" disabled={pending} className={styles.submitBtn}>
        {pending ? "جارٍ الحفظ..." : "إضافة الشريك"}
      </button>
      <FeedbackBanner feedback={feedback} />
    </form>
  );
}

function OfferIdentityFields({ partners }: { readonly partners: readonly PartnerOption[] }) {
  return (
    <>
      <label className={styles.field}>
        <span>الشريك</span>
        <select name="partnerId" required className={styles.select}>
          {partners.length === 0 ? (
            <option value="">أضف شريكًا أولًا</option>
          ) : (
            partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nameAr}
              </option>
            ))
          )}
        </select>
      </label>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>عنوان العرض (عربي)</span>
          <input
            name="titleAr"
            required
            className={styles.input}
            placeholder="خصم 25% على الوجبات اليومية"
          />
        </label>
        <label className={styles.field}>
          <span>شارة الميزة</span>
          <input name="benefitLabelAr" required className={styles.input} placeholder="خصم 25%" />
        </label>
      </div>
      <label className={styles.field}>
        <span>وصف مختصر</span>
        <input
          name="subtitleAr"
          required
          className={styles.input}
          placeholder="صالح لجميع فروع الرياض بمسح QR عند الكاشير."
        />
      </label>
    </>
  );
}

function OfferRuleFields() {
  return (
    <>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>نوع الميزة</span>
          <select name="benefitKind" defaultValue="percentage_discount" className={styles.select}>
            <option value="percentage_discount">خصم نسبة %</option>
            <option value="fixed_discount">خصم مبلغ ثابت</option>
            <option value="free_item">منتج / جلسة مجانية</option>
            <option value="bundle">باقة خاصة</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>طريقة الاستفادة</span>
          <select name="redemptionMode" defaultValue="qr_voucher" className={styles.select}>
            <option value="qr_voucher">قسيمة QR داخل الفرع</option>
            <option value="unique_code">أكواد فريدة (CSV)</option>
            <option value="shared_code">كود مشترك للأعضاء</option>
          </select>
        </label>
      </div>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>فئة الأهلية</span>
          <select name="eligibilityTier" defaultValue="any_active_member" className={styles.select}>
            <option value="any_active_member">أعضاء مسار ويلا ستارت</option>
            <option value="active_club_member">أعضاء النادي فقط</option>
            <option value="active_azm_member">مشتركو يلا ستارت فقط</option>
            <option value="vip_annual">باقة السنة VIP</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>سقف الاستفادة</span>
          <select name="quotaPeriod" defaultValue="monthly" className={styles.select}>
            <option value="monthly">مرة شهريًا</option>
            <option value="weekly">مرة أسبوعيًا</option>
            <option value="once">مرة واحدة</option>
          </select>
        </label>
      </div>
      <label className={styles.field}>
        <span>الكود المشترك (للعروض المشتركة فقط)</span>
        <input name="sharedCode" dir="ltr" className={styles.input} placeholder="MASAR25" />
      </label>
    </>
  );
}

export function CreateOfferForm({ partners }: { readonly partners: readonly PartnerOption[] }) {
  const [feedback, setFeedback] = useState<PartnerActionFeedback | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const res = await createPartnerOfferAction(data);
      setFeedback(res);
      if (res.ok) form.reset();
    });
  }

  return (
    <form className={styles.card} onSubmit={onSubmit}>
      <h2 className={styles.cardTitle}>2. نشر عرض أو قسيمة جديدة</h2>
      <p className={styles.meta}>
        يظهر العرض فورًا في `/store` بصورة الفئة الاحترافية وشارة الخصم، محميًا بأهلية العضوية.
      </p>
      <OfferIdentityFields partners={partners} />
      <OfferRuleFields />
      <button
        type="submit"
        disabled={pending || partners.length === 0}
        className={styles.submitBtn}
      >
        {pending ? "جارٍ النشر..." : "نشر العرض في المتجر"}
      </button>
      <FeedbackBanner feedback={feedback} />
    </form>
  );
}

export function UploadCodesForm({ offers }: { readonly offers: readonly OfferOption[] }) {
  const [feedback, setFeedback] = useState<PartnerActionFeedback | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const res = await uploadOfferCodesAction(data);
      setFeedback(res);
      if (res.ok) form.reset();
    });
  }

  return (
    <form className={styles.card} onSubmit={onSubmit}>
      <h2 className={styles.cardTitle}>3. رفع ملف أكواد خصم (CSV)</h2>
      <p className={styles.meta}>
        ارفع ملف CSV من الشريك أو الصق الأكواد (سطر لكل كود) — تُسحب آمنًا بـ{" "}
        <code>FOR UPDATE SKIP LOCKED</code> بلا تكرار.
      </p>
      <label className={styles.field}>
        <span>اختر العرض</span>
        <select name="offerId" required className={styles.select}>
          {offers.length === 0 ? (
            <option value="">أضف عرضًا أولًا</option>
          ) : (
            offers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))
          )}
        </select>
      </label>
      <label className={styles.field}>
        <span>ملف CSV (اختياري)</span>
        <input name="codesFile" type="file" accept=".csv,.txt" className={styles.input} />
      </label>
      <label className={styles.field}>
        <span>أو الصق الأكواد مباشرة</span>
        <textarea
          name="codesText"
          dir="ltr"
          className={styles.textarea}
          placeholder={"MSR-PRO-001\nMSR-PRO-002\nMSR-PRO-003"}
        />
      </label>
      <button type="submit" disabled={pending || offers.length === 0} className={styles.submitBtn}>
        {pending ? "جارٍ الاستيراد..." : "استيراد الأكواد إلى المخزون"}
      </button>
      <FeedbackBanner feedback={feedback} />
    </form>
  );
}
