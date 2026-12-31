import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * تغطية ما هو خارج اللوحة (مكمّل `admin/guard-coverage.test.ts`): كل Server Action نقطة HTTP عامة، فكل إجراء
 * مصدَّر مسجَّل هنا بحارسه، أو في قائمة العامة بسببه. إجراء جديد بلا سطر هنا يُسقط الاختبار. الفحص على شجرة
 * الصياغة: الاستدعاء داخل الإجراء أو في دالة محلية يستدعيها، لا ذكره في تعليق.
 * الحد: يثبت وجود الاستدعاء لا ترتيبه ولا استعمال نتيجته؛ ذلك لاختبارات السلوك.
 */
const SRC = fileURLToPath(new URL("..", import.meta.url));
const ADMIN_ACTIONS = "server/admin/actions/";

/** ملف ← إجراء ← الاستدعاءات التي يجب أن تظهر كلها. */
const GUARDS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  "server/account/actions.ts": {
    verifyMemberOtpAction: ["verifyCustomerOtpChallenge"],
    lookupMemberAction: ["previewShortcutsAllowed"],
    signOutMemberAction: ["revokeCustomerSessionCookie"],
  },
  "server/cart/actions.ts": {
    addToCart: ["requireCheckout", "allowCartAction"],
    removeFromCart: ["requireCheckout", "allowCartAction"],
  },
  "server/checkout/actions.ts": {
    submitCheckout: ["requireCheckout", "allowSubmitFromIp", "allowSubmitForMobile"],
  },
  // الحد المشترك والتحقق من الشكل داخل الدالتين (القرار 185)
  "server/complaints/actions.ts": {
    submitComplaintAction: ["requireComplaints", "receiveComplaint"],
    trackComplaintAction: ["requireComplaints", "trackComplaint"],
  },
  // الحد المشترك (`reserveLeadAddress`) والتحقق من الشكل داخل دالتي الحفظ (القرار 162)
  "server/leads/actions.ts": {
    requestTrialPassAction: ["captureTrialLead"],
    saveContactLeadAction: ["captureContactLead"],
  },
  "server/online/after-sales-actions.ts": {
    saveRppgScanAction: ["patchTrainingMeta"],
    syncShoppingCheckedAction: ["patchMealsMeta"],
    submitNpsFeedbackAction: ["patchAccountMeta"],
  },
  "server/online/auth-actions.ts": {
    sendSignIn: ["onlineEnabled", "allowSignInLink"],
    activate: ["onlineEnabled", "allowSignInClaim", "openLink"],
    enterAfterPayment: ["onlineEnabled", "readPurchase", "purchaseCanEnter"],
    openOtherEnrollment: ["onlineEnabled", "switchEnrollment"],
    signOut: ["onlineEnabled", "clearSession"],
  },
  "server/online/engagement-actions.ts": {
    adjustHydrationAction: ["requireEnrollment"],
    updateHydrationAction: ["requireEnrollment"],
    submitCoachQuestionAction: ["requireEnrollment"],
  },
  "server/online/freeze-actions.ts": {
    startFreezeAction: ["requireMember"],
    resumeFreezeAction: ["requireMember"],
    closeLegacyFreezeAction: ["patchAccountMeta"],
  },
  "server/online/portal-actions.ts": {
    applyAnswers: ["requireEnrollment"],
    activityAction: ["requireTrainingPortal"],
    recordWeight: ["requireEnrollment"],
    updateReminder: ["requireMember"],
    updatePersonalProfile: ["requireMember"],
    eraseProfile: ["requireMember"],
  },
  "server/online/purchase-actions.ts": {
    buyOnline: ["onlineSalesOpen", "allowSubmitFromIp", "allowSubmitForMobile"],
    startOnlinePayment: ["onlineSalesOpen", "allowPaymentStart", "readPurchase"],
    settlePreview: ["onlinePreview", "allowSubmitFromIp", "readPurchase"],
    enterPreview: ["onlinePreview", "readPurchase", "purchaseCanEnter"],
  },
  "server/online/scan-actions.ts": {
    saveBodyScanAction: ["patchTrainingMeta"],
    saveFormScanAction: ["patchTrainingMeta"],
  },
  "server/online/survey-actions.ts": { saveSurveyStage: ["requireEnrollment"] },
  // التجربة المجانية (القرار 184): `requireTrial` وأخواتها تقرأ الإعداد المنشور والجلسة
  "server/online/trial/actions.ts": {
    requestTrial: ["trialTerms", "allowTrialLink"],
    openTrial: ["trialTerms", "allowSignInClaim", "openTrialLink"],
    saveTrialSurvey: ["requireOpenTrial"],
    applyTrialAnswers: ["requireOpenTrial"],
    trialActivity: ["requireTrialTraining"],
    saveTrialSet: ["requireTrialTraining"],
    eraseTrial: ["requireTrial"],
    stopTrialOffers: ["requireTrial"],
    leaveTrial: ["requireTrial"],
  },
  "server/online/twin-actions.ts": {
    recordReadinessAction: ["requireTrainingPortal"],
    logWorkoutSetInstantAction: ["readTrainingPortal"],
    logWorkoutSetAction: ["requireTrainingPortal"],
  },
  "server/partner/actions.ts": {
    loadPartnerPortalData: ["readPartnerSessionCookie"],
    // الحد المشترك (`reservePartnerPinAttempt`) وفحص الرمز داخل `identifyPartner` (القرار 147)
    signInPartnerAction: ["identifyPartner"],
    signOutPartnerAction: ["endPartnerSession"],
    verifyPartnerVoucherAction: ["readPartnerSessionCookie"],
  },
  "server/payments/actions.ts": {
    payOrder: ["requireCheckout", "isPublicToken", "allowOrderPaymentStart"],
    payInstallment: ["requireCheckout", "isPublicToken", "allowOrderPaymentStart"],
    completeDemoPayment: ["requireCheckout", "requireDemoPayments", "allowPaymentStart"],
  },
  "server/services/booking-actions.ts": {
    bookSlotAction: ["requireServices", "allowServiceBooking", "serviceAccess"],
  },
  "server/store/actions.ts": { claimStorePerkAction: ["readCustomerSession"] },
  "server/wallet/actions.ts": {
    createWalletTopupAction: ["readAuthenticatedCustomer"],
    payOrderWithWalletAction: ["readAuthenticatedCustomer"],
  },
};

