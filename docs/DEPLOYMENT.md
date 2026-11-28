# النشر

**الحالة:** حزمة معاينة جاهزة ومختبرة محليًا (`deploy/`)، بانتظار تشغيل `bootstrap.sh` على خادم المالك. لا نشر إنتاج.

## قواعد لا استثناء فيها

- لا نشر للإنتاج ولا نقل نطاق دون أمر صريح من المالك.
- `mmastersway.com` لا يُمس حتى يأمر المالك بالنقل.
- الأسرار في أسرار GitHub ومتغيرات بيئة الخادم فقط. لا كلمة مرور خادم في المحادثة ولا في git.
- بيئة الاختبار والإنتاج معزولتان: قاعدتان ومفاتيح دفع مختلفة.

## متغيرات البيئة

| المتغير                                                                          | الغرض                                                     | ملاحظة                                                                                                                                                                                      |
| -------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                   | اتصال PostgreSQL                                          | سر                                                                                                                                                                                          |
| `SITE_URL`                                                                       | الرابط العام                                              | https إلزامي في الإنتاج (يرفضه الإقلاع غير ذلك)                                                                                                                                             |
| `SITE_INDEXABLE`                                                                 | فتح الفهرسة                                               | `true` على النطاق الرسمي فقط وبأمر المالك؛ غيابه = مغلق                                                                                                                                     |
| `INDEXNOW_KEY`                                                                   | مفتاح IndexNow (إشعار Bing وYandex وغيرهما بالتغييرات)    | 8–128 محرفًا من الحروف والأرقام والشرطة (`openssl rand -hex 16`). يُكتب في `deploy/.env` على الخادم لا في git. بلا قيمة أو والفهرسة مغلقة: لا ملف مفتاح ولا إشعار. صيغة مرفوضة ترفض الإقلاع |
| `GOOGLE_SITE_VERIFICATION`، `BING_SITE_VERIFICATION`، `YANDEX_SITE_VERIFICATION` | رموز التحقق من ملكية الموقع (الرمز وحده، لا الوسم كاملًا) | اختيارية، وتُكتب وسمًا في الرئيسية وحدها والفهرسة مفتوحة فقط. الطريقة المعتمدة سجل DNS (قسم «محركات البحث» أدناه)، وهذه احتياط                                                              |
| `APP_VERSION`                                                                    | الإصدار الظاهر في `/api/health`                           | يضبطه النشر                                                                                                                                                                                 |
| `CHECKOUT_ENABLED`                                                               | فتح الشراء                                                | مغلق افتراضيًا. على رابط عام مرفوض إلا بإذن صريح `PAYMENTS_PUBLIC_SANDBOX=yes` مع Moyasar التجريبي وفهرسة مغلقة (القرار 54، بانتظار المالك)                                                 |
| `ADMIN_SECRET_KEY`                                                               | فتح لوحة التحكم `/admin` وتشفير سر التحقق بخطوتين         | سر. 32 بايتًا base64. غيابه = اللوحة مغلقة (404)؛ قيمة ناقصة أو قصيرة ترفض الإقلاع. يولَّد على الخادم فقط (قسم «لوحة التحكم»)                                                               |
| `PAYMENTS_*`، `MOYASAR_*`                                                        | الدفع الإلكتروني                                          | اختيارية كلها وأسرار؛ الأسماء وخطوات الربط في `PAYMENTS.md` §9–§10. تُكتب في `deploy/.env` على الخادم فقط                                                                                   |
| `MEDIA_DIR`                                                                      | مجلد الصور المرفوعة (`ADMIN_A3_SLIDER.md` §6.4)           | مسار مطلق (يرفض الإقلاع غيره). في الحاوية `/var/lib/masar/media` على وحدة `media-data`، مكتوب في `compose.yml` لا في `.env`                                                                 |
| `MEDIA_UPLOADS`                                                                  | فتح رفع الصور من اللوحة                                   | `yes` حرفيًا، ويشترط `MEDIA_DIR`. غيابه = الرفع مطفأ (المكتبة تعرض ما رُفع، والخدمة تعمل)                                                                                                   |
| `BACKUP_CONFIGURED`                                                              | إعلان يدوي قديم بوجود نسخة احتياطية                       | لا يُعمل به إلا ما دام سجل النسخ الآلي فارغًا (`BACKUP.md` §9). بعد أول تجربة استرجاع ناجحة لا حاجة إليه                                                                                    |
| `BACKUP_STATUS_DIR`                                                              | مجلد سجل النسخ الآلي الذي يقرؤه الموقع                    | مسار مطلق. في الحاوية `/var/lib/masar/backup` على وحدة `backup-status` للقراءة فقط، مكتوب في `compose.yml` لا في `.env`                                                                     |
| `RESTIC_*`، `AWS_*`، `BACKUP_PING_URL`                                           | النسخ الاحتياطي المشفر خارج الخادم                        | أسرار (عدا المستودع والمنطقة). أسماء restic الرسمية؛ الخطوات في `BACKUP.md` §7–§8، ومثالها بلا قيم في `deploy/.env.example`                                                                 |

