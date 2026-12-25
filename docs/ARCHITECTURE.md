# المعمارية

الحالة: المراحل 1 إلى 3 منفَّذة (المرحلة 3 محرك البيع بلا دفع حي، خلف علم مغلق). ما تحت «مخطط» لم يُبنَ بعد. القرارات ومبرراتها في `DECISIONS.md`.

## الصورة العامة

```
 Snapchat / Instagram / Google / Search
                 │
        ┌────────▼──────────────────────────────────────┐
        │ apps/web — Next.js (عملية Node واحدة)          │
        │  صفحات مُخدَّمة من الخادم  │  واجهات /api      │
        │  src/server: env, db, http, logger            │
        └───┬───────────────┬───────────────────────────┘
            │               │ يستورد
   ┌────────▼─────┐  ┌──────▼──────────┐
   │ packages/db  │  │ packages/domain │  بلا إطار ولا قاعدة
   │ Prisma + PG  │  │ قواعد العمل     │
   └──────┬───────┘  └─────────────────┘
          │
   ┌──────▼─────┐   مخطط: عملية مهام للمطابقة وإعادة المحاولة،
   │ PostgreSQL │   مزوّدو الدفع، أحداث موقّعة إلى الـCRM، دفترة للفواتير
   └────────────┘
```

## الحدود (يفرضها lint لا الاتفاق)

| الطبقة                | تستورد من        | ممنوع عليها                                           |
| --------------------- | ---------------- | ----------------------------------------------------- |
| `packages/domain`     | لا شيء           | Next، React، قاعدة البيانات (`no-restricted-imports`) |
| `packages/db`         | Prisma           | منطق عمل                                              |
| `apps/web/src/server` | `domain`، `db`   | أن يُستورد من مكوّن عميل (`server-only`)              |
| `apps/web/src/app`    | `server`، `i18n` | SQL أو حساب سعر                                       |

الحزم الداخلية تُصدَّر كمصدر TypeScript ويترجمها Next (`transpilePackages`)، فلا خطوة بناء لها.

## مسار الطلب

1. قواعد `next.config.ts`: الترويسات الأمنية، تحويل `/ar/...` إلى الرابط بلا بادئة، ثم إعادة كتابة كل مسار بلا لغة إلى `/ar/...` داخليًا.
2. `src/proxy.ts`: يضيف `X-Robots-Tag: noindex` ما لم يكن `SITE_INDEXABLE=true`.
3. `app/[locale]/layout.tsx`: يضبط `lang` و`dir`. الصفحات تُولَّد ثابتة لكل لغة.
4. الواجهات (`app/api`): تُغلَّف بـ`withErrorHandling`.

## اللغات

- العربية الأساس بلا بادئة (`/memberships`)، والإنجليزية تحت `/en`.
- القاموس العربي (`i18n/dictionaries/ar.ts`) يحدد شكل المفاتيح؛ نقص مفتاح في لغة أخرى خطأ أنواع.
- `localizedPath()` المصدر الوحيد لبناء الروابط بين اللغات.

## الأخطاء

- خطأ عمل متوقع: `DomainError` (صنف + مفتاح سبب + حقل) أو `Result` بلا رمي.
- عطل غير متوقع: استثناء عادي.
- `problemFromError` يحوّل الاثنين إلى `application/problem+json` (RFC 9457): خطأ العمل يكشف مفتاح سببه، وكل ما عداه 500 عام بلا تفاصيل مع `requestId` يُسجَّل في الخادم.
- الواجهة تترجم مفتاح السبب من القاموس؛ الخادم لا يرسل نصًا حرًا.

## الإعداد

`parseEnv` يتحقق من متغيرات البيئة عند إقلاع الخادم (`src/instrumentation.ts`): إعداد خاطئ أو ناقص يمنع الإقلاع. البناء نفسه لا يحتاج أسرارًا. رسالة الرفض تذكر اسم المتغير لا قيمته. المتغيرات في `.env.example`.

## السجلات

`logger`: سطر JSON لكل حدث باسم ثابت. ممنوع تسجيل أسرار أو بيانات بطاقات أو جوال كامل.

