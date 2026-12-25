import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * تغطية الحارس (docs/ADMIN_DESIGN.md §4.7): كل صفحة وكل Server Action تحت اللوحة يبدأ بـ
 * `requireStaff(...)` أول سطر. الاستثناء الوحيد صفحة الدخول وإجراؤها، وأول سطر فيهما
 * `requireAdminOpen()`. الفحص على شجرة الصياغة لا على النص، فتعليق أو استدعاء لاحق لا يخدعه.
 */
const SRC = fileURLToPath(new URL("../..", import.meta.url));
const ADMIN_APP = join(SRC, "app/admin");
const ACTIONS = join(SRC, "server/admin/actions");
const LOGIN_EXCEPTIONS = ["app/admin/login/page.tsx", "server/admin/actions/login.ts"];
const PAGE_FILES = new Set(["page.tsx", "layout.tsx"]);
/** التخطيط الجذري للوحة لا يقرأ جلسة ولا بيانات: وسم html والخط فقط. */
const ROOT_LAYOUT = "app/admin/layout.tsx";

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
}

function hasModifier(node: ts.FunctionDeclaration, kind: ts.SyntaxKind): boolean {
  return node.modifiers?.some((modifier) => modifier.kind === kind) ?? false;
}

function exportedFunctions(source: ts.SourceFile): ts.FunctionDeclaration[] {
  return source.statements
    .filter(ts.isFunctionDeclaration)
    .filter((node) => hasModifier(node, ts.SyntaxKind.ExportKeyword));
}

/** اسم الدالة التي يستدعيها أول سطر في جسم الدالة (مع `await` أو إسناد)، أو null. */
function firstCall(declaration: ts.FunctionDeclaration): string | null {
  const first = declaration.body?.statements[0];
  if (first === undefined) {
    return null;
  }
  let call: string | null = null;
  const visit = (node: ts.Node): void => {
    if (call === null && ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      call = node.expression.text;
      return;
    }
    if (call === null) {
      ts.forEachChild(node, visit);
    }
  };
  visit(first);
  return call;
}

function name(path: string): string {
  return relative(SRC, path).replaceAll("\\", "/");
}

function expectedGuard(file: string): string {
  return LOGIN_EXCEPTIONS.includes(file) ? "requireAdminOpen" : "requireStaff";
}

const pages = filesUnder(ADMIN_APP).filter((path) =>
  PAGE_FILES.has(path.split(/[\\/]/).at(-1) ?? ""),
);
/** Route Handlers تحت اللوحة (المعاينة وما بعدها): كل دالة طريقة HTTP مصدَّرة تبدأ بالحارس. */
const routes = filesUnder(ADMIN_APP).filter((path) => path.split(/[\\/]/).at(-1) === "route.ts");
const actions = filesUnder(ACTIONS).filter(
  (path) => path.endsWith(".ts") && !path.endsWith(".test.ts"),
);

describe("كل صفحة تحت /admin تبدأ بالحارس", () => {
  it("الصفحات موجودة حيث يتوقعها الفحص", () => {
    expect(pages.map(name)).toEqual(expect.arrayContaining(["app/admin/login/page.tsx"]));
    expect(pages.length).toBeGreaterThan(10);
  });

  it.each(pages.map(name).filter((file) => file !== ROOT_LAYOUT))("%s", (file) => {
    const source = parse(join(SRC, file));
    const page = exportedFunctions(source).find((node) =>
      hasModifier(node, ts.SyntaxKind.DefaultKeyword),
    );
    expect(page, "تصدير افتراضي بدالة مسمّاة").toBeDefined();
    expect(page === undefined ? null : firstCall(page)).toBe(expectedGuard(file));
  });
});

describe("لا حد تحميل فوق صفحة محروسة", () => {
  it("لا loading.tsx تحت /admin: به يُرسَل 200 قبل أن يبلغ الحارس notFound (القرار 66)", () => {
    const loading = filesUnder(ADMIN_APP)
      .filter((path) => path.endsWith("/loading.tsx"))
      .map((path) => relative(SRC, path));
    expect(loading).toEqual([]);
  });
});

describe("عنوان صفحة الإعداد ثابت", () => {
  it("generateMetadata في content/settings/[id] لا تقرأ معرّفًا من الرابط قبل الحارس", () => {
    const source = parse(join(SRC, "app/admin/(panel)/content/settings/[id]/page.tsx"));
    const metadata = exportedFunctions(source).find(
      (node) => node.name?.text === "generateMetadata",
    );
    expect(metadata).toBeDefined();
    expect(metadata?.parameters).toHaveLength(0);
    expect(metadata === undefined ? true : hasModifier(metadata, ts.SyntaxKind.AsyncKeyword)).toBe(
      false,
    );
  });
});