## قيود معروفة للتشغيل

- الخادم يُربط بـ`127.0.0.1` خلف خادم عكسي يتولى TLS. توجيه اللغات مصمَّم ومختبَر على هذا الربط (القرار 8).
- `/api/health` يرجع 200 والإصدار إن كانت القاعدة تجيب، و503 إن لم تجب: يُستعمل لفحص ما بعد النشر والمراقبة.
- الترحيلات تُطبَّق بـ`pnpm db:migrate` قبل تشغيل الإصدار الجديد.

## المهام المجدولة (إلزامية مع الدفع، غير مثبَّتة بعد)

**مهمة المطابقة إلزامية متى ضُبط مزوّد دفع.** الإشعار يُرد عليه 2xx ثم يُعالَج بعد الرد؛ إن أُعيد تشغيل العملية في تلك اللحظة، أو لم يصل الإشعار، أو لم يعد العميل، فالمطابقة وحدها تحسم المحاولة. بلاها تبقى المحاولة حيّة وطلبها محجوزًا، ولا يُفعَّل اشتراك دُفع ثمنه. ومعها `orders:expire` (القرار 41). كل سطر `payment.webhook_processed` في السجل يذكر نتيجة معالجة الإشعار (`synced` أو `busy` أو `skipped:…` أو `unknown_reference` أو `provider_error`).

مثال بمؤقت systemd (**غير مثبَّت**: يُنشأ على الخادم عند ربط المزوّد، والمسار واسم الخدمة بحسب الحزمة):

```ini
# /etc/systemd/system/masar-payments-reconcile.service
[Unit]
Description=Masar payments reconcile
[Service]
Type=oneshot
ExecStart=/usr/bin/docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app pnpm --filter @masar/payments payments:reconcile

# /etc/systemd/system/masar-payments-reconcile.timer
[Unit]
Description=Run payments reconcile every 2 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
```

ثم `systemctl enable --now masar-payments-reconcile.timer`، ومثله لـ`orders:expire` (`pnpm --filter @masar/db orders:expire`). الدورة تقفل نفسها فلا تتداخل دورتان، وتقرأ الإعداد من بيئة الحاوية نفسها. يُتحقق بعد التثبيت من `journalctl -u masar-payments-reconcile` أن السطر `Payments reconcile {…}` يظهر كل دورة.

## مرسِل تحويلات القياس (A5)

`ADMIN_A5_TRACKING.md` §4: الشراء المدفوع يُدرج في `tracking_outbox` داخل معاملة التسوية، والمرسِل يرسله إلى المنصات المفعّلة من اللوحة. **بلا منصة مفعّلة لها مفتاح لا شيء في الطابور**، فالمؤقت آمن قبل الإعداد. يقرأ `DATABASE_URL` و`ADMIN_SECRET_KEY` (لفك المفاتيح المشفّرة) و`SITE_URL` من بيئة الحاوية، ولا يطبع قيمة منها ولا حمولة. الوحدة (في `deploy/tracking/systemd/`، يثبّتها `deploy/tracking/install.sh` أدناه):

```ini
# /etc/systemd/system/masar-tracking-dispatch.service
[Unit]
Description=Masar tracking conversions dispatch
[Service]
Type=oneshot
ExecStart=/usr/bin/docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app pnpm --filter @masar/tracking tracking:dispatch

# /etc/systemd/system/masar-tracking-dispatch.timer
[Unit]
Description=Run tracking dispatch every minute
[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
```