## محرك البيع (المرحلة 3)

التصميم الكامل في `PHASE3_COMMERCE_DESIGN.md`. ثلاث طبقات، والقرار كله في المجال:

| الطبقة                                   | ما فيها                                                                                                                                                                                                                          |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/domain/src/commerce/pricing`   | التقريب (`mulDivHalfUp`، `allocateByLargestRemainder` بـBigInt)، والضريبة المضمَّنة لكل سطر، ورمز الكوبون، وأهلية العروض، والسلة، و`priceCart`. دوال خالصة بالهللة                                                               |
| `packages/domain/src/commerce/lifecycle` | آلات حالة الطلب والاشتراك والاسترداد (جداول، والمحجوب منها `policy.undecided.*`)، و`decideSettlement`، والتواريخ (`addMonthsClamped`)، وبدء الاشتراك، والمشتري، وبصمة الطلب                                                      |
| `packages/domain/src/commerce/checkout`  | `checkoutBlockers`، و`buildOrderDraft` و`buildQuote` (الدالتان الحاكمتان: من الحقائق إلى لقطة الطلب أو العرض)، وطلب التقييم                                                                                                      |
| `packages/db/src/commerce`               | يجمع الحقائق تحت الأقفال ويستدعي المجال ويكتب ناتجه: `quoteCart`، `createOrder`، `markOrderPaid`، `expireDueOrders`/`expireAllDueOrders`، `findOrderByPublicToken`، `createAssessmentRequest`، `listPlanAddons`. لا قرار عمل هنا |
| `apps/web/src/server/checkout`           | العلم (`requireCheckout`)، والعرض العام، والإجراء `submitCheckout`، وحدود المحاولات (`throttle.ts`)، وطيّ أسباب الكوبون العامة (`public-errors.ts`)، والتسجيل المنقّح                                                            |
| `apps/web/src/components/checkout`       | نماذج عرض تُحسب على الخادم (`quote-view`، `review-view`)، والمكوّن العميل الوحيد `DetailsForm` (`useActionState`)                                                                                                                |

**ترتيب الأقفال الثابت** (أي ترتيب آخر يفتح باب التعانق):

- `createOrder`: قفل استشاري على مفتاح عدم التكرار ← `customers` FOR UPDATE ← `product_versions` FOR SHARE بترتيب المعرّف ← `promotions` FOR UPDATE بترتيب المعرّف ← الطلبات الفائتة FOR UPDATE SKIP LOCKED.
- `markOrderPaid`: `orders` FOR UPDATE ← `customers` FOR UPDATE.
- `expireDueOrders`: `orders` FOR UPDATE SKIP LOCKED فقط، فلا ينتظر طلبًا تُسجَّل دفعته. جملتان في معاملة واحدة منذ المرحلة 4أ.
- `createPaymentAttempt`: `orders` FOR UPDATE ثم إدراج المحاولة. `applyProviderSnapshot`: صف المحاولة FOR UPDATE وحده، ثم `markOrderPaid` بمعاملتها. لا يُحمل قفل محاولة أثناء طلب قفل طلب.

كل العمليات معاملات READ COMMITTED تفاعلية. القيود والـtriggers في القاعدة (T1..T7) سدّ أخير إن نسي الكود قفلًا، وأسماؤها الثابتة تُحوَّل إلى أخطاء عمل في `sql-errors.ts`.

**الانتهاء لا يعتمد على جدولة:** القراءة تستعمل `effectiveOrderStatus` فالطلب الفائت يُعرض منتهيًا، و`createOrder` يُنهي المستحق في نطاقه (العميل والعروض المرشّحة) دفعةً بعد دفعة قبل العدّ. الطلب الفائت غير المكتوب منتهيًا يبقى حاجزًا لكوبونه، وهذا الاتجاه الآمن. السكربت `pnpm --filter @masar/db orders:expire` يُنهي الباقي، ويُجدوَل بمؤقت systemd أو cron عند النشر **بدل pg-boss لهذه المهمة** (تحديث للقرار 10، القرار 41). جدولته شرط قبل فتح العلم.

**عملية الخادم الواحدة:** حدود المحاولات في الذاكرة (القرار 42) تفترض عملية Node واحدة كما في `deploy/compose.yml`. التوسع إلى أكثر من عملية ينقلها إلى مخزن مشترك.

## أساس الدفع (المرحلة 4أ، بلا مفاتيح)

التصميم في `PHASE4_PAYMENTS_DESIGN.md`، وما بُني وما ينتظر في `PAYMENTS.md` §9–§11. مغلق افتراضيًا: بلا `PAYMENTS_MODE` لا يُحمَّل مزوّد ولا يظهر زر.

| الطبقة                         | ما فيها                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/domain/src/payments` | آلة حالة المحاولة و`decideVerification` و`paymentDeadline` و`paymentDisplayState`. خالص                                                              |
| `packages/db/src/payments`     | المحاولات والحوادث ومطالبة المزامنة. `applyProviderSnapshot` المستدعي الوحيد لـ`markOrderPaid`                                                       |
| `packages/payments`            | المنفذ `PaymentProvider` ومحوّلاته (Moyasar، ومزوّد الاختبار)، والتنسيق (`startPayment`، `syncAttempt`، المطابقة). الشبكة هنا وحدها، بـ`fetch` محقون |
| `apps/web/src/server/payments` | بناء المزوّد من الإعداد، الإجراء `payOrder`، التحقق عند العودة، ونقطة الإشعار                                                                        |

