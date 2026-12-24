# المعمارية الحالية كما تحققنا منها في الكود

> **تحديث الحالة 2026-12-24:** مراجعة تاريخية عند `3016e2a`. بنود منها أُصلحت ونُشرت بعدها، فلا تأخذ الحالة من هنا بل من [`TASK_BACKLOG.md`](../engineering/TASK_BACKLOG.md).

الإيداع الأساس `3016e2a` على الفرع `claude/engineering-audit-v1`.

هذه الوثيقة تكمّل `docs/ARCHITECTURE.md` ولا تستبدلها. الوثيقة الأصلية هي المرجع المعتمد لقرارات التصميم، لكنها متأخرة عن الكود في مواضع (EA-084): تقول إن الصفحات «تُولَّد ثابتة» وإن الدفع «مخطط»، ولا تغطي يلا ستارت والمحفظة والمتجر وBNPL. ما هنا وصف للحال الفعلية عند الإيداع الأساس، مع الملاحظات المعمارية وتوصيات الحالة المستهدفة.

- معرّفات `EA-NNN` تشير إلى `ENGINEERING_AUDIT.md`.
- `web/` تعني `apps/web/src/`.
- المصدر: تقرير مراجع المعمارية (قراءة كود مع `prettier --check` و`eslint`، بلا بناء ولا تشغيل)، مع تحقق مباشر من الملفات المذكورة هنا. ما لم نتحقق منه موسوم «بحسب المصدر».

## 1. الحزم والحدود

المستودع monorepo بـpnpm، فيه تطبيق واحد وأربع حزم.

| الحزمة              | المسؤولية                                                                                                            | ملاحظات                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `packages/domain`   | منطق الأعمال بلا إطار: التسعير، دورة حياة الطلب والعضوية، معادلات يلا ستارت، الصلاحيات.                              | lint يفرض خلوّها من الإطار (بحسب المصدر). |
| `packages/db`       | Prisma: 59 نموذجًا و41 مجلد ترحيل. فيها معاملات التجارة والمحفظة والشركاء وOTP، وسكربتات التشغيل تحت `prisma/`.      | العددان تحققنا منهما عند `3016e2a`.       |
| `packages/payments` | منفذ مزوّد الدفع، محوّل Moyasar والمحوّل الوهمي، المطابقة، وعملاء Tabby وTamara.                                     | Tabby وTamara خارج منفذ المزوّد (EA-003). |
| `packages/tracking` | إرسال أحداث التحويل من الخادم (CAPI) عبر outbox.                                                                     |                                           |
| `apps/web`          | Next.js App Router: الموقع العام، يلا ستارت `/online`، حساب العميل، المتجر، بوابة الشريك، لوحة الإدارة، ومسارات API. | جذران: `app/[locale]` و`app/admin`.       |

الحدود المحترمة: محرك البيع ومسار Moyasar (محاولات، قفل الطلب، تحقق من المزوّد) منظَّمان جيدًا، وإجراءات اللوحة تبدأ بـ`requireStaff` ويحرسها اختبار AST في `web/server/admin/guard-coverage.test.ts`.

الحدود المتجاوَزة: الوحدات الأحدث (المحفظة، المتجر، الشركاء، BNPL، يلا ستارت) تقرأ `process.env` مباشرة (EA-056)، وتضع نصوصًا داخل الخادم والمكوّنات (EA-055)، وتكتب منطقًا ماليًا في طبقة `apps/web` بدل `packages/db` (EA-001)، وبلا اختبارات تكامل (EA-036).

```mermaid
flowchart LR
  subgraph web["apps/web"]
    proxy["proxy.ts"]
    pages["app/[locale] و app/admin"]
    actions["Server Actions"]
    api["app/api: health, media, payments"]
  end
  domain["packages/domain"]
  db["packages/db (Prisma)"]
  payments["packages/payments"]
  tracking["packages/tracking"]
  pg[("PostgreSQL 16")]
  moyasar["Moyasar"]
  bnpl["Tabby / Tamara"]

  proxy --> pages
  pages --> actions
  actions --> domain
  actions --> db
  actions --> payments
  api --> payments
  payments --> domain
  payments --> db
  db --> domain
  db --> pg
  tracking --> db
  payments --> moyasar
  api -. "مسار ثانٍ خارج المنفذ (EA-003)" .-> bnpl
```

