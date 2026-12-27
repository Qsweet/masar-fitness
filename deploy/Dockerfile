# صورة الموقع للمعاينة والإنتاج. السياق: جذر المستودع (docker compose يمرره).
FROM node:22-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable

WORKDIR /app

# الاعتماديات أولًا لتُخزَّن الطبقة ما دام ملف القفل لم يتغير
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/prisma.config.ts packages/db/
COPY packages/db/prisma packages/db/prisma
COPY packages/domain/package.json packages/domain/
COPY packages/payments/package.json packages/payments/
COPY packages/tracking/package.json packages/tracking/
RUN pnpm install --frozen-lockfile

COPY . .
# البناء لا يحتاج أسرارًا (الإعداد يُتحقق منه عند الإقلاع)
RUN pnpm --filter @masar/db generate && pnpm build

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION \
    NODE_ENV=production \
    PORT=3000

# مجلد مكتبة الصور مملوك لـnode قبل التبديل إليه: الوحدة المسمّاة تأخذ مالكه عند أول تركيب
RUN mkdir -p /var/lib/masar/media && chown node:node /var/lib/masar/media

# البناء بـroot والتشغيل بـnode: بلا هذا لا تُحفظ الصور المصغّرة فيُعاد ترميز كل صورة في كل طلب
RUN mkdir -p apps/web/.next/cache/images && chown node:node apps/web/.next/cache/images

USER node
EXPOSE 3000
CMD ["sh", "deploy/start.sh"]