**طريق واحد إلى التفعيل:** الإشعار وصفحة العودة ومهمة المطابقة كلها تستدعي `syncAttempt`، وهي تقرأ الجلسة من المزوّد بالمفتاح السري ثم `applyProviderSnapshot`، وهي تستدعي `markOrderPaid`. لا تفعيل من رابط عودة ولا من جسم إشعار. استدعاء المزوّد دائمًا خارج المعاملات.

**الإشعار:** `POST /api/payments/webhooks/[provider]` يوثّق السر بزمن ثابت ويرد 2xx فورًا، والمعالجة في `after()`. إن سقطت مع إعادة تشغيل العملية فالمطابقة تحسم المحاولة.

**المطابقة:** `pnpm --filter @masar/payments payments:reconcile` تحت قفل استشاري. جدولتها مع `orders:expire` شرط قبل أي دفع.

## لوحة التحكم (المرحلة A1)

`/admin` خارج `app/[locale]` بتخطيط جذري خاص (`app/admin/layout.tsx`) وقاموس خاص (`i18n/admin`)، ومستثناة من قواعد إعادة كتابة اللغات في `next.config.ts`. المواصفة في `ADMIN_DESIGN.md`، والقراران 61 و62.

| الطبقة                                    | المسؤولية                                                                                                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/domain/src/staff`               | خريطة الصلاحيات، سياسة كلمة المرور، TOTP (HMAC محقون)، انتقالات القفل، عمر الجلسة ومرحلتها، قاعدة آخر مالك                                                                       |
| `packages/db/src/staff`                   | الحسابات، الجلسات، الخطوة الثانية، التدقيق، أرقام «نظرة عامة»، و`crypto/` (scrypt، AES-GCM، الرموز)، وأوامر المالك                                                               |
| `apps/web/src/server/admin`               | الحارس `requireStaff`، الكوكي، الدخول، الخطوة الثانية، كلمة المرور، إدارة الموظفين، و`actions/` (كل Server Actions)                                                              |
| `apps/web/src/components/admin`           | الهيكل (شريط جانبي، وشريط تبويب على الهاتف)، النماذج، الجداول، رمز QR                                                                                                            |
| `apps/web/src/proxy.ts` و`next.config.ts` | الوسيط يعلّم طلبات اللوحة المفتوحة بترويسة داخلية ويضع `noindex` و`no-store`. ما بلا علامة (لوحة مغلقة، أو كتابة أخرى لاسمها) تخدّمه قاعدة `beforeFiles` كمسار مجهول: 404 العامة |

**مسار الدخول:** كلمة المرور ← جلسة بلا إثبات الخطوة الثانية ← الحارس يوجّهها إلى مرحلتها (`mfa_verify` أو `password_change` أو `mfa_enrol`) ← رمز جديد عند إتمام الخطوة ← `full`. الجلسة تُقرأ من القاعدة مع كل طلب (`cache` لكل طلب)، فالإلغاء والتعطيل يسريان فورًا.

## مخطط لم يُبنَ

| البند                                                                         | المرحلة |
| ----------------------------------------------------------------------------- | ------- |
| تجربة Moyasar (WP0)، التحقق من الجوال، جدولة المهام، Tabby وTamara، الاسترداد | 4       |
| أحداث الـCRM (outbox)، الإدارة، الفواتير، التحليلات                           | 5       |
| واجهة حجز التقييم                                                             | 6       |

## الحالة في 2026-12-25

قسم مضاف، وما فوقه باقٍ كما كُتب في مراحله. فُحص على الإيداع `bf69f64`. حيث يخالف ما فوقه فهذا القسم هو الأحدث: الدفع حي، والمهام المجدولة مبنية، وجدول «مخطط لم يُبنَ» صار تاريخيًّا في أغلبه. الخريطة التفصيلية للمسارات في [START_HERE.md](START_HERE.md) §4.

### 1. خريطة الحزم

| الحزمة              | المسؤولية                                                                                                                                                       | مجلداتها                                                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/domain`   | قواعد العمل دوالَّ خالصة: المال والتقريب، التسعير والطلب والعضوية، آلات الحالة، الصلاحيات، قواعد يلا ستارت، المحفظة، المحتوى، التتبع. بلا إطار ولا قاعدة بيانات | `commerce/{pricing,checkout,lifecycle}`، `payments`، `staff`، `online`، `wallet`، `partners`، `content`، `blog`، `showcase`، `tracking`، `messaging`، `backup`، `catalog`، `promotions-admin`      |
| `packages/db`       | المخطط (63 نموذجًا) والترحيلات (55)، والمعاملات والأقفال التي تجمع الحقائق وتستدعي المجال وتكتب ناتجه، والبذور وأوامر المالك                                    | `prisma/`، `src/{commerce,payments,orders-admin,catalog-admin,promotions-admin,staff,account,wallet,partners,content,blog,showcase,tracking,messaging,rate-limit,sales-settings}`، `scripts/admin` |
| `packages/payments` | المنفذ `PaymentProvider` ومحوّلاته، وتنسيق البدء والمزامنة والمطابقة وشحن المحفظة. الشبكة إلى المزوّد هنا وحدها                                                 | `src/moyasar`، `src/bnpl` (تابي وتمارا ومحاكيهما)، `src/fake`، `src/{start,sync,notify,reconcile,topup}.ts`، `scripts/reconcile.ts`                                                                |
| `packages/tracking` | إرسال تحويلات `tracking_outbox` إلى المنصات، وتفريغ معرّفات القياس القديمة                                                                                      | `src/dispatch.ts`، `src/payloads`، `scripts/dispatch.ts` و`purge.ts`                                                                                                                               |
| `apps/web`          | تطبيق Next.js الواحد: الصفحات العامة للعلامتين، بوابة يلا ستارت، حساب العميل، المتجر وبوابة الشريك، لوحة التحكم، الواجهات تحت `/api`، وكود الخادم               | `src/app`، `src/server`، `src/features/online`، `src/components`، `src/i18n`، `src/config`، `src/proxy.ts`، `e2e/`، `scripts/`                                                                     |
| `deploy`            | صورة Docker وCompose وCaddy، سكربت النشر، النسخ الاحتياطي، مثبّت المهام، بيئة المختبر، أداة حذف البيانات التجريبية                                              | `update.sh`، `start.sh`، `compose.yml`، `backup/`، `jobs/`، `payments/systemd/`، `tracking/systemd/`، `lab/`، `demo-purge/`                                                                        |

