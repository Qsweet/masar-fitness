import type { HomeDictionary } from "./home-ar";

/** Home section copy in English, mirroring the Arabic reference dictionary. */
export const homeEn: HomeDictionary = {
  about: {
    eyebrow: "About us",
    title: "More than a strength floor",
    paragraphs: [
      "Masters Way Sports Club opened in Ar Rihab, Buraidah, in {year}. A strength floor equipped with Life Fitness and Hammer Strength machines, a functional training area, and group classes for every fitness level.",
      "After training there's an indoor pool, a hot and cold jacuzzi, a sauna and a steam room, all in your membership, with certified coaches on the floor from day one.",
    ],
    statValue: "{count}+",
    statLabel: "machines on the strength floor",
    features: [
      { title: "American machines", line: "Life Fitness and Hammer Strength, plus free weights." },
      { title: "Group classes", line: "HIIT, HYROX and Boot Camp, in your membership." },
      { title: "Indoor pool", line: "Graded depth, with the water tested daily." },
      { title: "Recovery", line: "Hot and cold jacuzzi, sauna and steam room." },
    ],
  },
  facilities: {
    eyebrow: "Facilities",
    title: "Everything you need in one place",
    lead: "Every club facility is in your membership.",
    included: "In your membership",
    listTitle: "At the club",
    items: [
      {
        name: "Strength floor",
        line: "Machines for chest, back, shoulders, arms and legs, plus free weights.",
        meta: "Life Fitness · Hammer Strength",
      },
      {
        name: "Functional training",
        line: "An open area to build strength, endurance, speed and mobility.",
        meta: "Barbells, plates and boxes",
      },
      {
        name: "Group classes",
        line: "Classes that mix fun and challenge, for every fitness level.",
        meta: "HIIT · HYROX · Boot Camp",
      },
      {
        name: "Pool",
        line: "An indoor pool of graded depth, with chlorine and pH tested daily.",
        meta: "{min}–{max} m deep",
      },
      {
        name: "Sauna, jacuzzi and steam room",
        line: "A sauna, a hot and cold jacuzzi, and steam rooms to relax and recover after training.",
        meta: "Recovery after training",
      },
    ],
  },
  team: {
    eyebrow: "Coaching team",
    title: "Certified coaches with you from day one",
    lead: "Always on the floor to help. For one-to-one coaching, personal training comes in packages of set sessions.",
    action: "About personal training",
  },
  reviews: {
    eyebrow: "Member reviews",
    title: "What our members say",
    lead: "The club's rating and what members say.",
    ratingLabel: "Google rating",
    ratingCount: "from {count} reviews",
    ratingSource: "According to the club's Google listing on {date}.",
    line: {
      one: "{value} from {count} Google review",
      two: "{value} from {count} Google reviews",
      few: "{value} from {count} Google reviews",
      many: "{value} from {count} Google reviews",
      round: "{value} from {count} Google reviews",
      newTab: "(opens in a new tab)",
    },
    sources: { google: "Google review", member: "Club member" },
  },
  services: {
    eyebrow: "Programs",
    title: "Programs led by specialists",
    lead: "Session packages for one-to-one guidance. Questions and bookings go through the club's WhatsApp for now.",
    details: "Programme details",
    priceOnRequest: "Price on request",
    ask: "Ask on WhatsApp",
    whatsappMessage: "Hello, I'd like to ask about “{service}”.",
    items: {
      personalTraining: { name: "Personal training" },
      rehab: { name: "Sports injury rehabilitation" },
      swimming: { name: "Adult swimming lessons" },
    },
  },
  hours: {
    eyebrow: "Opening hours",
    title: "When can you train?",
    lead: "The club is open every day of the week, and the pool has its own hours.",
    club: "Club",
    pool: "Pool",
    days: { satThu: "Saturday – Thursday", fri: "Friday" },
    range: "{opens} – {closes}",
    am: "AM",
    pm: "PM",
    poolNote: "Outside pool hours, the time is used for water treatment and pool care.",
    holidayNote: "Hours may change on holidays and official occasions, so check before you visit.",
    special: "{name} hours, from {from} to {to}.",
    closed: "The club is closed for {name}, from {from} to {to}.",
  },
  cta: {
    title: "Start your membership today.",
    action: "Choose a membership",
    note: "Men aged {age} and over · Membership starts on the day of payment",
  },
  contact: {
    eyebrow: "Contact us",
    title: "Visit or message us",
    lead: "Write your question and WhatsApp opens with a ready message that you send yourself.",
    formTitle: "Send your question",
    name: "Name",
    mobile: "Mobile number",
    optional: "(optional)",
    interest: "What are you interested in?",
    choose: "Choose",
    interests: {
      membership: "Club membership",
      personalTraining: "Personal training",
      rehab: "Injury rehabilitation",
      swimming: "Swimming lessons",
      friends: "Friends offer",
    },
    message: "Your message",
    submit: "Send on WhatsApp",
    privacy:
      "We keep what you write here to follow up on your question, then WhatsApp opens with a ready message that is not sent until you press send there.",
    trialPrivacy:
      "We keep your name, mobile number and what you choose here so reception can match your pass code and contact you about your trial.",
    trialPass: {
      validUntil: "Valid until {date}.",
      existing:
        "A free trial pass was already issued for this number, and this is the same pass. The free trial is once per mobile number.",
      expired:
        "A free trial pass was issued for this number before and has expired. The free trial is once per mobile number.",
      unsaved: "We could not register your request just now, so no pass was issued.",
      unsavedMessage:
        "Hello, I would like to book a free trial. Name: {name}, Mobile: {mobile}, Goal: {goal}, Time: {slot}",
    },
    direct: "Or message us directly on WhatsApp",
    compose: {
      greeting: "Hello, I'm {name}.",
      interest: "I'm asking about: {interest}.",
      mobile: "My mobile: {mobile}.",
    },
    visit: "Address",
    call: "Call us",
    email: "Email",
    hours: "Opening hours",
    landline: "Phone",
    mapTitle: "Ar Rihab, Buraidah",
  },
  chat: "Message us on WhatsApp",
};
