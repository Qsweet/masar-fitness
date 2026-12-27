# مسار الأبطال — منصة البيع الإلكتروني

> اقرأ [سجل التسليم الهندسي](PROJECT_HANDOFF.md) قبل العمل. حدّثه مع كل دفعة كود أو بيانات أو تشغيل بالقرارات والملفات والاختبارات وحالة النشر والتراجع والخطوات المتبقية، دون أسرار أو بيانات شخصية.

موقع البيع المباشر (اشتراكات، برامج رقمية، حجز تقييم) والمدونة لنادي مسار الأبطال الرياضي في بريدة.
نظام الـCRM (مستودع `masterway-crm`) منفصل ويبقى نظام الموظفين والليدز والعمولات.
التفاصيل في `docs/`؛ هذا الملف للقواعد التي لا استثناء فيها.

## قواعد ثابتة

- **الردود والوثائق ورسائل الإيداع بالعربية.** الكود والمعرّفات بالإنجليزية.
- **لا نشر للإنتاج، ولا نقل نطاق، ولا حذف بيانات، ولا عملية لا رجعة فيها دون أمر صريح من المالك.**
- **mmastersway.com لا يُمس** (قراءة فقط) حتى يأمر المالك بالنقل.
- **الفهرسة مغلقة افتراضيًا** (`SITE_INDEXABLE`). لا تُفتح إلا على النطاق الرسمي وبأمر المالك.
- **لا أسرار في git ولا في المحادثة.** المفاتيح في متغيرات البيئة أو أسرار GitHub.
- **لا تخترع**: لا أسعار، لا قواعد عمل، لا مراجع علمية، لا واجهات مزوّدي دفع. غير المحسوم يُسأل عنه المالك.
- **لا ميزة وهمية ولا كود ميت ولا عنصر نائب متروك.**

## المال والدفع

- المبالغ **عدد صحيح بالهللة** عبر `money()` من `@masar/domain`. لا كسور عشرية في أي حساب مالي.
- كل حساب سعر على الخادم. لا سعر ولا مدة مكتوبة في مكوّن واجهة.
- لا تفعيل اشتراك من إعادة توجيه المتصفح: التفعيل بعد تحقق خادمي من المزوّد فقط، ومرة واحدة لكل طلب.
- لا بيانات بطاقات عندنا إطلاقًا. حقول المزوّد المستضافة فقط.
- قبل أي ربط دفع: اقرأ وثائق المزوّد الرسمية الحالية (`docs/PAYMENTS.md`).

## الكود

- `packages/domain`: منطق العمل، بلا إطار ولا قاعدة بيانات (يفرضه lint). كل منطق حرج يُختبر مستقلًا.
- `packages/db`: المخطط والترحيلات. كل تغيير بنية = ترحيل جديد؛ لا تعديل لترحيل مطبَّق.
- `apps/web/src/server`: كود الخادم فقط (`import "server-only"`). أخطاء العمل `DomainError`/`Result`، والواجهات تُغلَّف بـ`withErrorHandling`.
- TypeScript صارم. ممنوع `any`، وممنوع تعطيل lint أو فحص الأنواع لإخفاء خلل؛ أصلح السبب.
- دوال صغيرة (60 سطرًا)، ملفات صغيرة (300 سطر)، بلا أرقام سحرية.
- كل نص ظاهر للعميل من القواميس (`apps/web/src/i18n/dictionaries`)، والعربي هو المرجع.
- لا اعتمادية جديدة بلا حاجة مثبتة. تحقق من الإصدار المستقر والرخصة وسجّل القرار في `docs/DECISIONS.md`.
- Next.js هنا أحدث من معلوماتك: اقرأ `node_modules/next/dist/docs/` قبل استعمال أي اصطلاح.

## التحقق (قبل كل رفع، كلها يجب أن تنجح)

```bash
service postgresql start            # أو: docker compose up -d db
export DATABASE_URL=postgresql://masar:masar@127.0.0.1:5432/masar_test SITE_URL=http://127.0.0.1:3100
pnpm install --frozen-lockfile
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test
pnpm db:migrate && pnpm test:integration
SEED_DEMO_DATA=yes pnpm db:seed:demo   # بيانات تجريبية، لا تُشغَّل على قاعدة إنتاج أبدًا
pnpm build && pnpm e2e
```

- أضف اختبارًا لكل سلوك جديد. لا تُعلَن مرحلة منتهية بلا دليل تحقق مسجَّل في `docs/PROGRESS.md`.
- الواجهات تُراجع بلقطات حقيقية من Playwright بالمقاسات السبعة (`docs/TESTING.md`)، لا بقراءة الكود.
- إيداعات صغيرة قابلة للمراجعة. من يكتب الكود لا يراجعه: المراجعة المستقلة قبل كل دمج مهم.

## الوثائق