## 2. مسار الطلب

1. `apps/web/next.config.ts`: ترويسات الأمان لكل المسارات، وترويسات الكاميرا لمسارات `/online`، وتحويل `/ar` إلى المسار بلا بادئة، وrewrites تعيد إضافة `/ar` داخليًا.
2. `web/proxy.ts`: تحويل روابط السلة، CSP بـnonce لكل طلب، `noindex` و`Cache-Control: private, no-store` للمسارات الحساسة (`/account`، `/checkout/orders/`، ومسارات `/online`)، وحجب سكربتات التتبع عنها.
3. App Router: `web/app/[locale]/layout.tsx` يضبط `dynamic = "force-dynamic"`، فلا Data Cache، والتخزين الوحيد هو React `cache()` داخل الطلب الواحد (EA-058).
4. الكتابة عبر Server Actions. مسارات API ثلاثة: `api/health` و`api/media` و`api/payments` (الإشعارات).

`/api/health` يفحص اتصال القاعدة فقط ويعيد `version` من `APP_VERSION` المدمج في الصورة (EA-069).

## 3. توجيه المضيف `start.mastersway.co`

- `web/proxy.ts:65-80`: المضيف يُعدّ مضيف يلا ستارت إن كان ضمن القائمة الثابتة (`start.mastersway.co`، `www.start.mastersway.co`، `yallastart.co`، `www.yallastart.co`) أو طابق `YALLA_START_DOMAIN`.
- `web/proxy.ts:190-197`: على هذا المضيف يُعاد كتابة المسار `/` فقط إلى `/ar/online`. بقية المسارات تمر كما هي، فكل صفحات النادي تُخدَّم على مضيف يلا ستارت أيضًا (EA-051).
- `web/server/online/seo-geo.ts:8-15`: canonical ليلا ستارت يصير جذر المضيف المستقل عند ضبط `YALLA_START_DOMAIN`، وإلا `<origin>/ar/online`.
- كوكيات يلا ستارت ببادئة `__Host-` (`web/server/online/auth.ts:25-30`)، فهي مربوطة بالمضيف. عودة الدفع ورابط البريد يُبنيان على `SITE_URL` (`web/server/online/purchase-actions.ts:178` و`auth-actions.ts:63`). إن اختلف المضيفان ينكسر دخول ما بعد الدفع (EA-021).
- ترويسات CSP وPermissions-Policy تُحدَّد عند تحميل المستند الأول، والتنقل الناعم بين الصفحة العامة وصفحات `/online` لا يعيد تحميلها (EA-052، غير متحقَّق منه تشغيليًا).
- robots وsitemap لا يتغيران بحسب المضيف (EA-077).

## 4. نماذج الهوية

أربع هويات مستقلة لا تشترك في جلسة ولا في جدول.

| الهوية          | الدخول                                                    | الجلسة                                                                    | ملاحظات                                                                                            |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| موظف الإدارة    | كلمة مرور مع TOTP                                         | جلسة في القاعدة، كوكي `__Host-` و`SameSite=Strict` (بحسب المصدر)          | تحقق زمني موحّد وقفل ومنع إعادة استعمال TOTP. لم تُرصد ملاحظات.                                    |
| مشترك يلا ستارت | كوكي الشراء بعد الدفع، أو رابط بريدي (`DigitalAuthProof`) | `__Host-masar_online_session`، والجلسة مربوطة بالطلب                      | `publicToken` يعمل كبيانات دخول (EA-041). المنتهي اشتراكه لا يدخل (EA-027).                        |
| عميل النادي     | OTP على الجوال                                            | `CustomerSession` في القاعدة، كوكي `masar_customer_session` بلا `__Host-` | حد المحاولات غير ذرّي (EA-008)، كشف وجود الحساب (EA-043)، سلوك المعاينة (EA-007)، الكوكي (EA-079). |
| الشريك          | slug مع PIN                                               | كوكي HMAC بلا حالة، مدته 12 ساعة (`web/server/partner/session.ts`)        | مفتاح احتياطي منشور، بلا انتهاء موقَّع ولا إلغاء (EA-009).                                         |

تعريف «الإنتاج» في هذه الوحدات هو `SITE_INDEXABLE === "true"`، لا علم مستقل. هذا أصل EA-007.