/** كتّاب ملف المشترك: الحارس داخلهم، والطلب من الجلسة لا من المدخل. */
const GUARDED_WRITERS: Readonly<Record<string, readonly string[]>> = {
  patchTrainingMeta: ["currentEnrollment", "isProgramOpen"],
  patchMealsMeta: ["currentEnrollment", "isProgramOpen"],
  patchAccountMeta: ["currentEnrollment"],
};

/** إجراءات عامة بلا هوية، والسبب. */
const PUBLIC_ACTIONS: Readonly<Record<string, string>> = {
  "server/account/actions.ts#requestMemberOtpAction": "طلب رمز الدخول نفسه؛ التهدئة في طبقة OTP",
  "server/tracking/click-ids-action.ts#captureClickIdsAction":
    "يكتب كوكي قياس في متصفح صاحب الطلب وحده",
};

/** مسارات HTTP خارج اللوحة. اللوحة يفحصها `guard-coverage`. */
const ROUTES: Readonly<Record<string, string>> = {
  "app/[locale]/blog/feed.xml/route.ts": "قراءة عامة",
  "app/api/catalog/route.ts": "قراءة عامة لأسعار معروضة",
  "app/api/health/route.ts": "قراءة عامة",
  "app/api/media/[hash]/[file]/route.ts": "قراءة عامة لصور منشورة",
  "app/api/payments/webhooks/[provider]/route.ts": "مصادقة المزوّد داخل handleWebhook",
  "app/llms.txt/route.ts": "قراءة عامة",
  "app/sitemap.xml/route.ts": "قراءة عامة",
  "app/sitemaps/[file]/route.ts": "قراءة عامة",
};

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

function parse(file: string): ts.SourceFile {
  const text = readFileSync(join(SRC, file), "utf8");
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

/** توجيهات رأس الملف: `"use server"` قد يسبقه توجيه آخر. */
function isActionModule(source: ts.SourceFile): boolean {
  const end = source.statements.findIndex(
    (node) => !(ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)),
  );
  return source.statements.slice(0, end === -1 ? undefined : end).some(isUseServer);
}

function isUseServer(node: ts.Node): boolean {
  return (
    ts.isExpressionStatement(node) &&
    ts.isStringLiteral(node.expression) &&
    node.expression.text === "use server"
  );
}

function hasInlineAction(node: ts.Node): boolean {
  if (ts.isBlock(node) && node.statements.some(isUseServer)) return true;
  return ts.forEachChild(node, (child) => hasInlineAction(child) || undefined) ?? false;
}

function isExported(node: ts.Statement): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node)?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword) ?? false)
  );
}

function isTypeOnly(node: ts.Statement): boolean {
  return ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node);
}

/** أسماء ما يصدّره الملف. كل تصدير لا يُقرأ حارسه من تعريفه يعود بنصه، فلا يطابق سطرًا مسجَّلًا. */
function exportedNames(source: ts.SourceFile): string[] {
  return source.statements.flatMap((node) => {
    if (ts.isExportAssignment(node)) return [node.getText()];
    if (ts.isExportDeclaration(node)) return node.isTypeOnly ? [] : [node.getText()];
    if (isTypeOnly(node) || !isExported(node)) return [];
    return [ts.isFunctionDeclaration(node) && node.name ? node.name.text : node.getText()];
  });
}

