import type { Dictionary } from "./ar";
import { cartEn } from "./cart-en";
import { checkoutEn } from "./checkout-en";
import { complaintsEn } from "./complaints-en";
import { contractEn } from "./contract-en";
import { installmentsEn } from "./installments-en";
import { consentEn } from "./consent-en";
import { homeEn } from "./home-en";
import { landingEn } from "./landing-en";
import { blogEn } from "./blog-en";
import { offersEn } from "./offers-en";
import { paymentEn } from "./payment-en";
import { privacyEn } from "./privacy-en";
import { signInLimitsEn } from "./sign-in-en";
import { servicesEn } from "./services-en";
import { siteEn } from "./site-en";
import { systemEn } from "../system-copy";

export const en: Dictionary = {
  currency: { SAR: "SAR" },
  currencyName: { SAR: "Saudi riyals" },
  months: { one: "month", two: "months", few: "months", many: "months" },
  days: { one: "1 day", two: "2 days", few: "days", many: "days" },
  weeks: { one: "1 week", two: "2 weeks", few: "weeks", many: "weeks" },
  club: {
    name: "Masters Way Sports Club",
    shortName: "Masters Way",
    logoAlt: "Masters Way Sports Club logo",
    slogan: "You've got this",
  },
  meta: {
    homeTitle: "Men's gym in Buraidah",
    homeDescription:
      "Masters Way Sports Club for men in Ar Rihab, Buraidah: strength floor, functional training, group classes, indoor pool, jacuzzi, sauna and steam room. Choose your duration and join.",
    membershipsTitle: "Men's gym membership prices in Buraidah",
    membershipsDescription:
      "Masters Way memberships in Buraidah by duration and total price, VAT included. Every membership covers all the facilities.",
  },
  nav: {
    skipToContent: "Skip to content",
    main: "Main navigation",
    mobile: "Mobile menu",
    menu: "Menu",
    home: "Home",
    about: "About",
    facilities: "Facilities",
    memberships: "Memberships",
    online: "Yalla Start",
    services: "Services",
    location: "Location and hours",
    join: "Join now",
    account: "Account",
    switchLanguage: "العربية",
    themeToLight: "Switch to day mode",
    themeToDark: "Switch to night mode",
  },
  staging: "Preview version: prices and content are for review and not final.",
  plans: {
    eyebrow: "Memberships",
    title: "Choose your duration",
    lead: "One total payment. Prices include VAT under the club's terms.",
    leadInstallments: "Total prices, including VAT under the club's terms.",
    optionsLabel: "Membership durations",
    bestValue: "Best value",
    bonus: "+ {bonus} free",
    oneMonth: "1 month",
    durationBonus: "{total}, including {bonus} free",
    monthly: "About {unit} {amount} a month",
    freeze: "Freeze up to {days}",
    savings: "Works out at about {monthly} a month instead of {reference} on {plan}",
    startsOnPayment: "Starts on the day of payment",
    offerWas: "Was",
    offerEndsAt: "Ends on {date}",
    offerTimeZone: "Riyadh time",
    offerRemaining: "Time left on this offer",
    offerUnits: { days: "Days", hours: "Hours", minutes: "Min", seconds: "Sec" },
    priceBefore: "Price before discount",
    priceNow: "Price now",
    offerLessThanMinute: "less than a minute",
    offerHours: { one: "1 hour", two: "2 hours", few: "hours", many: "hours" },
    offerMinutes: { one: "1 minute", two: "2 minutes", few: "minutes", many: "minutes" },
    includesAll: "Includes all club facilities",
    installmentsExact: "Or {count} payments of {unit} {amount} with {providers}",
    installmentsAbout: "Or {count} payments of about {unit} {amount} each with {providers}",
    installmentsTabby: "Tabby",
    installmentsTamara: "Tamara",
    installmentsEither: "Tabby or Tamara",
    details: "Membership details",
    choose: "Choose",
    all: "All memberships",
    allWithShorter: "Need a shorter term? All memberships",
    freezeShared: "Freeze {days} for each paid month",
    emptyTitle: "No memberships are listed right now",
    emptyLead: "Message us on WhatsApp and we'll tell you what's available.",
    emptyAction: "Message us on WhatsApp",
  },
  payment: {
    eyebrow: "Payment",
    title: "Payment methods",
    methods: [
      { name: "mada", note: "mada card" },
      { name: "Apple Pay", note: "Pay from your phone" },
      {
        name: "Tabby",
        note: "Instalments on 6 and 12 months, subject to Tabby approval",
        provider: "tabby",
      },
      {
        name: "Tamara",
        note: "Instalments on 6 and 12 months, subject to Tamara approval",
        provider: "tamara",
      },
      { name: "Bank transfer", note: "Arranged with the club" },
    ],
    note: "Instalment amounts and count are set by the provider at checkout, and approval depends on eligibility.",
  },
  location: {
    directions: "Open the map",
    ...systemEn.location,
  },
  memberships: {
    title: "Memberships",
    intro: "Every membership covers all club facilities. Only duration and price differ.",
    passesTitle: "Day and week passes",
    passesLead: "Visiting, travelling or trying us out first? Come for a day or a week.",
    passesNotice: "A pass is for people without a club membership, and it can't be frozen.",
  },
  plan: {
    passValidDay: "Valid on the day of purchase only, until midnight",
    passValidDays:
      "Valid from the day of purchase. If you buy it today, its last day is {date}, until midnight",
    passCardDay: "Until midnight on the day you buy it",
    passCardDays: "{days}, through {date}",
    passStarts: "A pass starts on the day of payment.",
    passIncludes: "Includes",
    passPerDay: "{price} a day",
    passPerDayAbout: "About {price} a day",
    passSaving: "Save {saving}",
    passSavingAgainst: "compared with {passes}",
    passCount: { one: "1 day pass", two: "2 day passes", few: "day passes", many: "day passes" },
    metaTitle: "{name} membership",
    metaDescription:
      "{name} membership at {club} in Buraidah: {duration} for {price} in total. What it covers, plus the freeze terms.",
    back: "All memberships",
    includesTitle: "The membership includes",
    buyWhatsapp: "Join via WhatsApp",
    buyNote: "Online payment is being prepared. For now, you join through the club's WhatsApp.",
    buyOnline: "Buy now",
    whatsappAlternative: "Or join via WhatsApp",
    whatsappMessage: "Hello, I'd like to join with the “{plan}” membership.",
    priceLabel: "Total per person",
    termsEyebrow: "Before you join",
    termsTitle: "Membership terms",
    terms: {
      start: { title: "Start date", line: "The membership starts on the day of payment." },
      freeze: {
        title: "{freeze}",
        line: "{days} for every paid month. Ask the club before the freeze starts; free months don't count towards it.",
      },
      personal: {
        title: "Personal membership",
        line: "The price is per person, and nobody else may use the membership.",
      },
      age: { title: "Men", line: "Aged {age} and over." },
    },
  },
  quickBar: "Membership and contact shortcuts",
  photos: {
    functionalPress:
      "A man in a club shirt pressing a bar overhead in front of members in the functional area",
    legPress: "A member on the leg press machine on the strength floor",
    functionalSquat: "A group training with barbells on the green floor of the functional area",
    pool: "The indoor pool with the club logo on its wall",
    functionalFront:
      "A man in a club shirt squatting with a bar in front of members in the functional area",
    coachFloor: "A coach in a “COACH” shirt watching members in the functional area",
    latPulldown: "A member on the lat pulldown machine by the gym window",
    trainerPortrait: "A trainer in a club shirt, arms crossed, on the strength floor",
    consultation: "A man in a club jacket talking, seated by the pool's glass wall",
    sauna: "Hot sauna stones inside a wooden room at the club",
    coachTalk:
      "A man in a club shirt talking with members beside a loaded barbell in the functional area",
    benchRow:
      "A row of bench-press stations loaded with 20 kg plates before a yellow-and-black striped wall",
    functionalZone:
      "Members in the functional area: box jumps, a kettlebell swing and a barbell between yellow rigs",
    agilityFloor: "A green group-training floor set with cones, agility ladders, hoops and balls",
    machinesTurf: "Yellow weight machines on green turf beneath the runner mural",
    dumbbellRacks:
      "Long dumbbell racks on yellow stands with training benches on the strength floor",
    poolWide: "The full indoor pool with the swimmer mural and the words BE STRONG at the far end",
    poolReflection: "The swimmer mural reflected in the clear pool water",
    gogglesWater: "Swimming goggles floating on the water",
    gogglesDeck: "Blue swimming goggles beside the pool",
    poolLadder: "The pool ladder and a lane line on the bottom",
  },
  footer: {
    tagline:
      "A men's sports club in Ar Rihab, Buraidah. Strength, classes, pool and sauna in one membership.",
    rights: "All rights reserved",
    pages: "Quick links",
    programs: "Memberships and services",
    contact: "Contact",
    social: "Follow us",
    joinNote: "For now you join through the club's WhatsApp; online payment is being prepared.",
    /** أسماء شعارات طرق الدفع (نصها البديل)، بالترتيب في config/payment-marks.ts */
    paymentMarks: {
      mada: "mada",
      applePay: "Apple Pay",
      tabby: "Tabby",
      tamara: "Tamara",
      stcPay: "STC Pay",
      bank: "Bank transfer",
    },
    hours: "Club hours",
    poolHours: "Pool hours",
    location: "Location and directions",
    directions: "Directions",
    faq: "FAQ",
    legal: "Legal links",
    terms: "Terms and conditions",
    returns: "Returns and freeze policy",
    commercialRegistration: "Commercial registration {number}",
    vatNumber: "VAT number {number}",
    socialNames: { instagram: "Instagram", x: "X", snapchat: "Snapchat", tiktok: "TikTok" },
  },
  notFound: systemEn.notFound,
  checkout: checkoutEn,
  contract: contractEn,
  installments: installmentsEn,
  complaints: complaintsEn,
  cart: cartEn,
  ...homeEn,
  ...offersEn,
  ...blogEn,
  ...landingEn,
  ...siteEn,
  error: systemEn.error,
  tools: {
    footerLink: "Cost-per-visit calculator",
    costPerVisit: {
      metaTitle: "Cost-per-visit calculator",
      metaDescription:
        "Pick how often you train each week and see the approximate cost of one visit for each Masters Way membership in Buraidah.",
      title: "What does a visit cost?",
      lead: "Pick how many times you train each week, and we divide each membership's price by your visits over its full duration.",
      legend: "How many times a week do you train?",
      submit: "Calculate",
      resultTitle: "If you train {times} a week",
      times: { one: "once", two: "twice", few: "times", many: "times" },
      perVisit: "Approximate cost per visit",
      total: "Total price",
      approximate:
        "This is an estimate, rounded to the nearest riyal: a month counts as 52 ÷ 12 weeks, and we assume the same number of visits every week for the full duration, free months included. Prices are the memberships on sale now, VAT included.",
    },
  },
  onlinePayment: paymentEn,
  consent: consentEn,
  serviceSales: servicesEn,
  privacy: privacyEn,
  signInLimits: signInLimitsEn,
};
