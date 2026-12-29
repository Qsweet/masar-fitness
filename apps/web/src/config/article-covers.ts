import type { StaticImageData } from "next/image";
import beginnerWeightTrainingPlan3Days from "@/assets/articles/beginner-weight-training-plan-3-days.jpg";
import bellyFatExercisesTruth from "@/assets/articles/belly-fat-exercises-truth.jpg";
import bestMensGymBuraidahChecklist from "@/assets/articles/best-mens-gym-buraidah-checklist.jpg";
import caloriesNeededToLoseWeight from "@/assets/articles/calories-needed-to-lose-weight.jpg";
import cardioBeforeOrAfterWeights from "@/assets/articles/cardio-before-or-after-weights.jpg";
import chooseGymMembershipDurationBuraidah from "@/assets/articles/choose-gym-membership-duration-buraidah.jpg";
import creatineBenefitsDoseSafety from "@/assets/articles/creatine-benefits-dose-safety.jpg";
import dailyProteinNeedsMuscle from "@/assets/articles/daily-protein-needs-muscle.jpg";
import eatBeforeOrAfterWorkout from "@/assets/articles/eat-before-or-after-workout.jpg";
import firstDayAtTheGymBeginners from "@/assets/articles/first-day-at-the-gym-beginners.jpg";
import homeWorkoutNoEquipmentBeginners from "@/assets/articles/home-workout-no-equipment-beginners.jpg";
import hotColdJacuzziAfterWorkout from "@/assets/articles/hot-cold-jacuzzi-after-workout.jpg";
import howManyStepsADayToLoseWeight from "@/assets/articles/how-many-steps-a-day-to-lose-weight.jpg";
import howMuchExercisePerWeekWhoGuidelines from "@/assets/articles/how-much-exercise-per-week-who-guidelines.jpg";
import howToChooseOnlinePersonalTrainer from "@/assets/articles/how-to-choose-online-personal-trainer.jpg";
import hyroxBeginnerGuideSaudi from "@/assets/articles/hyrox-beginner-guide-saudi.jpg";
import learnToSwimForAdults from "@/assets/articles/learn-to-swim-for-adults.jpg";
import mensIndoorPoolBuraidahGuide from "@/assets/articles/mens-indoor-pool-buraidah-guide.jpg";
import muscleSorenessAfterWorkout from "@/assets/articles/muscle-soreness-after-workout.jpg";
import personalTrainerBuraidah from "@/assets/articles/personal-trainer-buraidah.jpg";
import ramadanDietPlanForGym from "@/assets/articles/ramadan-diet-plan-for-gym.jpg";
import returnToGymAfterInjury from "@/assets/articles/return-to-gym-after-injury.jpg";
import saunaSteamJacuzziDifference from "@/assets/articles/sauna-steam-jacuzzi-difference.jpg";
import swimmingBenefitsWeightLoss from "@/assets/articles/swimming-benefits-weight-loss.jpg";
import trainingWhileFastingRamadanGuide from "@/assets/articles/training-while-fasting-ramadan-guide.jpg";
import weightLossPlateauReasons from "@/assets/articles/weight-loss-plateau-reasons.jpg";
import womensHomeWorkoutPlan from "@/assets/articles/womens-home-workout-plan.jpg";
import sukkariDatesBeforeWorkout from "@/assets/articles/sukkari-dates-before-workout.jpg";
import walkingTrackOrGymBuraidah from "@/assets/articles/walking-track-or-gym-buraidah.jpg";
import buraidahPoolsHourlyRentalOrClub from "@/assets/articles/buraidah-pools-hourly-rental-or-club.jpg";
import saudiFoodCalories from "@/assets/articles/saudi-food-calories.jpg";
import weightGainForSkinnyMen from "@/assets/articles/weight-gain-for-skinny-men.jpg";
import workoutAfterWorkOrLateNight from "@/assets/articles/workout-after-work-or-late-night.jpg";
import firstSwimmingLessonAdults from "@/assets/articles/first-swimming-lesson-adults.jpg";
import summerTrainingBuraidahHeat from "@/assets/articles/summer-training-buraidah-heat.jpg";
import gymAfter40Men from "@/assets/articles/gym-after-40-men.jpg";
import type { Locale } from "@/i18n/locales";