## 5. مسار الدفع

### Moyasar (المسار المنظَّم)

المبلغ يُحسب على الخادم بالهللات. يُنشأ `payment_attempt` قبل التحويل للمزوّد. جسم الإشعار لا يقرر شيئًا: يُتحقق من سره ثم تُقرأ حالة الدفعة من المزوّد. التسوية (`markOrderPaid`) تجري تحت قفل الطلب مع قيود فريدة لمعرّف الدفعة، والتفعيل مرة واحدة، ومهمة انتهاء الطلبات تتجنب الطلبات ذات المحاولات الحيّة. (بحسب مراجع المدفوعات، ووُجد سليمًا.)

### المحفظة

`web/server/wallet/actions.ts`: خصم من الدفتر ثم `settleInTransaction` داخل `inTransaction`. الخصم المتزامن محمي بـ`FOR UPDATE` وقيد `CHECK >= 0` ومفتاح فريد. العيب في دلالة المعاملة عند رفض التسوية (EA-001) وفي غياب فحص المحاولة الحيّة (EA-013). شحن المحفظة له تسوية مستقلة في `web/server/payments/wallet-topup-settlement.ts` خارج المطابقة الدورية (EA-015).

### Tabby وTamara

مسار تسوية ثانٍ في `web/server/payments/bnpl-runtime.ts` يستدعي `markOrderPaid` مباشرة دون `payment_attempt` ولا مطابقة ولا حوادث (EA-002، EA-003، EA-012).

```mermaid
sequenceDiagram
  participant C as العميل
  participant W as apps/web
  participant D as packages/db
  participant M as Moyasar
  participant B as Tabby / Tamara

  C->>W: إنشاء طلب (Server Action)
  W->>D: طلب pending_payment
  alt Moyasar
    W->>D: payment_attempt
    W->>M: جلسة دفع مستضافة
    M-->>W: إشعار أو عودة
    W->>M: قراءة حالة الدفعة
    W->>D: markOrderPaid تحت قفل الطلب
  else المحفظة
    W->>D: خصم الدفتر ثم settleInTransaction
    Note over W,D: الخصم يُعتمد إن رُفضت التسوية (EA-001)
  else BNPL
    W->>B: جلسة بلا payment_attempt
    B-->>W: إشعار
    W->>D: markOrderPaid مباشرة
    Note over W,B: لا مطابقة ولا حادثة، والفشل يُجاب بـ200 (EA-003)
  end
  D-->>W: paid ثم fulfilled للبرنامج الرقمي
```

## 6. مسار الاستحقاق الرقمي

1. الشراء من `/online`: `web/server/online/purchase-actions.ts` ينشئ الطلب، يختم بيانات الإسناد، يزرع ملفًا أوليًا (`seedCheckoutProfile`)، ويضبط كوكي الشراء بقيمة `publicToken`.
2. عند التسوية: `markOrderPaid` يستدعي `grantDigitalEnrollment` (المدة = `accessDays` × 24 ساعة، `packages/db/src/commerce/digital.ts`)، ثم ينقل الطلب إلى `fulfilled` في المعاملة نفسها (`packages/db/src/commerce/mark-order-paid.ts:175`). من يبحث عن `status='paid'` لا يجد المشتركين (EA-020).
3. تُنشأ صفوف `digital_delivery` (activation وnadaro وdaftra)، وصف `order_receipts` لكل طلب، ويرسلها `masar-digital-delivery` و`masar-order-receipts` (`docs/OPERATIONS_JOBS.md` البند 3، القرار 148). غير مثبَّتين على الخادم.
4. الدخول: `enterAfterPayment` يصدر جلسة 30 يومًا لحامل كوكي الشراء إن كان الاستحقاق نشطًا، أو رابط بريدي عبر `issueClaim` و`claimSession`.
5. الحراسة: `requireEnrollment` يحوّل غير النشط إلى تسجيل الدخول. الصفحة `web/app/[locale]/online/[[...screen]]/page.tsx` catch-all واحدة لكل الشاشات العامة والمحمية (EA-053).
6. البيانات: الملف والوزن والجاهزية والدعم مشفّرة AES-256-GCM مع AAD مربوط بالطلب. سجلات التمارين والماء غير مشفّرة (بحسب مراجع الأمان).
7. المحتوى العام ليلا ستارت يُقرأ من جدول المسودات `contentDraftEntry` مباشرة (EA-054).
8. التجديد اشتراك مستقل يبدأ فورًا بلا نقل للملف (EA-027). «التجميد» لا يغيّر `expiresAt` (EA-006).