`PRODUCT_SPEC` · `ARCHITECTURE` · `DESIGN_SYSTEM` · `USER_JOURNEYS` · `DATABASE_SCHEMA` · `PAYMENTS` · `SECURITY` · `ANALYTICS` · `TESTING` · `DEPLOYMENT` · `ROADMAP` · `DECISIONS` · `PROGRESS` — كلها في `docs/`.
حدّث `PROGRESS.md` مع كل مرحلة، و`DECISIONS.md` مع كل قرار معماري.

## العمل المشترك مع Codex والمزامنة

قواعد المالك الدائمة لكل وكيل يعمل في هذا المستودع:

- **المزامنة أولًا:** `git fetch` قبل كل مهمة وقبل كل تعديل وقبل كل دفع، ومقارنة الفرع البعيد قبل البناء عليه.
- **الفروع:** لا دفع إلى `main` ولا إلى `preview-v2` إطلاقًا. فرع العمل يتفرع من `staging/isolated-databases`، وطلب الدمج إليه وحده.
- **لا دمج آلي ولا نشر:** الدمج والنشر بيد المالك. الدفع إلى GitHub ليس نشرًا.
- **لا قاعدة إنتاج، ولا مدفوعات حقيقية، ولا أسرار أو بيانات عملاء في الوثائق.**
- **لا `git reset --hard` ولا force-push** على أي فرع مشترك. التراجع بـ`git revert`.
- **لا تمحُ وثائق وكيل آخر ولا تُعد ترتيبها.** الإضافة في آخر الملف أو في قسم خاص بك.
- **حدّث `PROJECT_HANDOFF.md` مع كل دفعة:** سطر في جدول السجل، وما تغيّر في SQL والبيانات وAPI، والاختبارات، وحالة النشر، والمتبقي.
- **واجهة لوحة العضو منطقة Codex:** `apps/web/src/features/online` وملفات CSS الخاصة بها. لا تعدّلها إلا بتنسيق مسبق.
- **النطاق غير المملوك للمالك لا يُستعمل ولا يُكتب** في كود ولا وثيقة ولا إعداد. الروابط من `SITE_URL` وحده، والاختبار الحارس `apps/web/src/server/owned-domains.test.ts` يفرض ذلك.
- **مفردات الحالة** تُستعمل حرفيًا ولا يُدّعى أعلى مما ثبت بدليل: PLANNED / IN PROGRESS / IMPLEMENTED / TESTED / PUSHED TO GITHUB / DEPLOYED TO STAGING / VERIFIED ON STAGING / DEPLOYED TO PRODUCTION.

## توجيه النماذج واقتصاد التوكنات

القاعدة: أرخص نموذج قادر على المهمة، دون مساس بصحة المال والبيانات والأمن والاختبارات اللازمة.

**تأكيد المالك 2026-12-26:** «استعمل Fable 5.2 للمهام الحساسة والمعقدة فقط، والباقي على باقي النماذج حسب الأهمية». كل وكيل يُشغَّل بنموذج مسمّى صراحة ولا يرث نموذج الجلسة: fable لمراجعة وبناء الدفع والتسعير والعضوية والترحيلات والأمن وما تعقّد؛ opus لمنطق الخادم المهم غير المالي؛ sonnet للواجهات والشكل والاختبارات والمقالات؛ haiku للبحث والتوثيق.

- **الوكلاء** في `.claude/agents/` (15)، ولكل واحد نموذجه وجهده ونطاقه في ملفه:
  - haiku: `codebase-explorer` (بحث، قراءة فقط)، `doc-clerk` (توثيق آلي).
  - sonnet: `backend-engineer`، `frontend-engineer`، `qa-engineer`، `ux-engineer` (قراءة فقط)، `performance-engineer`، `devops-engineer`، `seo-analytics-engineer`.
  - opus: `software-architect`، `database-engineer`، `security-engineer`، `commerce-engineer`، `principal-reviewer` (قراءة فقط).
  - fable: `chief-architect` (قراءة فقط)، لما عجز عنه opus مرتين.