اتجاه الاستيراد: `apps/web` ← `payments` و`tracking` ← `db` ← `domain`. `domain` لا يستورد شيئًا.

### 2. مسار الشراء

المسارات التي تبدأ بـ`app/` أو `server/` في هذا القسم تحت `apps/web/src/`.

**اشتراك النادي:**

1. صفحة الباقة `app/[locale]/memberships/[slug]/page.tsx`، ثم صفحة الشراء `app/[locale]/checkout/[slug]/page.tsx`. العرض يُحسب على الخادم (`server/checkout/quote.ts`).
2. الإجراء `submitCheckout` (`server/checkout/actions.ts`) يتحقق من العلم والنموذج وحد المحاولات، ثم `placeOrder` (`place-order.ts`) يستدعي `createOrder` (`packages/db/src/commerce/create-order.ts`) تحت أقفاله. الطلب يُحفظ ومعه موافقة الشراء (الترحيل `20261231100000_order_purchase_agreement`)، ثم يُحوَّل المتصفح إلى `/checkout/orders/[token]`.
3. في صفحة الطلب يختار العميل طريقة الدفع. الإجراء `payOrder` (`server/payments/actions.ts`): البطاقة عبر `startPayment` (`packages/payments/src/start.ts`) التي تنشئ محاولة دفع ثم جلسة عند المزوّد؛ والتقسيط عبر `startBnplPayment` (`server/payments/bnpl-start.ts`)؛ والمحفظة عبر `payOrderFromWallet` (`server/wallet/pay-order.ts`).
4. التأكيد يأتي من ثلاثة طرق، وكلها تقرأ الحالة من المزوّد ولا تثق بالمتصفح ولا بجسم الإشعار:
   - الإشعار: `POST /api/payments/webhooks/[provider]` ← `handleWebhook` (`server/payments/webhook.ts`) ← `handlePaymentNotification` (`packages/payments/src/notify.ts`)، ولتابي وتمارا `syncBnplNotification` (`server/payments/bnpl-notification.ts`).
   - صفحة العودة: `app/[locale]/checkout/orders/[token]/return/page.tsx` ← `verifyOrderPayment` ← `syncAttempt` (`packages/payments/src/sync.ts`).
   - المطابقة الدورية: `runReconcile` (`packages/payments/src/reconcile.ts`) بمؤقّت `masar-payments-reconcile`.