## 7. طوبولوجيا النشر

- خادم واحد يشغّل `deploy/compose.yml` بأربع خدمات: `db` (postgres:16-alpine)، `app` (صورة تُبنى من `deploy/Dockerfile`)، `caddy` (المنافذ 80 و443)، و`backup` (restic مثبَّت بالبصمة). القاعدة والتطبيق بلا منافذ مكشوفة.
- `deploy/update.sh` تشغّله وحدة systemd كل دقيقتين: يجلب الفرع المتتبَّع، يوسم `masar-app:latest` باسم `previous`، يأخذ نسخة قبل الترحيل إن كان restic مضبوطًا، ثم `git reset --hard` و`up -d --build` وفحص صحة حتى 60 ثانية.
- `deploy/start.sh` داخل الحاوية: `migrate deploy`، ثم `blog:import`، ثم البذرة إن كان `SEED_DEMO_DATA=yes`، ثم `next start`.
- مؤقتات المطابقة وانتهاء الطلبات موجودة كوحدات في `deploy/payments/systemd/` بلا مثبّت.
- بيئة المختبر `deploy/lab` على المضيف نفسه وتتصل بـCaddy الإنتاج (EA-066).
- CI في `.github/workflows/ci.yml` يعمل على `main` و`claude/**` وطلبات الدمج فقط.

الحال الحية بحسب تحقق قائد التدقيق: الإنتاج على `732c7e6` (رأس `preview-v2`)، والإيداعات العشرة الأحدث غير منشورة.

```mermaid
flowchart TB
  gh["GitHub: فرع الإنتاج"]
  ci["CI: main و claude/** وطلبات الدمج"]
  subgraph host["خادم واحد"]
    timer["masar-update.timer كل دقيقتين"]
    update["deploy/update.sh"]
    subgraph compose["docker compose: masar"]
      caddy["caddy :80/:443"]
      app["app: start.sh ثم next start"]
      dbs[("db: postgres 16")]
      backup["backup: restic"]
    end
    lab["deploy/lab: بيئة المراجعة"]
  end
  visitors["mastersway.co و start.mastersway.co"]

  gh -. "لا بوابة CI على فرع الإنتاج (EA-033)" .-> update
  ci -.-> gh
  timer --> update
  update -->|"up -d --build"| app
  visitors --> caddy --> app --> dbs
  backup --> dbs
  lab -. "يشارك Caddy والمضيف (EA-066)" .-> caddy
```

## 8. الملاحظات المعمارية والحالة المستهدفة

