import type { SiteDictionary } from "./site-ar";

export const siteEn: SiteDictionary = {
  faq: {
    eyebrow: "FAQ",
    title: "Questions before you join",
    lead: "Short answers about membership, payment and opening hours.",
    policy: {
      pool: {
        question: "Does the membership include the pool?",
        answer:
          "Yes, along with the weights hall, group classes, jacuzzi, sauna and steam room. Swimming lessons and personal training are separate packages.",
      },
      fees: {
        question: "Are there any extra registration fees?",
        answer:
          "The price shown before you pay is the full total, including VAT. You pay once, with no automatic renewal.",
      },
      freeze: {
        question: "Can I freeze my membership?",
        answer:
          "Yes, up to {month} for each paid month, which is {year} on the annual membership. Ask the club management before the freeze starts. Its days are added to the end of your membership.",
      },
      start: {
        question: "When does my membership start?",
        answer:
          "On the day you pay. If you renew before your membership ends, your remaining days are added to the new one.",
      },
      installments: {
        question: "Can I pay in instalments?",
        answer:
          "Yes, on the {terms} memberships with {providers}. Approval and instalments follow the provider's terms.",
      },
      trial: {
        question: "Can I try the club before joining?",
        answer:
          "Yes. The trial is free, once per mobile number. Book it on the Free Trial page. Your ticket is valid for {days}.",
      },
      hours: {
        question: "What are the opening hours?",
        answer: "Club: {gym}. Pool: {pool}.",
      },
      difference: {
        question: "What is the difference between the memberships?",
        answer:
          "They all include the same facilities. They differ in duration, price and freeze days.",
      },
    },
  },
  announcement: { label: "Announcement", dismiss: "Dismiss announcement" },
  legal: {
    terms: {
      title: "Terms and conditions",
      metaDescription:
        "Terms of use for the Masar Al-Abtal website in Buraidah, and the terms for memberships, freezing and payment.",
    },
    returns: {
      title: "Returns and freeze policy",
      metaDescription:
        "The Masar Al-Abtal policy in Buraidah for freezing and upgrading a membership, and for payment errors.",
    },
    updated: "Last updated: {date}",
  },
  locationPage: {
    metaTitle: "Masar Al-Abtal location in Buraidah and directions",
    metaDescription:
      "The address of Masar Al-Abtal fitness club in Ar Rihab, Buraidah, with the map link, directions, opening hours and ways to contact us before you visit.",
    eyebrow: "Visit us in Buraidah",
    title: "Club location and directions",
    lead: "The club is in Ar Rihab, Buraidah. Open the map to start navigating from where you are.",
    addressTitle: "Address",
    plusCode: "Plus Code",
    mapAction: "Open in Google Maps",
    directionsAction: "Get directions",
    hoursTitle: "Opening hours",
    contactTitle: "Contact us before you visit",
    call: "Call the club",
    parkingTitle: "Parking",
    arrivalTitle: "On arrival",
    facilitiesTitle: "At the club",
    membershipsAction: "See memberships",
  },
  llms: { table: { plan: "Membership", duration: "Duration", price: "Total price" } },
  facilitiesPage: {
    metaTitle: "Gym with indoor pool, sauna and jacuzzi in Buraidah",
    metaDescription:
      "Life Fitness and Hammer Strength machines, functional training, group classes, an indoor pool, sauna, jacuzzi and steam, all included in your Masters Way membership in Buraidah.",
    title: "Club facilities",
    link: "See all facilities",
  },
  programs: {
    eyebrow: "Club programmes",
    includesTitle: "What the programme includes",
    priceTitle: "Price and booking",
    priceOnRequest:
      "Price on request. Message us on WhatsApp for the available packages and to arrange your start.",
    ask: "Ask on WhatsApp",
    stepsTitle: "How to start",
    steps: [
      { title: "Message us", line: "Tell us your goal on the club's WhatsApp." },
      { title: "See the packages", line: "We tell you what is available and the prices." },
      { title: "Start", line: "We agree a start date with you." },
    ],
    faqTitle: "Questions before you start",
    faqShared: [
      { question: "Who is it for?", answer: "Men aged {age} and over." },
      { question: "Where does it take place?", answer: "At the club: {address}." },
    ],
    faq: {
      personalTraining: {
        question: "Is my subscription with the coach or the club?",
        answer:
          "With Masters Way. If needed, the club may provide a substitute coach with suitable qualifications.",
      },
      rehab: {
        question: "Is this physiotherapy?",
        answer:
          "No. It is physical conditioning and a gradual return to sport with qualified coaches. Cases that need medical treatment are referred to a licensed health provider.",
      },
      swimming: {
        question: "How deep is the pool?",
        answer: "It slopes from {min} to {max} metres, and it is indoors.",
      },
    },
    guidesTitle: "Read before you start",
    locationLink: "Club location and directions",
    metaTitles: {
      personalTraining: "Personal training in Buraidah",
      rehab: "Sports rehab after injury in Buraidah",
      swimming: "Adult swimming lessons in Buraidah",
    },
  },
};