5. التسوية: `applyProviderSnapshot` (`packages/db/src/payments/apply-snapshot.ts`) ← `markOrderPaid` ← `settleInTransaction` (`packages/db/src/commerce/mark-order-paid.ts`). في معاملة واحدة: قفل الطلب، تسجيل الدفعة، إدراج تحويلات التتبع في الصندوق الصادر، إدراج صف الإيصال، إنشاء العضوية (`createMembershipForOrder`)، ومنح الاشتراك الرقمي إن كان في الطلب (`grantDigitalEnrollment`).
6. بعد المعاملة: الإيصال ورسالة التفعيل يرسلهما عاملا `masar-order-receipts` و`masar-digital-delivery` من طابوريهما.

**اشتراك يلا ستارت:** الإجراء `buyOnline` (`server/online/purchase-actions.ts`) يستدعي `createOrder` مباشرة ويضع كوكي الشراء، ثم `startOnlinePayment` يستدعي `startPayment` أو مسار التقسيط. التأكيد والتسوية بالطريق نفسه، والناتج `DigitalEnrollment` لا `Membership`.

**من يستدعي التسوية اليوم** (تصحيح للجملة أعلاه «`applyProviderSnapshot` المستدعي الوحيد لـ`markOrderPaid`»): `applyProviderSnapshot` للبطاقة، و`settleVerifiedBnpl` (`server/payments/bnpl-settlement.ts`) للتقسيط، و`payOrderFromWallet` للمحفظة والدفع اليدوي من اللوحة (`packages/db/src/orders-admin/manual-payment.ts`) عبر `settleInTransaction`، و`settlePreview` (`server/online/purchase-actions.ts`) المحصور في وضع المعاينة المعزول (`onlinePreview()`). كلها تنتهي في `mark-order-paid.ts`: الاختبار `packages/db/src/settle-single-path.test.ts` يفشل إن كُتبت حالة `paid` على طلب من أي ملف غيره.