| البند                  | الحال الفعلية                                                                 | الحالة المستهدفة                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| EA-007، EA-056         | «الإنتاج» يُعرَّف بعلم الفهرسة، ومتغيرات حساسة تُقرأ من `process.env` مباشرة. | علم معاينة صريح في `parseEnv` يفشل مغلقًا، وكل متغير يمر عبر `getEnv()` مع فشل عند الإقلاع.                   |
| EA-001، EA-013         | منطق تسوية المحفظة في طبقة `apps/web` بدلالة معاملة خاطئة.                    | عملية واحدة في `packages/db` تقفل الطلب ثم تخصم، وتستعمل `abort` عند الرفض، وترفض عند وجود محاولة حيّة.       |
| EA-002، EA-003، EA-012 | BNPL مسار تسوية ثانٍ خارج محرك الدفع.                                         | محوّلان خلف منفذ المزوّد نفسه مع `payment_attempts` والمطابقة والحوادث؛ وإلى ذلك الحين يبقيان مطفأين.         |
| EA-015، EA-017         | شحن المحفظة والتسليم الرقمي خارج المهام الدورية المثبَّتة.                    | كل مسار مالي له مطابقة دورية مثبَّتة بسكربت ونبضة مراقَبة.                                                    |
| EA-009                 | هوية الشريك كوكي بلا حالة بمفتاح احتياطي.                                     | سر إلزامي، انتهاء موقَّع أو جلسة في القاعدة، وفحص `active` في كل طلب.                                         |
| EA-021، EA-051، EA-077 | مضيفان يخدّمان المحتوى نفسه، وعودة الدفع على `SITE_URL`.                      | أصل قانوني واحد ليلا ستارت، قائمة مسارات مسموحة لكل مضيف، تحويل 301 للباقي، وrobots وsitemap بحسب المضيف.     |
| EA-052                 | سياسات الترويسات مرتبطة بالمستند الأول.                                       | تحميل كامل عند عبور حد `/online`، أو سياسة موحّدة.                                                            |
| EA-053                 | catch-all واحدة لـ13 شاشة مع حماية بتفرّع يدوي.                               | مجموعتا مسارات `(public)` و`(member)` بتخطيط حارس، و`error.tsx` و`loading.tsx`، وCSS Modules.                 |
| EA-054                 | الصفحة العامة تقرأ جدول المسودات.                                             | المحتوى العام يمر بدورة النشر (مراجعة، إصدار، رجوع).                                                          |
| EA-020                 | استعلامات الأهلية تكرر شرط الحالة يدويًا.                                     | مصدر واحد: `DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES` و`isDigitalEnrollmentActive` من `@masar/domain`.        |
| EA-050                 | بيانات نموذجية بديلة عند خلو الجدول أو الخطأ.                                 | حالة فارغة وتسجيل الخطأ.                                                                                      |
| EA-055، EA-057         | نصوص في الكود، معاملات بلا Zod، ثوابت مكررة.                                  | قواميس، مخطط Zod لكل إجراء، ودوال مشتركة.                                                                     |
| EA-058، EA-083         | `force-dynamic` للموقع العام كله، و`revalidatePath` بمسارات لا تطابق.         | تخزين المحتوى المنشور بوسوم تُبطَل عند النشر، بعد توحيد المسارات وقراءة وثائق Next.js المحلية.                |
| EA-019، EA-032، EA-034 | الترحيل داخل الإقلاع، والنشر بلا سجل إصدار منشور ولا تراجع آلي.               | ترحيل في خطوة منفصلة قبل الاستبدال، صور موسومة بالـSHA، `deployed.sha`، نسخة إلزامية قبل الترحيل، وتراجع آلي. |
| EA-033، EA-068         | النشر الآلي بلا بوابة CI، وCI لا يبني الصورة.                                 | الخادم يسحب وسمًا أو فرع إصدار لا يتقدم إلا بعد CI أخضر يشمل بناء الصورة و`docker compose config`.            |
| EA-066، EA-067         | المختبر على مضيف الإنتاج ولا يختبر `migrate deploy`.                          | مضيف منفصل (أو وكيل مستقل وحدود موارد)، وbaseline لـPrisma في المختبر.                                        |
| EA-084                 | الوثائق متأخرة عن الكود.                                                      | تحديث `docs/ARCHITECTURE.md` و`docs/PAYMENTS.md` و`docs/DEPLOYMENT.md` بعد تأكيد المالك.                      |

## 9. ترتيب التنفيذ المقترح معماريًا

1. فحوص المالك على الخادم (قرار 15 في السجل الرئيسي)، وإبقاء مفاتيح BNPL مطفأة.
2. إعادة الأساس إلى الأخضر (EA-031، EA-018) حتى تعمل CI، ثم إضافة اختبارات التكامل للمسارات المالية (EA-036) قبل تعديلها.
3. EA-001 وEA-013 وEA-015، ثم EA-007.
4. EA-010، EA-011، EA-020، ثم EA-008 وEA-009 وEA-044.
5. مسار النشر: EA-019، EA-032، EA-033، EA-034.
6. البنود التي تنتظر قرار المالك: EA-006، EA-021، وBNPL (EA-002، EA-003، EA-012).
7. الباقي.

## 10. ما لم يُتحقق منه

- لم يُشغَّل بناء ولا خادم. سلوك CSP والتنقل الناعم (EA-052) وTTFB (EA-058) غير مقاسين.
- قيم `SITE_URL` و`YALLA_START_DOMAIN` و`NEXT_PUBLIC_SITE_URL` على الخادم الحي غير معروفة.
- أثر قراءة جدول المسودات على عدّ مسودات المحتوى العام ونشره (EA-054).
