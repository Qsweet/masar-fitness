import type { YallaCmsConfig } from "@/server/online/cms";
import styles from "./cms-editor.module.css";

/** صور الهيرو ونسبة الجاهزية: فُصلت عن القسم ليبقى ضمن حد طول الدالة، والناتج نفسه. */
function HeroImageFields({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <div className={styles.grid3}>
      <label className={styles.field}>
        صورة الهيرو (رجال)
        <input name="hero_img_male" dir="ltr" defaultValue={cms.hero.heroImageMale} required />
      </label>
      <label className={styles.field}>
        صورة الهيرو (نساء)
        <input name="hero_img_female" dir="ltr" defaultValue={cms.hero.heroImageFemale} required />
      </label>
      <label className={styles.field}>
        نسبة الجاهزية في البطاقة الزجاجية
        <input name="hero_readiness" dir="ltr" defaultValue={cms.hero.readinessScore} required />
      </label>
    </div>
  );
}

export function HeroCmsSection({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <section id="cms-hero" className={styles.card}>
      <div>
        <h2 className={styles.cardTitle}>1. الواجهة الرئيسية (Hero) والصور</h2>
        <p className={styles.cardHint}>تظهر فوراً في أعلى صفحة yallastart.co للرجال والنساء.</p>
      </div>
      <div className={styles.grid2}>
        <label className={styles.field}>
          الشريط العلوي الصغير
          <input name="hero_kicker" defaultValue={cms.hero.kicker} required />
        </label>
        <label className={styles.field}>
          العنوان الرئيسي
          <input name="hero_title" defaultValue={cms.hero.title} required />
        </label>
      </div>
      <label className={styles.field}>
        الوصف التعريفي
        <textarea name="hero_subtitle" defaultValue={cms.hero.subtitle} required />
      </label>
      <div className={styles.grid3}>
        <label className={styles.field}>
          زر الدعوة (للرجال)
          <input name="hero_cta_male" defaultValue={cms.hero.primaryCtaMale} required />
        </label>
        <label className={styles.field}>
          زر الدعوة (للنساء)
          <input name="hero_cta_female" defaultValue={cms.hero.primaryCtaFemale} required />
        </label>
        <label className={styles.field}>
          الزر الثانوي
          <input name="hero_cta_sec" defaultValue={cms.hero.secondaryCta} required />
        </label>
      </div>
      <HeroImageFields cms={cms} />
      <label className={styles.field}>
        شريط الثقة أسفل الأزرار
        <input name="hero_trust" defaultValue={cms.hero.trustStrip} required />
      </label>
    </section>
  );
}

