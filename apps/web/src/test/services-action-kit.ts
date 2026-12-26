/** أدوات اختبار إجراءات شاشات الخدمات (القرار 179): تشغيل الإجراء بنموذج، وقيم نماذج صالحة. قيم اختبار. */
export type Action<S> = (previous: S, formData: FormData) => Promise<S>;

function form(values: Readonly<Record<string, string>>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) {
    data.set(name, value);
  }
  return data;
}

/** وجهة إعادة التوجيه بعد النجاح، أو حالة الرفض، أو رسالة ما رُمي (الحارس، 404). */
export async function run<S>(action: Action<S>, values: Readonly<Record<string, string>>) {
  try {
    const state = await action({} as S, form(values));
    return { to: null, state, thrown: null };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    const to = digest.startsWith("NEXT_REDIRECT") ? (digest.split(";")[2] ?? "") : null;
    return { to, state: null, thrown: to === null ? digest || (error as Error).message : null };
  }
}

export const idIn = (path: string | null): string => /[0-9a-f-]{36}/.exec(path ?? "")?.[0] ?? "";

export const COACH = {
  nameAr: "مدرب تجربة",
  nameEn: "Test Coach",
  category: "swimming",
  active: "yes",
  photo: "",
  certificates: "شهادة أولى\nشهادة ثانية",
  bioAr: "",
  bioEn: "",
};

export const PACKAGE = {
  category: "personal_training",
  nameAr: "تدريب شخصي",
  nameEn: "Personal training",
  summaryAr: "وصف",
  summaryEn: "Summary",
  packageKind: "sessions",
  sessions: "8",
  validityDays: "45",
  sessionMinutes: "60",
};