ثم `systemctl enable --now masar-tracking-dispatch.timer`. كل دورة سطر `{"event":"tracking.dispatch","claimed":…,"sent":…,"retried":…,"dead":…,"skipped":…}` في `journalctl -u masar-tracking-dispatch`. مرسِلان معًا لا يأخذان السطر نفسه (`SKIP LOCKED` ومهلة حجز أطول من أسوأ زمن للدفعة مع رمز حجز، القرار 89-2). **تدوير `ADMIN_SECRET_KEY` يُبطل مفاتيح المنصات المحفوظة:** يعيد المالك إدخالها من «الربط والقياس»، وما في الطابور حتى ذلك يُسجَّل «المفتاح لا يُفك». `TRACKING_TRANSPORT=fake` لا يرسل شيئًا ولا يُقبل إلا على عنوان الجهاز (اختبارات المتصفح).

### تفريغ معرّفات القياس (القرار 90-6)

`ADMIN_A5_TRACKING.md` §7.1: كل يوم يفرّغ `order_tracking` لما أُنشئ طلبه قبل 90 يومًا (العنوان والوكيل ومعرّفات النقر وكوكيات المنصات ورابط الصفحة)، ويبقي الموافقة و`utm_*` وصفحة الهبوط. يقرأ `DATABASE_URL` وحده، ويطبع العدد وحده. دفعات 500 حتى 200 دفعة للتشغيل، والإعادة بلا أثر، فيُثبَّت مع المرسِل ولو لم تُفعَّل منصة:

```ini
# /etc/systemd/system/masar-tracking-purge.service
[Unit]
Description=Masar tracking data retention purge
[Service]
Type=oneshot
ExecStart=/usr/bin/docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app pnpm --filter @masar/tracking tracking:purge

# /etc/systemd/system/masar-tracking-purge.timer
[Unit]
Description=Run tracking retention purge daily
[Timer]
OnCalendar=*-*-* 03:17:00
Persistent=true
[Install]
WantedBy=timers.target
```

التثبيت (المرسِل والتفريغ معًا): الوحدات الأربع في `deploy/tracking/systemd/` (الأمثلة أعلاه للشرح)، والمثبّت ينسخها ويفعّل المؤقتين ويجرّب التفريغ مرة. تكراره آمن:

```bash
sudo bash /opt/masar/deploy/tracking/install.sh
```

كل تشغيل سطر `{"event":"tracking.purge","orders":…,"outbox":…}` في `journalctl -u masar-tracking-purge`.

## خادم المعاينة

| البند    | القيمة                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| الخادم   | Hostinger KVM 2 للمالك، `187.7.74.194`                                                                                           |
| الرابط   | `https://187-7-74-194.sslip.io` (اسم مجاني يشير إلى العنوان نفسه، فيعمل HTTPS بلا إعداد DNS). يُستبدل بنطاق فرعي للنادي متى توفر |
| ما يُعرض | الفرع `main`؛ يُحدَّث تلقائيًا خلال دقيقتين من كل دمج                                                                            |
| الفهرسة  | مغلقة (`SITE_INDEXABLE=false`)                                                                                                   |
| البيانات | تجريبية (`SEED_DEMO_DATA=yes`)، وشريط «نسخة معاينة» ظاهر                                                                         |

### المكوّنات (`deploy/`)