- **مراجعة مستقلة إلزامية** قبل دمج ما يمس: الدفع، تفعيل العضوية، الاسترداد، التسعير، الترحيلات، المصادقة، الصلاحيات، بيانات العملاء، عزل العلامتين. يراجعها `principal-reviewer` أو مختص غير الكاتب، بدليل يشغّله بنفسه. التغييرات الروتينية لا تحتاج مراجعة ثانية.
- **حدّ المراجعة (تأكيد المالك 2026-12-26: «التدقيق يكون على أمور حساسة جدًا وليس على كل شيء»):** شكل اللوحة والموقع، التسميات، التنسيق، المقالات العادية والتوثيق تُدمج بفحوص كاتبها وCI بلا مراجع مستقل. الاستثناء الوحيد خارج القائمة أعلاه: نص صحي أو نظامي يُنشر باسم النادي، وله قراءة حقائق واحدة. إعادة المراجعة بعد إصلاح تفحص الفرق فقط ولا تعيد تشغيل الحزم كلها. الجاهز يُنشر حين يجهز ولا ينتظر غيره.
- **التصعيد:** haiku ثم sonnet ثم opus ثم fable. يُتخطى مباشرة إلى الأعلى حين يفرضه الخطر. بعد محاولتين فاشلتين لسبب في الاستدلال أو التنفيذ يُصعَّد، لا لسبب بيئي أو صلاحيات ناقصة. المتابعة الروتينية تعود إلى الأرخص.
- **العدد:** المهمة التافهة تُنفَّذ مباشرة بلا وكيل. عدد العاملين بحسب حاجة العمل (تعديل المالك 2026-12-23: «استعمل المناسب لإكمال العمل بشكل احترافي»)، كل مسار مستقل في نسخة عمل معزولة. لا وكيل لمهمة تافهة، ولا وكيلان على الملفات نفسها إلا لمراجعة مستقلة. نطاق ضيق ومسارات ملفات ومعايير قبول، لا تاريخ المشروع.
- **السياق:** ابحث قبل قراءة ملف كبير، اقرأ المقاطع اللازمة فقط، أعد استعمال النتائج المثبتة، ولا تطبع ملفات كاملة ولا سجلات ناجحة. اختبارات مستهدفة أثناء العمل، وكاملة عند بوابات المراحل والإصدار.
- **الاستمرارية:** `docs/engineering/` (`PROJECT_STATUS.md` و`TASK_BACKLOG.md` و`HANDOVER.md` و`QUALITY_SCORECARD.md`) تُحدَّث تزايديًا ولا تُعاد كتابتها.
- **التقارير:** عربية موجزة (أقل من 150 كلمة للروتيني): المنجز، نتيجة التحقق، المخاطر الباقية، الخطوة التالية، والنموذج المستعمل إن أمكن التحقق منه.

## سجل المشروع إلزامي (أُضيف 2026-12-25 بطلب المالك)

طلب المالك: سجل دائم لكل ما بُني ولهندسة الكود، يقرؤه أي مبرمج أو وكيل ذكاء اصطناعي فيفهم كل شيء ويكمل بالأسلوب نفسه ويعرف كيف يسلّم العمل. لذلك:

- **الباب الوحيد:** [`docs/START_HERE.md`](docs/START_HERE.md) (الخريطة، مواضع الكود، الفروع، التشغيل، المسرد). و[`AGENTS.md`](AGENTS.md) مدخل الأدوات الأخرى.
- **طريقة العمل:** [`docs/engineering/WORKING_METHOD.md`](docs/engineering/WORKING_METHOD.md) (الدورة، المراجعة المستقلة، مفردات الدليل، قرارات المالك، النشر، التسليم والاستلام).
- **لا تُعدّ دفعة منتهية بلا سجلها:** سطر في جدول `PROJECT_HANDOFF.md`، ومدخل في `docs/PROGRESS.md`، وقرار مرقّم في `docs/DECISIONS.md` إن وُجد قرار، وتحديث `TASK_BACKLOG.md`، و`DATABASE_SCHEMA.md` عند تغيّر المخطط، و`OPERATIONS_JOBS.md` عند تغيّر مهمة.
- **كل جلسة تسلّم فرعًا تكتب مذكرة** في `docs/handover/`.
- **حين يتغير موضع شيء في الكود أو حدّ بين الحزم** تُحدَّث خريطة `START_HERE.md` وقسم الحالة في `docs/ARCHITECTURE.md`.

## Permanent Cost and Token Efficiency Policy

- Default to targeted implementation.
- Search before reading.
- Read only relevant file sections.
- Never scan the full repository unnecessarily.
- Never spawn agents without clear justification.
- Reuse existing project knowledge.
- Avoid duplicate analysis.
- Avoid verbose explanations.
- Avoid unnecessary documentation.
- Avoid speculative refactoring.
- Prefer minimal, reversible changes.
- Never print entire source files or large diffs.
- Run focused tests before comprehensive checks.
- Use existing dependencies whenever possible.
- Do not repeat successful operations.
- Keep final responses concise.
- Preserve SEO, payments, analytics and production stability.
- Never sacrifice correctness for token savings.
- Report only verified outcomes.

## Production Engineering & Token Efficiency

This is an existing production website: mastersway.co. These rules add to the policy above.

- Do not spawn subagents by default.
- Do not run parallel audits.
- Reuse existing components.
- Do not rewrite working architecture.
- Never modify unrelated functionality.

Always preserve:

- Existing SEO rankings and URL structure.
- Arabic RTL and English LTR.
- Brand identity and design system.
- Payment integrations.
- Analytics and attribution.
- CRM integrations.
- Database integrity.
- Existing user modifications.

Never deploy, push, or perform destructive operations without explicit authorization.

Standing authorization (المالك، 2026-12-28: «ابقي تفويض بالرفع والنشر دون انتظار»): push and deploy of the two sites are authorized under the conditions and exclusions in `docs/POLICIES_2027.md`. Destructive operations and the CRM still need approval each time.

Default final response: Arabic, maximum 120 words. Report changes, tests and remaining issues only.
