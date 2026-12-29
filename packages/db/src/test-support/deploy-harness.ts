import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const FAKE_DOCKER = fileURLToPath(new URL("./fake-docker.sh", import.meta.url));
const DEPLOY_FILES = [
  "update.sh",
  "update-lib.sh",
  "deploy-status.sh",
  "bootstrap.sh",
  "smoke.mjs",
  "db-check.mjs",
  "compose.yml",
];
const EXECUTABLE = 0o755;
const CONFIGURED = "RESTIC_REPOSITORY=s3:x\nexport RESTIC_PASSWORD='p'\n";

type Database = "current" | "pending" | "failed" | "empty";
interface RunResult {
  status: number | null;
  output: string;
  calls: string[];
}

/**
 * خادم وهمي في مجلد مؤقت لاختبار deploy/update.sh: مستودع git حقيقي بأصل محلي، وقفل flock حقيقي، و`docker`
 * و`backup.sh` و`sleep` مزيفة. يبدأ والإصدار الأول يعمل سليمًا، كأن السكربت نشره.
 */
export class DeployHarness {
  readonly dir = mkdtempSync(join(tmpdir(), "masar-update-"));
  readonly masar = join(this.dir, "masar");
  readonly first: string;
  private readonly origin = join(this.dir, "origin");
  private readonly state = join(this.dir, "state");
  private readonly bin = join(this.dir, "bin");
  private readonly log = join(this.dir, "calls.log");
  private commits = 0;

  /** `oldScripts`: الإصدار الأول أقدم من السكربتات المحصَّنة، مثل `79f2c9e`. */
  constructor(options: { oldScripts?: boolean } = {}) {
    for (const path of [
      join(this.origin, "deploy/backup"),
      join(this.state, "tags"),
      join(this.state, "images"),
      this.bin,
    ]) {
      mkdirSync(path, { recursive: true });
    }
    for (const file of DEPLOY_FILES) {
      copyFileSync(join(ROOT, "deploy", file), join(this.origin, "deploy", file));
    }
    this.script(
      join(this.origin, "deploy/backup/backup.sh"),
      `echo "backup lock_held=$BACKUP_LOCK_HELD $*" >>"$FAKE_LOG"\n[ -z "\${FAIL_BACKUP:-}" ]`,
    );
    copyFileSync(FAKE_DOCKER, join(this.bin, "docker"));
    chmodSync(join(this.bin, "docker"), EXECUTABLE);
    this.script(join(this.bin, "sleep"), "exit 0");
    this.script(
      join(this.bin, "systemctl"),
      `[ "$*" = "show masar-update.service -p Environment" ] || exit 97\necho "Environment=A=1 \${SERVICE_ENV:-}"`,
    );
    this.git(this.origin, "init", "--quiet", "--initial-branch=main");
    this.first = options.oldScripts === true ? this.commitOldScripts() : this.commit();
    execFileSync("git", ["clone", "--quiet", this.origin, this.masar]);
    this.configureBackup(true);
    writeFileSync(join(this.state, "tags/latest"), `img-${this.first} ${this.first}\n`);
    writeFileSync(join(this.state, "container"), `img-${this.first} ${this.first}\n`);
    this.image(this.first);
    writeFileSync(join(this.state, "health"), "healthy\n");
    this.database("current");
  }

  private script(path: string, body: string): void {
    writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(path, EXECUTABLE);
  }

  private git(cwd: string, ...args: string[]): string {
    const identity = ["-c", "user.name=t", "-c", "user.email=t@t.invalid", "-c", "gc.auto=0"];
    return execFileSync("git", [...identity, ...args], { cwd, encoding: "utf8" }).trim();
  }

  /** إيداع جديد على الفرع المتتبَّع؛ يعيد وسمه القصير كما يكتبه السكربت في الصورة. */
  commit(): string {
    this.commits += 1;
    writeFileSync(join(this.origin, "app.txt"), String(this.commits));
    this.git(this.origin, "add", "-A");
    this.git(this.origin, "commit", "--quiet", "-m", `release ${String(this.commits)}`);
    return this.git(this.origin, "rev-parse", "--short", "HEAD");
  }

  /** إيداع بلا مكتبة السكربتات المحصَّنة. الإيداع الذي يليه يعيدها. */
  commitOldScripts(): string {
    const library = join(this.origin, "deploy/update-lib.sh");
    rmSync(library);
    const version = this.commit();
    copyFileSync(join(ROOT, "deploy/update-lib.sh"), library);
    return version;
  }

  /** سكربت الخادم قبل القرار 213: نفسه بلا فحص إعداد Caddy. مُودَع، كما هو على الخادم. */
  installUpdaterWithoutProxyCheck(): void {
    const script = join(this.masar, "deploy/update.sh");
    const current = readFileSync(script, "utf8");
    const previous = current.replace(/^ {2}check_proxy_config\n/m, "");
    if (previous === current) throw new Error("update.sh no longer calls check_proxy_config");
    writeFileSync(script, previous);
  }

  hasHardenedScripts = () => existsSync(join(this.masar, "deploy/update-lib.sh"));