export interface ArticleCover {
  readonly image: StaticImageData;
  readonly alt: Readonly<Record<Locale, string>>;
}

const cover = (image: StaticImageData, ar: string, en: string): ArticleCover => ({
  image,
  alt: { ar, en },
});

/**
 * غلاف كل مقال بالرابط (القرار 212): صور مصمَّمة بهوية النادي (أسود ومضمار وأصفر واحد) تمثّل موضوع المقال،
 * بلا أشخاص ولا كتابة، 1536×864 باسم الرابط. ليست صور النادي، فلا تُستعمل وصفًا لمرافقه.
 * غلاف يُرفع من اللوحة يحل محلها، ومقال بلا غلاف يعود إلى صورة موضوعه (`blog-photos.ts`).
 */
const COVERS: Readonly<Record<string, ArticleCover>> = {
  "beginner-weight-training-plan-3-days": cover(
    beginnerWeightTrainingPlan3Days,
    "ثلاثة دمبلز تتدرج من الأصغر إلى الأكبر، وآخرها أصفر، على أرضية مضمار سوداء",
    "Three dumbbells growing from small to large, the last one yellow, on a black track floor",
  ),
  "belly-fat-exercises-truth": cover(
    bellyFatExercisesTruth,
    "عجلة تمارين البطن يلتف حولها شريط قياس أصفر على أرضية مضمار سوداء",
    "An ab wheel wrapped in a yellow measuring tape on a black track floor",
  ),
  "best-mens-gym-buraidah-checklist": cover(
    bestMensGymBuraidahChecklist,
    "قائمة فحص بعلامات صح صفراء بجانب كيتل بيل أسود",
    "A checklist with yellow check marks beside a black kettlebell",
  ),
  "calories-needed-to-lose-weight": cover(
    caloriesNeededToLoseWeight,
    "ميزان بكفتين: طعام صحي في كفة وكيتل بيل في الأخرى",
    "A balance scale with healthy food on one side and a kettlebell on the other",
  ),
  "cardio-before-or-after-weights": cover(
    cardioBeforeOrAfterWeights,
    "جهاز مشي بجانب بار حديد محمّل بالأوزان على أرضية مضمار",
    "A treadmill beside a loaded barbell on a track floor",
  ),
  "choose-gym-membership-duration-buraidah": cover(
    chooseGymMembershipDurationBuraidah,
    "ثلاث رزم من أوراق التقويم تتدرج ارتفاعًا، أعلاها بغلاف أصفر",
    "Three stacks of calendar pages of rising height, the tallest topped in yellow",
  ),
  "creatine-benefits-dose-safety": cover(
    creatineBenefitsDoseSafety,
    "مكيال أصفر فيه مسحوق أبيض بجوار عبوة سوداء بلا ملصق",
    "A yellow scoop of white powder beside an unlabelled black jar",
  ),
  "daily-protein-needs-muscle": cover(
    dailyProteinNeedsMuscle,
    "طبق فيه صدر دجاج مشوي وعدس ونصف بيضة، وخلفه دمبل",
    "A plate of grilled chicken, lentils and half an egg with a dumbbell behind it",
  ),
  "eat-before-or-after-workout": cover(
    eatBeforeOrAfterWorkout,
    "ساعة بعقارب صفراء بين وعاء شوفان بالموز ودمبل",
    "A clock with yellow hands between a bowl of oats with banana and a dumbbell",
  ),
  "first-day-at-the-gym-beginners": cover(
    firstDayAtTheGymBeginners,
    "حقيبة رياضية ومنشفة وزجاجة ماء أمام باب مفتوح على صالة تمرين",
    "A gym bag, towel and water bottle in front of a door open to a gym",
  ),
  "home-workout-no-equipment-beginners": cover(
    homeWorkoutNoEquipmentBeginners,
    "بساط تمرين أصفر مفروش في غرفة معيشة داكنة فيها كرسي",
    "A yellow exercise mat unrolled in a dark living room with an armchair",
  ),
  "hot-cold-jacuzzi-after-workout": cover(
    hotColdJacuzziAfterWorkout,
    "حوضان متجاوران: واحد يتصاعد منه البخار وآخر فيه مكعبات ثلج",
    "Two tubs side by side: one steaming, one filled with ice cubes",
  ),
  "how-many-steps-a-day-to-lose-weight": cover(
    howManyStepsADayToLoseWeight,
    "آثار خطوات صفراء تقود إلى حذاء رياضي أسود على مضمار",
    "Yellow footprints leading to a pair of black running shoes on a track",
  ),
  "how-much-exercise-per-week-who-guidelines": cover(
    howMuchExercisePerWeekWhoGuidelines,
    "ساعة توقيت أمام سبع أسطوانات بعدد أيام الأسبوع، خمس منها صفراء",
    "A stopwatch in front of seven cylinders for the days of the week, five of them yellow",
  ),
  "how-to-choose-online-personal-trainer": cover(
    howToChooseOnlinePersonalTrainer,
    "هاتف يعرض رمز تشغيل أصفر بين سماعات أذن ودمبل",
    "A phone showing a yellow play symbol between earbuds and a dumbbell",
  ),
  "hyrox-beginner-guide-saudi": cover(
    hyroxBeginnerGuideSaudi,
    "زلاجة دفع محمّلة بالأوزان وكرة حائط صفراء وثقلا كيتل بيل على مضمار",
    "A loaded push sled, a yellow wall ball and two kettlebells on a track",
  ),
  "learn-to-swim-for-adults": cover(
    learnToSwimForAdults,
    "نظارة سباحة فوق لوح طفو أصفر على سطح ماء هادئ",
    "Swimming goggles on a yellow kickboard floating on calm water",
  ),
  "mens-indoor-pool-buraidah-guide": cover(
    mensIndoorPoolBuraidahGuide,
    "مسبح داخلي فارغ بسلم معدني وحبل مسار بالأسود والأصفر",
    "An empty indoor pool with a steel ladder and a black and yellow lane rope",
  ),
  "muscle-soreness-after-workout": cover(
    muscleSorenessAfterWorkout,
    "أسطوانة تدليك سوداء وكرة تدليك صفراء على منشفة مطوية",
    "A black foam roller and a yellow massage ball on a folded towel",
  ),
  "personal-trainer-buraidah": cover(
    personalTrainerBuraidah,
    "صفارة مدرب بحبل أصفر وساعة توقيت ولوح متابعة",
    "A coach's whistle on a yellow lanyard, a stopwatch and a clipboard",
  ),
  "ramadan-diet-plan-for-gym": cover(
    ramadanDietPlanForGym,
    "تمر وماء وشوربة وطبق دجاج مشوي تحت هلال أصفر",
    "Dates, water, soup and a plate of grilled chicken under a yellow crescent",
  ),
  "return-to-gym-after-injury": cover(
    returnToGymAfterInjury,
    "لفة شريط رياضي أصفر ودمبل خفيف على درجات صاعدة",
    "A roll of yellow athletic tape and a light dumbbell on rising steps",
  ),
  "sauna-steam-jacuzzi-difference": cover(
    saunaSteamJacuzziDifference,
    "ثلاث منصات: حجارة ساونا حارة، وبخار متصاعد، ووعاء ماء يفور بالفقاعات",
    "Three pedestals: hot sauna stones, rising steam and a bowl of bubbling water",
  ),
  "swimming-benefits-weight-loss": cover(
    swimmingBenefitsWeightLoss,
    "نظارة سباحة صفراء وقبعة سباحة سوداء وسط رذاذ الماء",
    "Yellow swimming goggles and a black swim cap in a splash of water",
  ),
  "training-while-fasting-ramadan-guide": cover(
    trainingWhileFastingRamadanGuide,
    "كيتل بيل وكوب ماء أمام هلال أصفر مضيء",
    "A kettlebell and a glass of water in front of a glowing yellow crescent",
  ),
  "weight-loss-plateau-reasons": cover(
    weightLossPlateauReasons,
    "ميزان وزن أمام أعمدة تتناقص ثم تتساوى، وآخرها أصفر",
    "A bathroom scale in front of bars that fall and then level off, the last one yellow",
  ),
  "womens-home-workout-plan": cover(
    womensHomeWorkoutPlan,
    "بساط أصفر ملفوف ومنشفتان وزجاجة ماء في غرفة منزلية بضوء النافذة",
    "A rolled yellow mat, two towels and a water bottle in a home room lit by a window",
  ),
  "sukkari-dates-before-workout": cover(
    sukkariDatesBeforeWorkout,
    "وعاء من تمر السكري بجانب دمبل أسود وكوب ماء",
    "A bowl of Sukkari dates beside a black dumbbell and a glass of water",
  ),
  "walking-track-or-gym-buraidah": cover(
    walkingTrackOrGymBuraidah,
    "مضمار يتفرع إلى طريقين: حذاء رياضي تحت شمس صفراء، وكيتل بيل",
    "A track splitting in two: running shoes under a yellow sun, and a kettlebell",
  ),
  "buraidah-pools-hourly-rental-or-club": cover(
    buraidahPoolsHourlyRentalOrClub,
    "طرف مسبح بسلم معدني، وعلى حافته طوق سباحة أصفر وساعة توقيت",
    "A pool edge with a steel ladder, a yellow swim ring and a stopwatch",
  ),
  "saudi-food-calories": cover(
    saudiFoodCalories,
    "صحن كبسة دجاج بجانب ميزان مطبخ أسود",
    "A plate of chicken kabsa beside a black kitchen scale",
  ),
  "weight-gain-for-skinny-men": cover(
    weightGainForSkinnyMen,
    "وعاء مكسرات وكوب حليب وموزة بجانب قرص حديد",
    "A bowl of nuts, a glass of milk and a banana beside a weight plate",
  ),
  "workout-after-work-or-late-night": cover(
    workoutAfterWorkOrLateNight,
    "حقيبة نادٍ سوداء ومنشفة ودمبل تحت هلال أصفر",
    "A black gym bag, a towel and a dumbbell under a yellow crescent moon",
  ),
  "gym-after-40-men": cover(
    gymAfter40Men,
    "كيتل بيل وساعة توقيت وحبل مقاومة ومشبك أوزان أصفر",
    "A kettlebell, a stopwatch, a resistance band and a yellow weight clip",
  ),
  "first-swimming-lesson-adults": cover(
    firstSwimmingLessonAdults,
    "نظارة سباحة سوداء على لوح طفو أصفر عند حافة مسبح بسلم معدني",
    "Black swim goggles on a yellow kickboard at the edge of a pool with a steel ladder",
  ),
  "summer-training-buraidah-heat": cover(
    summerTrainingBuraidahHeat,
    "زجاجة ماء سوداء عليها قطرات ومنشفة بيضاء على مضمار أمام شمس صفراء",
    "A black water bottle with droplets and a white towel on a track in front of a yellow sun",
  ),
};

export const COVERED_SLUGS: readonly string[] = Object.keys(COVERS);

export function articleCover(slug: string): ArticleCover | undefined {
  return Object.hasOwn(COVERS, slug) ? COVERS[slug] : undefined;
}
