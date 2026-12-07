export type LabGoalId = "fat_loss" | "muscle" | "strength" | "recovery";
export type ZoneLevel = "primary" | "secondary" | "idle";

export interface LabGoalSpec {
  readonly id: LabGoalId;
  readonly label: string;
  readonly subtitle: string;
  readonly duration: string;
  readonly tempo: string;
  readonly protein: string;
  readonly sessions: string;
  readonly curvePath: string;
  readonly zones: {
    readonly upper: ZoneLevel;
    readonly core: ZoneLevel;
    readonly quads: ZoneLevel;
    readonly posterior: ZoneLevel;
  };
}

export const LAB_GOALS: readonly LabGoalSpec[] = [
  {
    id: "fat_loss",
    label: "حرق الدهون",
    subtitle: "كثافة متصاعدة + إيقاع محكم يحافظ على الكتلة العضلية ويرفع معدل الحرق.",
    duration: "22 دقيقة",
    tempo: "3-1-1",
    protein: "1.8 جم/كجم",
    sessions: "5 جلسات/أسبوع",
    curvePath: "M 8 64 C 46 60, 82 48, 126 32 S 184 18, 212 12",
    zones: { upper: "secondary", core: "primary", quads: "primary", posterior: "secondary" },
  },
  {
    id: "muscle",
    label: "بناء العضل",
    subtitle: "تدرّج أسبوعي في الجولات والتحكم البطيء (TUT) لتحفيز النمو العضلي بأمان.",
    duration: "26 دقيقة",
    tempo: "4-1-1",
    protein: "2.0 جم/كجم",
    sessions: "4 جلسات/أسبوع",
    curvePath: "M 8 66 C 48 56, 90 42, 134 26 S 182 14, 212 10",
    zones: { upper: "primary", core: "secondary", quads: "primary", posterior: "primary" },
  },
  {
    id: "strength",
    label: "القوة واللياقة",
    subtitle: "توازن بين قوة الجذع والأطراف والانفجار الحركي لرفع أدائك اليومي.",
    duration: "20 دقيقة",
    tempo: "3-1-X",
    protein: "1.7 جم/كجم",
    sessions: "4 جلسات/أسبوع",
    curvePath: "M 8 62 C 50 52, 96 38, 140 24 S 184 16, 212 11",
    zones: { upper: "primary", core: "primary", quads: "secondary", posterior: "primary" },
  },
  {
    id: "recovery",
    label: "الاستشفاء والمرونة",
    subtitle: "تحرير المفاصل وتنشيط الجذع العميق لتسريع التعافي وتقليل الشدّ العضلي.",
    duration: "16 دقيقة",
    tempo: "2-2-2",
    protein: "1.5 جم/كجم",
    sessions: "3 جلسات/أسبوع",
    curvePath: "M 8 60 C 52 54, 96 44, 142 30 S 186 22, 212 16",
    zones: { upper: "secondary", core: "primary", quads: "secondary", posterior: "primary" },
  },
];

export const GUIDED_STEPS = [
  {
    num: "01",
    title: "خصّص خطتك في دقيقتين",
    detail: "اختر هدفك وأوقاتك وأطعمتك المفضلة ليبني يلا ستارت جدولك فورًا.",
  },
  {
    num: "02",
    title: "تدرّب بإيقاع ذكي واضح",
    detail: "كل تمرين بمراحل مصوّرة، مؤقّت راحة، وعدّاد إيقاع 3-1-1.",
  },
  {
    num: "03",
    title: "راقب التوأم الرقمي والتعافي",
    detail: "كل جولة وكوب ماء يحدّث جاهزيتك ورتبتك وتقدمك الأسبوعي.",
  },
] as const;