- `Dockerfile`: صورة الموقع من جذر المستودع. البناء بلا أسرار.
- `start.sh`: ترحيلات القاعدة ثم البذرة التجريبية (إن طُلبت صراحةً) ثم الموقع.
- `compose.yml`: PostgreSQL 16 والموقع وCaddy (شهادة Let's Encrypt تلقائية). الموقع والقاعدة بلا منافذ مكشوفة؛ Caddy وحده على 80 و443. ثلاث وحدات تخزين: `db-data` (القاعدة)، و`media-data` (الصور المرفوعة على `/var/lib/masar/media` في الموقع)، و`caddy-data` (الشهادات).
- `bootstrap.sh`: تجهيز الخادم مرة واحدة، وتكراره آمن.
- `update.sh` و`masar-update.timer`: كل دقيقتين يجلب الفرع، ويعيد البناء فقط إن تغيّر أو توقف الموقع. قفل يمنع تشغيلين متزامنين. ويتخطى دورته ما دام نسخ احتياطي أو استرجاع يعمل (قفل `/run/masar-backup.lock`)، فينشر في الدورة التالية.
- `backup/`: النسخ الاحتياطي المشفر خارج الخادم (`BACKUP.md`): `backup.sh` (تهيئة ونسخ وفحص)، و`restore.sh` (تجربة استرجاع جانبية، أو فوق الإنتاج بتأكيدين)، و`install.sh` ومؤقتا systemd. خدمة `backup` في `compose.yml` (صورة restic الرسمية مثبّتة بالبصمة) لا تعمل مع `up`، ووحدتا `backup-status` و`backup-cache`.

### الأسرار

لا شيء منها في git ولا في المحادثة:

- **كلمة مرور القاعدة** يولّدها `bootstrap.sh` على الخادم في `deploy/.env` (صلاحية 600).
- **الوصول إلى المستودع** بمفتاح نشر للقراءة فقط يُنشأ على الخادم، ويضيف المالك جزءه **العام** في إعدادات GitHub. النشر يسحب من الخادم، فلا يحتاج GitHub أي مفتاح للخادم.

### التشغيل الأول (المالك، مرة واحدة)

1. افتح طرفية الخادم من لوحة Hostinger (Browser terminal) كمستخدم root.
2. الصق السكربت كاملًا (من صفحة المعاينة، زر النسخ)، ثم شغّله.
3. يطبع مفتاحًا عامًا: أضفه في GitHub ← المستودع ← Settings ← Deploy keys، بلا صلاحية كتابة. السكربت ينتظر ويكمل وحده.
4. في النهاية يطبع رابط الموقع.

### لوحة التحكم (المالك، مرة واحدة على الخادم)

اللوحة مغلقة حتى تُنفَّذ الخطوتان. كل الأوامر في طرفية الخادم (Browser terminal في لوحة Hostinger) كمستخدم root، ولا شيء منها يُكتب في المحادثة.

**1. ولّد المفتاح واكتبه في `deploy/.env`** (سطر واحد؛ المفتاح لا يُطبع على الشاشة، وتكرار الأمر لا يغيّر مفتاحًا موجودًا):

```bash
grep -q '^ADMIN_SECRET_KEY=' /opt/masar/deploy/.env || printf '\nADMIN_SECRET_KEY=%s\n' "$(openssl rand -base64 32)" >> /opt/masar/deploy/.env
```

ثم أعد تشغيل الموقع ليقرأه:

```bash
/opt/masar/deploy/update.sh --force
```

**2. أنشئ حساب المالك** (تفاعلي: يسأل عن البريد والاسم وكلمة المرور من لوحة المفاتيح، وكلمة المرور لا تظهر أثناء الكتابة):

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec app pnpm admin:create-owner
```

ثم افتح `https://<النطاق>/admin/login`، وادخل بالبريد وكلمة المرور، وامسح رمز QR بتطبيق تحقق (Google Authenticator أو Microsoft Authenticator)، واحفظ رموز الاسترجاع العشرة خارج الجهاز. بقية الموظفين يضيفهم المالك من «الموظفون».

**عند الحاجة فقط** (بالصيغة نفسها، بتغيير آخر كلمة):

| الأمر                             | متى                                                                                     |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm admin:reset-owner-mfa`      | فقد المالك جواله ورموز الاسترجاع: تُمحى خطوته الثانية ويسجّلها من جديد عند دخوله التالي |
| `pnpm admin:reset-owner-password` | نسي المالك كلمة مروره: يكتب كلمة جديدة من لوحة مفاتيح الخادم، وتُلغى جلساته             |

**قواعد المفتاح:**

- نسخة احتياطية من `deploy/.env` خارج الخادم مع بقية الأسرار. ضياع المفتاح أو تغييره يبطل أسرار التحقق بخطوتين المخزَّنة: يدخل كل موظف برمز استرجاع أو يعيد المالك ضبطه (والمالك بـ`admin:reset-owner-mfa`). كلمات المرور لا تتأثر.
- حذف السطر وإعادة التشغيل يغلق اللوحة فورًا (404) دون مسّ البيانات.
- الأوامر الثلاثة ترفض العمل بلا طرفية حقيقية، فلا تُشغَّل من سكربت ولا تقبل كلمة مرور من وسيط أو متغير بيئة.

### رفع صور الشرائح (المالك، على خادم المعاينة)

الشريط تحت الواجهة يُدار من «المحتوى ← شريط الشرائح»، وصوره من «المحتوى ← الصور». الرفع مطفأ حتى يُكتب سطره. الصور على وحدة `media-data` في الخادم، وتدخل النسخة الاحتياطية الليلية مع القاعدة متى ثُبّتت (قسم «النسخ الاحتياطي» أدناه). اللوحة تعرض تنبيهًا أحمر ما دامت لا توجد نسخة ناجحة خلال 36 ساعة.

**1. افتح الرفع في `deploy/.env`** (السطر لا يتكرر إن وُجد):

```bash
grep -q '^MEDIA_UPLOADS=' /opt/masar/deploy/.env || printf '\nMEDIA_UPLOADS=yes\n' >> /opt/masar/deploy/.env
```

**2. أعد البناء والتشغيل** (الحاوية الجديدة تُنشئ الوحدة `media-data` مملوكة لمستخدم الموقع، والترحيل الجديد يُطبَّق عند الإقلاع):

```bash
/opt/masar/deploy/update.sh --force
```

**3. تحقّق:**

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec app sh -c 'echo "MEDIA_DIR=$MEDIA_DIR MEDIA_UPLOADS=$MEDIA_UPLOADS" && test -w "$MEDIA_DIR" && echo writable'
```

يُطبع `MEDIA_DIR=/var/lib/masar/media MEDIA_UPLOADS=yes` ثم `writable`. في اللوحة: «الصور» تعرض نموذج الرفع والتنبيه الأحمر.

**إغلاق الرفع:** احذف السطر من `deploy/.env` ثم `update.sh --force`؛ الصور المنشورة تبقى تُخدَّم. **لا تحذف الوحدة** (`docker volume rm masar_media-data`): فيها وحدها ملفات الصور، والقاعدة تشير إليها.

### عدّة إطلاق الشريط (المالك، مرة واحدة على الخادم)

خمس شرائح جاهزة بصور النادي المصممة ونصوص من الموقع نفسه (`SLIDER_KIT.md`). الأمر يضعها في **المسودة** ولا ينشر شيئًا. يشترط: الرفع مفتوح (القسم السابق)، وحساب المالك موجود (`admin:create-owner`)، والموقع محدَّث إلى نسخة فيها العدّة (`update.sh --force` إن لزم).

**1. شغّل الأمر** (آمن للتكرار: لا يكرر صورة ولا شريحة):

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec app pnpm slider:launch-kit
```

يطبع «أُضيفت إلى المسودة» لكل شريحة (أو «موجودة من قبل، لم تُكرر»)، ثم «تمّ». بلا رفع مفتوح يطبع «رفع الصور غير مفعّل…» ولا يغيّر شيئًا.

**2. عاين:** في اللوحة «المحتوى ← شريط الشرائح»: الشرائح الخمس بمصغّراتها. زر «عاين المسودة» يفتح الموقع كما سيراه الزائر (شريط المعاينة أعلاه)؛ جرّب الهاتف والحاسوب و`/en`. عدّل أي نص أو رتّب أو أخفِ شريحة من صفحتها كالمعتاد.

**3. انشر:** «المحتوى ← النشر ← انشر الآن». الشريط يظهر للزوار تحت الواجهة فورًا، والتراجع من «سجل الإصدارات» كأي نشر.

### النسخ الاحتياطي (المالك، مرة واحدة على الخادم)

نسخة يومية مشفرة للقاعدة والصور إلى Backblaze B2، بالتفصيل والأسباب في `BACKUP.md`. الخطوات مختصرة (كل خطوة بأمرها في `BACKUP.md` §8):

1. **حساب وحاوية ومفتاح في Backblaze** (§8.1): حاوية Private، وLifecycle «Keep only the last version of the file»، ومفتاح تطبيق مقيَّد بالحاوية Read and Write. انسخ `keyID` و`applicationKey` فورًا إلى مدير كلمات المرور.
2. **أسطر `deploy/.env`** (§8.2): سطر `printf` بقيم مؤقتة، وسطر يولّد `RESTIC_PASSWORD` على الخادم، ثم `nano` لكتابة المنطقة والحاوية والمفتاحين. احفظ `RESTIC_PASSWORD` في مدير كلمات المرور: **ضياعها = ضياع كل النسخ**.
3. **التهيئة وأول نسخة** (§8.3): `/opt/masar/deploy/backup/backup.sh init` ثم `/opt/masar/deploy/backup/backup.sh run`.
4. **المؤقتان** (§8.4): `/opt/masar/deploy/backup/install.sh`.
5. **تجربة الاسترجاع** (§8.5): `/opt/masar/deploy/backup/restore.sh` حتى سطر «نجح التحقق». تُعاد كل ثلاثة أشهر. بعد أول نجاح لا حاجة إلى `BACKUP_CONFIGURED`.
6. **التأكد** (§8.6): «نظرة عامة ← حالة النظام ← النسخ الاحتياطي» بالأخضر، و`systemctl list-timers 'masar-backup*'`.

أي قيمة تكتبها يدويًا وفيها `$` تُكتب بين تنصيص مفرد (`KEY='...'`). لا تُلصق أي قيمة من هذه في محادثة. الاسترجاع فوق الإنتاج (`restore.sh --production`) بأمر المالك وحده (§6.2).

### أوامر مفيدة على الخادم

```bash
systemctl list-timers masar-update.timer
```

```bash
journalctl -u masar-update.service -n 50
```

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env logs --tail 100 app
```

```bash
/opt/masar/deploy/update.sh --force
```

### الاختبار المحلي للحزمة

ملف `.env` تجريبي بجانب `compose.yml` (لا يُرفع): `DB_PASSWORD` أي قيمة، `SITE_HOST=:80`، `SITE_URL=http://localhost:8080`، `SEED_DEMO_DATA=yes`. ثم:

```bash
docker build -f deploy/Dockerfile -t masar-app:test .
```

```bash
cd deploy && docker compose -f compose.yml -f test.override.yml --env-file .env up -d --no-build
```

نتيجة الاختبار (2026-11-25): الحزمة كاملة خلف Caddy، الترحيلات والبذرة، الصفحات 200 و404 الصحيحة، `/api/health` سليم، الخطوط تُحمَّل، صفر أخطاء في المتصفح، والتعافي بعد إعادة تشغيل الموقع. قرارات `update.sh` الأربع مختبرة (أول تشغيل، لا تغيير، إيداع جديد، إجبار).

## مخطط (غير منفَّذ)

| البند             | الحالة                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| الاستضافة         | `[افتراض]` VPS (Hostinger KVM 2، Ubuntu 24.04). لم يُشترَ بعد؛ يلزم عند المرحلة 2 لرابط المعاينة |
| مكان البيانات     | ألمانيا = بيانات عملاء خارج المملكة: **يحتاج مراجعة قانونية قبل أول عميل حقيقي**                 |
| النشر             | GitHub Actions بمفتاح SSH في أسرار المستودع؛ صورة Docker (القرار 10)                             |
| TLS وشبكة التوزيع | تُحسم مع الخادم                                                                                  |
| النسخ الاحتياطي   | منفَّذ في الكود (`BACKUP.md`)، بانتظار تثبيت المالك على الخادم وأول تجربة استرجاع فعلية          |
| المراقبة          | Sentry + فحص دوري لـ`/api/health`                                                                |
| تدوير المفاتيح    | إجراء مكتوب قبل أول مفتاح دفع حي                                                                 |

## محركات البحث: التحقق والخرائط وIndexNow (بأمر المالك، يوم النقل)

كل ما في هذا القسم **مطفأ على المعاينة**: ما دام `SITE_INDEXABLE` ليس `true` فلا وسم تحقق ولا ملف مفتاح ولا إشعار، و`robots.txt` يمنع كل شيء، وكل رد يحمل `X-Robots-Tag: noindex` (القرارات 104–107). لا يُنفَّذ شيء منه قبل أمر المالك بالنقل، ولا يُضاف رابط المعاينة ملكيةً في أي أداة.

### ما يخدّمه الموقع

| الرابط                                                                   | المحتوى                                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `/sitemap.xml`                                                           | فهرس الخرائط                                                                          |
| `/sitemaps/pages.xml`، `/sitemaps/memberships.xml`، `/sitemaps/blog.xml` | خرائط الأقسام (قسم بلا روابط 404 ولا يُذكر في الفهرس؛ المدونة تظهر مع أول مقال منشور) |
| `/robots.txt`                                                            | سياسة الزحف، ويذكر الخريطة والفهرسة مفتوحة فقط                                        |
| `/<INDEXNOW_KEY>.txt`                                                    | ملف مفتاح IndexNow (والفهرسة مفتوحة والمفتاح مضبوط فقط؛ غير ذلك 404)                  |

### خطوات المالك بالترتيب

1. **Search Console، ملكية نطاق:** افتح https://search.google.com/search-console ← «إضافة موقع» ← النوع «نطاق» (Domain) ← اكتب النطاق الرسمي بلا `https://` ولا `www`. تعرض الأداة سجل **TXT** يبدأ بـ`google-site-verification=`. في لوحة DNS عند مزوّد النطاق أضف سجلًا: النوع `TXT`، الاسم/المضيف فارغ أو `@`، والقيمة النص المنسوخ كما هو. ارجع واضغط «تحقق»؛ الانتشار قد يأخذ من دقائق إلى يومين. **لا تحذف السجل بعدها**: حذفه يُسقط التحقق. (المصدر: https://support.google.com/webmasters/answer/9008080 ، قسم «DNS record»؛ ملكية النطاق لا تُتحقق إلا بسجل DNS.)
2. **(بديل لمن لا يصل إلى DNS) وسم HTML:** أنشئ ملكية «بادئة رابط» `https://<النطاق>/`، اختر «وسم HTML»، وانسخ قيمة `content` وحدها إلى `GOOGLE_SITE_VERIFICATION` في `deploy/.env`، ثم `sudo systemctl start masar-update.service`. الوسم يظهر في الرئيسية فقط.
3. **إرسال الخريطة:** في Search Console ← «الفهرسة» ← «خرائط الموقع» ← اكتب `sitemap.xml` ← «إرسال». الفهرس يجرّ أقسامه. راجع تقرير «الصفحات» بعد أيام.
4. **Bing Webmaster Tools:** افتح https://www.bing.com/webmasters ← سجّل الدخول ← «Import from Google Search Console» بحساب Google نفسه؛ الاستيراد يتحقق من الملكية وينقل الخرائط دون وسم. إن لم يتيسر الاستيراد: أضف الموقع يدويًا واختر طريقة الوسم، وانسخ قيمة `content` من وسم `msvalidate.01` إلى `BING_SITE_VERIFICATION`. ثم من «Sitemaps» تأكد أن `https://<النطاق>/sitemap.xml` مُدرج.
5. **IndexNow:** على الخادم ولّد مفتاحًا (`openssl rand -hex 16`) واكتبه في `deploy/.env`: ‏`INDEXNOW_KEY=<المفتاح>`، ثم `sudo systemctl start masar-update.service`. تحقق: `curl -s https://<النطاق>/<المفتاح>.txt` يطبع المفتاح وحده. بعدها يُرسل الموقع إشعارًا واحدًا بعد كل نشر محتوى أو تغيير في باقة منشورة، ويسجّل النتيجة (`indexnow.sent` أو `indexnow.rejected` أو `indexnow.unreachable` في `docker compose logs web`). Google لا يشارك في IndexNow: له الخريطة.
6. **اختياري، Yandex Webmaster:** يدعم IndexNow؛ رمزه في `YANDEX_SITE_VERIFICATION`.
7. **فحص بعد الفتح:** `curl -sI https://<النطاق>/ | grep -i x-robots-tag` لا يطبع شيئًا؛ و`curl -s https://<النطاق>/robots.txt` يبدأ بـ`Allow: /` ويسمّي الزواحف؛ واختبر صفحة باقة في https://search.google.com/test/rich-results (مقتطف المنتج ومسار التنقل).

### ما يجب التحقق منه على الخادم (لم يُختبر من بيئة التطوير)

- أن Caddy أو مزوّد الاستضافة لا يحجب وكلاء الذكاء الاصطناعي عند طبقة الشبكة: `curl -A "GPTBot" -sI https://<النطاق>/` (وكذلك `ClaudeBot` و`PerplexityBot` و`OAI-SearchBot`) يرجع 200. اختبار `e2e/indexable.spec.ts` يثبت ذلك على التطبيق وحده.
- أن الحاوية تصل إلى `api.indexnow.org` (طلب HTTPS صادر).

## نقل النطاق الرسمي (المرحلة 9، بأمر المالك)

1. خريطة تحويل 301 من روابط متجر سلة الحالية إلى الجديدة، مراجَعة قبل النقل.
2. تحويل DNS.
3. `SITE_INDEXABLE=true` والتحقق من غياب ترويسة `noindex`.
4. خطوات قسم «محركات البحث» أعلاه (التحقق، إرسال الخريطة، Bing، IndexNow)، ثم مراقبة أخطاء الزحف.