  configureBackup(on: boolean): void {
    writeFileSync(join(this.masar, "deploy/.env"), on ? CONFIGURED : "RESTIC_REPOSITORY=\n");
  }

  database(state: Database): void {
    writeFileSync(join(this.state, "db"), `${state}\n`);
  }

  /** صورة على القرص بلا وسم من عندنا، كصورة مشروع آخر. */
  image(version: string): void {
    writeFileSync(join(this.state, "images", `img-${version}`), "");
  }

  /** الإصدارات التي ما زالت صورها على القرص. */
  images = () =>
    readdirSync(join(this.state, "images"))
      .map((name) => name.replace("img-", ""))
      .sort();
  databaseState = () => readFileSync(join(this.state, "db"), "utf8").trim();
  head = () => this.git(this.masar, "rev-parse", "--short", "HEAD");
  /** الإصدار الذي في الحاوية العاملة. */
  running = () => readFileSync(join(this.state, "container"), "utf8").trim().split(" ")[1];

  /** ترقية بتبديل الصورة من خارج السكربت: HEAD لا يتحرك. */
  promote(version: string): void {
    writeFileSync(join(this.state, "container"), `img-${version} ${version}\n`);
  }

  /** السكربت القديم نشر كل شيء دفعة واحدة: الحاوية الجديدة قائمة وترفض الإقلاع لأن القاعدة لم تُرحَّل. */
  replacedWithoutMigrating(version: string, previous = true): void {
    this.git(this.masar, "fetch", "--quiet", "origin", "main");
    this.git(this.masar, "reset", "--quiet", "--hard", "origin/main");
    if (previous) {
      copyFileSync(join(this.state, "tags/latest"), join(this.state, "tags/previous"));
    }
    writeFileSync(join(this.state, "needs-schema"), version);
    writeFileSync(join(this.state, "tags/latest"), `img-${version} ${version}\n`);
    this.promote(version);
    this.database("pending");
    this.looping();
  }

  looping(): void {
    writeFileSync(join(this.state, "health"), "looping\n");
  }

  /** الأصل لا يجيب: `git fetch` يفشل حتى يُعاد. */
  network(up: boolean): void {
    const away = `${this.origin}-away`;
    if (up) renameSync(away, this.origin);
    else renameSync(this.origin, away);
  }

  noContainer(): void {
    rmSync(join(this.state, "container"));
    rmSync(join(this.state, "tags/latest"));
    writeFileSync(join(this.state, "no-db"), "");
  }

  tag(name: string): string | undefined {
    const file = join(this.state, "tags", name);
    return existsSync(file) ? readFileSync(file, "utf8").trim().split(" ")[1] : undefined;
  }

  mark(name: string): string | undefined {
    const file = join(this.masar, ".git", `masar-${name}`);
    return existsSync(file) ? readFileSync(file, "utf8").trim() : undefined;
  }

  update(args: string[] = [], env: Record<string, string> = {}): RunResult {
    return this.run("update.sh", args, env);
  }

  run(script: string, args: string[] = [], env: Record<string, string> = {}): RunResult {
    writeFileSync(this.log, "");
    const result = spawnSync("bash", [join(this.masar, "deploy", script), ...args], {
      env: {
        PATH: `${this.bin}:${process.env.PATH ?? ""}`,
        HOME: this.dir,
        BRANCH: "main",
        MASAR_DIR: this.masar,
        MASAR_UPDATE_LOCK: join(this.dir, "update.lock"),
        BACKUP_LOCK_FILE: join(this.dir, "backup.lock"),
        FAKE_STATE: this.state,
        FAKE_LOG: this.log,
        ...env,
      },
      encoding: "utf8",
    });
    const calls = readFileSync(this.log, "utf8").split("\n").filter(Boolean);
    return { status: result.status, output: result.stdout + result.stderr, calls };
  }

  cleanup(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

/** أوامر تغيّر شيئًا على الخادم: كل ما ليس قراءة صريحة. */
export function changes(calls: readonly string[]): string[] {
  return calls.filter((c) => !/^docker tag=\S* (inspect|image inspect|compose .* ps) /.test(c));
}

const STEPS: [string, RegExp][] = [
  ["build", /tag=candidate compose .* build$/],
  ["plan", /tag=candidate compose .* run .*db-check\.mjs plan$/],
  ["backup", /^backup lock_held=yes run --no-retention$/],
  ["migrate", /tag=candidate compose .* run .*migrate:deploy$/],
  ["keep", / tag img-\S+ masar-app:rollback$/],
  ["switch", / tag masar-app:candidate masar-app:latest$/],
  ["up", /tag=latest compose .* up -d --no-build$/],
  ["smoke", / exec -i /],
  ["schema", / exec masar-app-1 node deploy\/db-check\.mjs boot$/],
  ["previous", / tag masar-app:rollback masar-app:previous$/],
];
/** خطوات النشر التي جرت فعلًا، بترتيبها، من سجل الأوامر. */
export const steps = (calls: readonly string[]): string[] =>
  calls.flatMap((c) => STEPS.filter(([, pattern]) => pattern.test(c)).map(([name]) => name));