describe("كل Server Action تحت اللوحة يبدأ بالحارس", () => {
  it("ملفات الإجراءات موجودة", () => {
    expect(actions.map(name)).toEqual(expect.arrayContaining(["server/admin/actions/login.ts"]));
    expect(actions.length).toBeGreaterThan(3);
  });

  it.each(actions.map(name))("%s", (file) => {
    const source = parse(join(SRC, file));
    expect(source.text.startsWith('"use server";')).toBe(true);
    const exported = exportedFunctions(source);
    expect(exported.length).toBeGreaterThan(0);
    for (const action of exported) {
      expect(hasModifier(action, ts.SyntaxKind.AsyncKeyword)).toBe(true);
      expect(`${action.name?.text ?? "?"}: ${firstCall(action) ?? "لا استدعاء"}`).toBe(
        `${action.name?.text ?? "?"}: ${expectedGuard(file)}`,
      );
    }
    // لا إجراء يُصدَّر بغير تعريف دالة (const أو إعادة تصدير) فيفلت من الفحص
    const otherExports = source.statements.filter(
      (node) =>
        ts.isExportDeclaration(node) ||
        ts.isExportAssignment(node) ||
        (ts.isVariableStatement(node) &&
          (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false)),
    );
    expect(otherExports).toEqual([]);
  });

  it("لا إجراء خادم للوحة خارج مجلد الإجراءات", () => {
    const actionsDir = join(SRC, "server/admin/actions");
    const serverAdminOutsideActions = filesUnder(join(SRC, "server/admin")).filter(
      (path) => !path.startsWith(actionsDir),
    );
    const stray = [
      ...filesUnder(ADMIN_APP),
      ...filesUnder(join(SRC, "components/admin")),
      ...serverAdminOutsideActions,
    ]
      .filter((path) => /\.tsx?$/.test(path))
      .filter((path) => /^\s*["']use server["']/m.test(readFileSync(path, "utf8")));
    expect(stray.map(name)).toEqual([]);
  });
});

describe("كل Route Handler تحت اللوحة يبدأ بالحارس", () => {
  it("ملفات المسارات موجودة حيث يتوقعها الفحص", () => {
    expect(routes.map(name)).toEqual(
      expect.arrayContaining(["app/admin/(panel)/content/preview/route.ts"]),
    );
  });

  it.each(routes.map(name))("%s", (file) => {
    const source = parse(join(SRC, file));
    const exported = exportedFunctions(source);
    expect(exported.length).toBeGreaterThan(0);
    for (const handler of exported) {
      expect(`${handler.name?.text ?? "?"}: ${firstCall(handler) ?? "لا استدعاء"}`).toBe(
        `${handler.name?.text ?? "?"}: requireStaff`,
      );
    }
    // لا طريقة تُصدَّر بغير تعريف دالة (const أو إعادة تصدير) فتفلت من الفحص
    const otherExports = source.statements.filter(
      (node) =>
        ts.isExportDeclaration(node) ||
        ts.isExportAssignment(node) ||
        (ts.isVariableStatement(node) &&
          (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false)),
    );
    expect(otherExports).toEqual([]);
  });
});

/** الصلاحية النصية في أول استدعاء للحارس (`requireStaff("blog.read")`)، أو null. */
function guardPermission(declaration: ts.FunctionDeclaration): string | null {
  let permission: string | null = null;
  const visit = (node: ts.Node): void => {
    if (
      permission === null &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "requireStaff"
    ) {
      const [first] = node.arguments;
      permission = first !== undefined && ts.isStringLiteral(first) ? first.text : null;
      return;
    }
    ts.forEachChild(node, visit);
  };
  const statement = declaration.body?.statements[0];
  if (statement !== undefined) {
    visit(statement);
  }
  return permission;
}

/** صفحات المدونة وإجراءاتها (القرار 126): كل حارس فيها بصلاحية `blog.*`، لا بصلاحية المحتوى العامة. */
const BLOG_PAGES = /^app\/admin\/\(panel\)\/content\/(blog|people|generation)(\/|$)/;
const BLOG_ACTIONS = /^server\/admin\/actions\/blog(-[a-z]+)?\.ts$/;

describe("المدونة بصلاحياتها", () => {
  const files = [...pages, ...actions]
    .map(name)
    .filter((file) => BLOG_PAGES.test(file) || BLOG_ACTIONS.test(file));

  it("ملفات المدونة موجودة حيث يتوقعها الفحص", () => {
    expect(files.length).toBeGreaterThanOrEqual(14);
  });

  it.each(files)("%s", (file) => {
    const source = parse(join(SRC, file));
    for (const declaration of exportedFunctions(source).filter(
      (node) => node.name?.text !== "generateMetadata",
    )) {
      expect(guardPermission(declaration) ?? "", declaration.name?.text).toMatch(/^blog\./);
    }
  });
});

/** صفحات تأكيد تغيّر مالًا أو تُنهي حادثته: للمالك والمدير وحدهما، لا لكل من يقرأ الطلبات. */
const SETTLE_PAGES = [
  "app/admin/(panel)/sales/orders/[id]/incident/page.tsx",
  "app/admin/(panel)/sales/orders/[id]/settle/page.tsx",
];

describe("صفحات تسوية الدفع بصلاحيتها", () => {
  it.each(SETTLE_PAGES)("%s: حارسها orders.settle لا قراءة الطلبات", (file) => {
    const page = exportedFunctions(parse(join(SRC, file))).find((node) =>
      hasModifier(node, ts.SyntaxKind.DefaultKeyword),
    );
    expect(page === undefined ? null : guardPermission(page)).toBe("orders.settle");
  });
});

/** الملف الوحيد الذي يفك البيانات الصحية للوحة (القرار 159). */
const HEALTH_MODULE = "@/server/admin/online/health";
const HEALTH_PAGES = [
  "app/admin/(panel)/online/cases/page.tsx",
  "app/admin/(panel)/online/scans/page.tsx",
];
/** ومعها `reveal` الخام: باستدعائها، أو باستيرادها ولو باسم آخر. */
const HEALTH_READERS =
  /\b(revealText|readExtendedProfile|readAnswers)\b|\breveal\s*\(|\bimport\s*(?:\{[^}]*\breveal\b[^}]*\}|\*[^;]*)\s*from\s*"[^"]*online\/vault"/;