export function WhyAndHowCmsSection({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <>
      <section id="cms-why" className={styles.card}>
        <h2 className={styles.cardTitle}>2. قسم «ليش يلا ستارت؟» (6 مزايا)</h2>
        <div className={styles.grid2}>
          <label className={styles.field}>
            عنوان القسم
            <input name="why_title" defaultValue={cms.whySection.title} required />
          </label>
          <label className={styles.field}>
            وصف القسم
            <input name="why_subtitle" defaultValue={cms.whySection.subtitle} required />
          </label>
        </div>
        <div className={styles.grid2}>
          {cms.whySection.items.map((item, idx) => (
            <div key={String(idx)} className={styles.field}>
              <input name={`why_title_${String(idx)}`} defaultValue={item.title} required />
              <textarea name={`why_desc_${String(idx)}`} defaultValue={item.desc} required />
            </div>
          ))}
        </div>
      </section>

      <section id="cms-how" className={styles.card}>
        <h2 className={styles.cardTitle}>3. البانر الداكن «كيف تبدأ» وصورة الهولوجرام</h2>
        <div className={styles.grid2}>
          <label className={styles.field}>
            عنوان البانر
            <input name="how_title" defaultValue={cms.howSection.title} required />
          </label>
          <label className={styles.field}>
            مسار صورة الهولوجرام
            <input
              name="how_torso_img"
              dir="ltr"
              defaultValue={cms.howSection.torsoImage}
              required
            />
          </label>
        </div>
        <div className={styles.grid3}>
          {cms.howSection.steps.map((step, idx) => (
            <div key={String(idx)} className={styles.field}>
              <input name={`step_title_${String(idx)}`} defaultValue={step.title} required />
              <textarea name={`step_desc_${String(idx)}`} defaultValue={step.desc} required />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** بطاقة الأسئلة الشائعة: فُصلت عن قسم الباقات ليبقى ضمن حد طول الدالة، والناتج نفسه. */
function FaqCmsCard({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <section id="cms-faq" className={styles.card}>
      <div>
        <h2 className={styles.cardTitle}>
          5. الأسئلة الشائعة (تتحدث تلقائياً في Google FAQ Schema)
        </h2>
      </div>
      <div className={styles.grid2}>
        {cms.faqs.map((faq, idx) => (
          <div key={String(idx)} className={styles.field}>
            <input name={`faq_q_${String(idx)}`} defaultValue={faq.question} required />
            <textarea name={`faq_a_${String(idx)}`} defaultValue={faq.answer} required />
          </div>
        ))}
      </div>
    </section>
  );
}

export function PricingAndFaqCmsSection({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <>
      <section id="cms-pricing" className={styles.card}>
        <div>
          <h2 className={styles.cardTitle}>4. نصوص ومزايا الباقات</h2>
          <p className={styles.cardHint}>
            الأسعار والمدد تُدار من «الباقات والخطط» — وهنا تكتب المزايا (سطر لكل ميزة). ما دام
            محتوى المدد واحدًا تظهر «مزايا الباقة 2» وحدها مرة واحدة لكل المدد، وشارة «الأكثر قيمة»
            تُحسب من الأسعار.
          </p>
        </div>
        <div className={styles.grid3}>
          <label className={styles.field}>
            عنوان قسم الباقات
            <input name="pricing_title" defaultValue={cms.pricing.title} required />
          </label>
          <label className={styles.field}>
            شارة الباقة الوسطى حين يختلف المحتوى (النص المبدئي لا يُعرض)
            <input name="pricing_badge" defaultValue={cms.pricing.popularBadge} required />
          </label>
          <label className={styles.field}>
            الوصف المختصر
            <input name="pricing_subtitle" defaultValue={cms.pricing.subtitle} required />
          </label>
        </div>
        <div className={styles.grid3}>
          <label className={styles.field}>
            مزايا الباقة 1 (سطر لكل ميزة)
            <textarea
              name="tier1_features"
              defaultValue={cms.pricing.tier1Features.join("\n")}
              required
            />
          </label>
          <label className={styles.field}>
            مزايا الباقة 2 — وهي قائمة كل المدد حين يتطابق المحتوى
            <textarea
              name="tier2_features"
              defaultValue={cms.pricing.tier2Features.join("\n")}
              required
            />
          </label>
          <label className={styles.field}>
            مزايا الباقة 3 — المتقدمة
            <textarea
              name="tier3_features"
              defaultValue={cms.pricing.tier3Features.join("\n")}
              required
            />
          </label>
        </div>
      </section>

      <FaqCmsCard cms={cms} />
    </>
  );
}

export function SeoAndBottomCmsSection({ cms }: { readonly cms: YallaCmsConfig }) {
  return (
    <section id="cms-seo" className={styles.card}>
      <h2 className={styles.cardTitle}>6. البانر الختامي وإعدادات SEO و GEO</h2>
      <div className={styles.grid2}>
        <label className={styles.field}>
          عنوان البانر الختامي (رجال)
          <input name="bottom_title_male" defaultValue={cms.bottomCta.titleMale} required />
        </label>
        <label className={styles.field}>
          عنوان البانر الختامي (نساء)
          <input name="bottom_title_female" defaultValue={cms.bottomCta.titleFemale} required />
        </label>
      </div>
      <label className={styles.field}>
        نص البانر الختامي
        <textarea name="bottom_subtitle" defaultValue={cms.bottomCta.subtitle} required />
      </label>
      <div className={styles.grid2}>
        <label className={styles.field}>
          زر البانر الختامي (رجال)
          <input name="bottom_cta_male" defaultValue={cms.bottomCta.ctaMale} required />
        </label>
        <label className={styles.field}>
          زر البانر الختامي (نساء)
          <input name="bottom_cta_female" defaultValue={cms.bottomCta.ctaFemale} required />
        </label>
      </div>
      <div className={styles.grid2}>
        <label className={styles.field}>
          عنوان SEO لمحركات البحث (Meta Title)
          <input name="seo_title" defaultValue={cms.seo.metaTitle} required />
        </label>
        <label className={styles.field}>
          صورة المشاركة الاجتماعية (OG Image)
          <input name="seo_og_img" dir="ltr" defaultValue={cms.seo.ogImage} required />
        </label>
      </div>
      <label className={styles.field}>
        وصف SEO و GEO (Meta Description)
        <textarea name="seo_desc" defaultValue={cms.seo.metaDescription} required />
      </label>
    </section>
  );
}