### 3. المهام المجدولة

وحدات systemd على الخادم، كلها `Type=oneshot`. السبع الأولى تعمل داخل حاوية الموقع بـ`docker compose exec`. التفاصيل والتثبيت في [OPERATIONS_JOBS.md](OPERATIONS_JOBS.md).

| الوحدة                       | الجدول في ملف المؤقّت     | ما تفعله                                                                                                                 |
| ---------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `masar-payments-reconcile`   | كل دقيقتين                | `payments:reconcile`: تقرأ المحاولات الحيّة من المزوّد وتسوّيها، وتسوّي شحنات المحفظة المعلّقة                           |
| `masar-orders-expire`        | كل خمس دقائق              | `orders:expire`: تنهي الطلبات المعلّقة التي بلغت مهلتها                                                                  |
| `masar-tracking-dispatch`    | كل دقيقة                  | `tracking:dispatch`: ترسل تحويلات الصندوق الصادر                                                                         |
| `masar-tracking-purge`       | يوميًّا 03:17             | `tracking:purge`: تفرّغ معرّفات القياس القديمة                                                                           |
| `masar-order-receipts`       | كل دقيقة                  | `receipts:dispatch`: ترسل إيصالات الطلبات المدفوعة                                                                       |
| `masar-digital-delivery`     | كل خمس دقائق              | `digital:dispatch`: ترسل رسالة تفعيل يلا ستارت                                                                           |
| `masar-memberships-activate` | كل ربع ساعة، **اختيارية** | `memberships:activate-scheduled`: تكتب تفعيل التجديد المجدول. لا تُفعَّل إلا بـ`install.sh --with-membership-activation` |
| `masar-backup`               | يوميًّا 00:00 UTC         | `deploy/backup/backup.sh`: النسخة المشفّرة ([BACKUP.md](BACKUP.md))                                                      |
| `masar-backup-check`         | الأحد 02:00 UTC           | فحص سلامة النسخ                                                                                                          |
| `masar-update`               | كل دقيقتين                | `deploy/update.sh`: يسحب فرع النشر وينشر إن تغيّر                                                                        |

بحسب آخر مدخل في [PROGRESS.md](PROGRESS.md) (2026-12-25): ثبّت `deploy/jobs/install.sh` ست مهام على الإنتاج، ونجح أول تشغيل لأربع منها، و`masar-memberships-activate` بقيت مطفأة. حال المؤقّتات الآن على الخادم غير مُتحقَّق منه من هنا.

### 4. المحتوى: مسودة ثم نشر

- نصوص الموقع وإعداداته وشريط الشرائح تُحرَّر في اللوحة كـ**مسودة** (`ContentDraftEntry`، وشرائح المسودة `ContentSlide`)، ولا يراها الزائر.
- **النشر** (`packages/db/src/content/publish.ts`) يكتب في معاملة واحدة تحت قفل محتوى النادي **إصدارًا** (`ContentRelease`) فيه لقطة كاملة، مع سطر تدقيق.
- الإصدار لا يُعدَّل ولا يُحذف. الاسترجاع إصدار جديد بلقطة قديمة.
- الزائر يقرأ آخر إصدار عبر `apps/web/src/server/content/resolver.ts`: استعلام صغير لكل طلب، واللقطة في ذاكرة العملية. إن تعطلت القاعدة عُرضت آخر قراءة سليمة أو النص الافتراضي من القاموس، ولا تسقط الصفحة.
- المعاينة قبل النشر بكوكي معاينة للموظف (`server/content/preview.ts` و`preview-cookie.ts`).
- **المدونة** لها دورتها: `BlogArticle` ونسخ `BlogArticleVersion`، وحالات النشر والمراجعة في `packages/domain/src/blog` و`packages/db/src/blog/transitions.ts`.
- **الباقات والأسعار** ليست محتوى: تغيير السعر نسخة جديدة `ProductVersion` من `packages/db/src/catalog-admin`.