function directCalls(root: ts.Node): Set<string> {
  const calls = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      calls.add(node.expression.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return calls;
}

/** ما يستدعيه الإجراء مباشرة أو عبر دوال ملفه. */
function reachableCalls(source: ts.SourceFile, action: string): Set<string> {
  const local = new Map(
    source.statements
      .filter(ts.isFunctionDeclaration)
      .map((node) => [node.name?.text ?? "", directCalls(node)] as const),
  );
  const seen = new Set<string>();
  const queue = [action];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    for (const call of local.get(name) ?? []) {
      if (!seen.has(call)) {
        seen.add(call);
        queue.push(call);
      }
    }
  }
  return seen;
}

const sources = filesUnder(SRC)
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => relative(SRC, path).replaceAll("\\", "/"));
const mentionsUseServer = sources.filter((file) =>
  /["']use server["']/.test(readFileSync(join(SRC, file), "utf8")),
);
const actionFiles = mentionsUseServer.filter(
  (file) => !file.startsWith(ADMIN_ACTIONS) && isActionModule(parse(file)),
);

describe("إجراءات الخادم خارج اللوحة", () => {
  it("كل ملف إجراءات مسجَّل بحرّاسه أو كل ما فيه عام معلَن", () => {
    const publicFiles = Object.keys(PUBLIC_ACTIONS).map((id) => id.split("#")[0] ?? "");
    const known = new Set([...Object.keys(GUARDS), ...publicFiles]);
    expect([...actionFiles].sort()).toEqual([...known].sort());
  });

  it("لا «use server» داخل دالة: إجراء كهذا يفلت من الفحصين", () => {
    const inline = mentionsUseServer.filter((file) => hasInlineAction(parse(file)));
    expect(inline).toEqual([]);
  });

  it.each(actionFiles)("%s", (file) => {
    const source = parse(file);
    const names = exportedNames(source);
    const guards = GUARDS[file] ?? {};
    const declaredPublic = names.filter((name) => `${file}#${name}` in PUBLIC_ACTIONS);
    expect([...names].sort()).toEqual([...Object.keys(guards), ...declaredPublic].sort());
    for (const [action, required] of Object.entries(guards)) {
      const calls = reachableCalls(source, action);
      expect(
        required.filter((guard) => !calls.has(guard)),
        `${action}: حرّاس مفقودة`,
      ).toEqual([]);
    }
  });
});

describe("فحص التصدير نفسه (ملفات مصطنعة)", () => {
  const fixture = (text: string) =>
    ts.createSourceFile("fixture.ts", text, ts.ScriptTarget.Latest, true);

  it.each([
    "export { openAnyone };",
    "export { openAnyone as guarded };",
    'export { openAnyone } from "./other";',
    'export * from "./other";',
    "export default openAnyone;",
    "export const openAnyone = async () => {};",
    "export default async function () {}",
  ])("تصدير لا يطابق سطرًا مسجَّلًا: %s", (text) => {
    expect(
      exportedNames(fixture(`"use server";\nasync function openAnyone() {}\n${text}`)),
    ).toEqual([text]);
  });

  it("دالة مصدَّرة باسمها، والأنواع لا تُعد", () => {
    const text = "export async function known() {}\nexport interface A {}\nexport type { B };";
    expect(exportedNames(fixture(text))).toEqual(["known"]);
  });

  it("«use server» بعد توجيه آخر ملف إجراءات، وبعد أول كود ليس كذلك", () => {
    expect(isActionModule(fixture('"use strict";\n"use server";\nexport {};'))).toBe(true);
    expect(isActionModule(fixture('const a = 1;\n"use server";'))).toBe(false);
  });
});

describe("كتّاب ملف المشترك يقرؤون الجلسة بأنفسهم", () => {
  it.each(Object.entries(GUARDED_WRITERS))("%s", (writer, required) => {
    const calls = reachableCalls(parse("server/online/profile-writer.ts"), writer);
    expect(required.filter((guard) => !calls.has(guard))).toEqual([]);
  });
});

describe("مسارات HTTP خارج اللوحة", () => {
  const routes = sources.filter(
    (file) => file.endsWith("/route.ts") && !file.startsWith("app/admin/"),
  );

  it("كل مسار مسجَّل بسببه", () => {
    expect([...routes].sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("المسار الوحيد الذي يقبل الكتابة هو إشعارات الدفع", () => {
    const writers = routes.filter((file) =>
      parse(file).statements.some(
        (node) =>
          isExported(node) &&
          /\b(POST|PUT|PATCH|DELETE)\b/.test(node.getText().split("{")[0] ?? ""),
      ),
    );
    expect(writers).toEqual(["app/api/payments/webhooks/[provider]/route.ts"]);
  });
});