describe("البيانات الصحية بصلاحيتها", () => {
  const code = [
    ...filesUnder(ADMIN_APP),
    ...filesUnder(join(SRC, "components/admin")),
    ...filesUnder(join(SRC, "server/admin")),
  ].filter((path) => /\.tsx?$/.test(path) && !path.includes(".test."));
  const containing = (pattern: RegExp | string) =>
    code
      .filter((path) => {
        const text = readFileSync(path, "utf8");
        return typeof pattern === "string" ? text.includes(pattern) : pattern.test(text);
      })
      .map(name)
      .sort();

  it.each(HEALTH_PAGES)("%s: حارسها health.read لا قراءة العملاء العامة", (file) => {
    const page = exportedFunctions(parse(join(SRC, file))).find((node) =>
      hasModifier(node, ts.SyntaxKind.DefaultKeyword),
    );
    expect(page === undefined ? null : guardPermission(page)).toBe("health.read");
  });

  it("لا صفحة غيرهما تقرأ من ملف البيانات الصحية", () => {
    expect(containing(HEALTH_MODULE)).toEqual(HEALTH_PAGES);
  });

  it("لا ملف في اللوحة يفك نصًا صحيًا غير ملف القراءة المدقَّقة وإجراء رد المدرب", () => {
    // `actions/online-support.ts` (توجيه المدرب، نُقل إليه من `actions/online.ts`) يفك الملف ليعيد كتابته
    // مع المراجعة، ولا يعرض منه شيئًا
    expect(containing(HEALTH_READERS)).toEqual([
      "server/admin/actions/online-support.ts",
      "server/admin/online/health.ts",
    ]);
  });
});

describe("لا loading.tsx تحت اللوحة", () => {
  it("الملف يبدأ البث بحالة 200 قبل أن يقرر الحارس 404 (القرارات 62 و87)", () => {
    expect(
      filesUnder(ADMIN_APP)
        .map(name)
        .filter((file) => file.endsWith("/loading.tsx")),
    ).toEqual([]);
  });
});

describe("الاستثناءان الوحيدان هما الدخول", () => {
  it("صفحة الدخول وإجراؤها بلا requireStaff، وما عداهما به", () => {
    const withoutStaffGuard = [...pages, ...actions]
      .map(name)
      .filter((file) => file !== ROOT_LAYOUT)
      .filter((file) => !readFileSync(join(SRC, file), "utf8").includes("requireStaff("));
    expect(withoutStaffGuard.sort()).toEqual([...LOGIN_EXCEPTIONS].sort());
  });
});