### 5. فصل العلامتين بالمضيف

- النادي على `SITE_URL`، ويلا ستارت على `YALLA_START_DOMAIN` حين يُضبط. بلا مضيف مستقل (محليًّا) العلامتان على `SITE_URL`.
- القرار في ملفين خالصين: `apps/web/src/config/brand-hosts.ts` (أي علامة يخص هذا المضيف) و`brand-routing.ts` (`decideByHost`: مرور، أو تحويل، أو 404). ينفّذه الوسيط `apps/web/src/proxy.ts`.
- مضيف يلا ستارت يخدّم يلا ستارت وحدها، وكل ما عداها (اللوحة، حساب النادي، المحفظة، بوابة الشريك، المتجر، الشراء) يُحوَّل إلى مضيف النادي. و`/online` على مضيف النادي يُحوَّل إلى مضيف يلا ستارت. المضيف المجهول 404 حين يكون الموقع عامًّا.
- ترويسة `Host` لا تدخل أي رابط: تُقارَن بالمضيفين المضبوطين فقط، والروابط تُبنى من الإعداد.
- الجلسات لا تعبر: كوكيا يلا ستارت باسم `__Host-` على مضيفها، ولا كوكي موظف أو محفظة على مضيف يلا ستارت لأن مساراتها تُحوَّل إلى النادي (تعليق `brand-routing.ts`، القرار 144).
- القاعدة واحدة والجداول الرئيسية تحمل `club_id`. الفصل بين العلامتين فصل مضيف ومسار وجلسة، لا فصل قواعد بيانات.

### 6. فجوات معروفة

- هذه الوثيقة فوق هذا القسم تصف المراحل 1 إلى 4أ وA1، ولم تُحدَّث أقسامها القديمة. اقرأها تاريخًا.
- حدود المحاولات: الجملة أعلاه تقول إنها في ذاكرة العملية. اليوم في المستودع `packages/db/src/rate-limit/counters.ts` والنموذج `RateLimitCounter` و`apps/web/src/server/rate-limit/shared.ts`. أي الحدود انتقل إلى القاعدة وأيها بقي في الذاكرة: غير مُتحقَّق منه في هذه الدفعة.
- شحن المحفظة: [OPERATIONS_JOBS.md](OPERATIONS_JOBS.md) §1 يقول في موضع إن المطابقة تسوّي الشحنات المعلّقة، وفي موضع آخر إن لا مطابقة دورية له. الكود فيه `reconcilePendingTopups` في `packages/payments/src/topup.ts`. التناقض في الوثيقة لم يُحسم هنا.
- عملية Node واحدة: التوسع إلى أكثر من عملية لم يُدرس (ذاكرة لقطة المحتوى ومؤقّت IndexNow داخل العملية).
- CI لا يمنع النشر: الخادم يسحب `preview-v2` مباشرة.
- لا بيئة معاينة مطابقة للإنتاج تُتحقق عليها الإصدارات قبل النشر ([RELEASE_CHECKLIST.md](engineering/RELEASE_CHECKLIST.md) §0 البند 4).
- لم يُتحقق على الموقع الحي من: صفحة الدفع بطلب حقيقي، والصفحات خلف الدخول، وأول تشغيل لمهمتي `digital-delivery` و`tracking-purge` ([PROGRESS.md](PROGRESS.md)، آخر مدخل 2026-12-25).
- منتج المعاينة `be-strong-preview` ما زال نشطًا في قاعدة الإنتاج بجانب الباقتين الحقيقيتين، والواجهة تستبعده (المصدر نفسه).
- تابي وتمارا: الكود موجود، وفتحهما للعملاء بوابة منفصلة تنتظر المفاتيح وقرار المالك ([RELEASE_CHECKLIST.md](engineering/RELEASE_CHECKLIST.md) §7).
- أحداث الـCRM والفواتير (دفترة) وواجهة حجز التقييم: لم يُتحقق في هذه الدفعة مما بُني منها.
