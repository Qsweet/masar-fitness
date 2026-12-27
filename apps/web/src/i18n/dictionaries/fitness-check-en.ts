import type { FitnessCheckDictionary } from "./fitness-check-ar";

export const fitnessCheckEn: FitnessCheckDictionary = {
  title: "One-minute fitness check",
  lead: "6 quick questions. See your score, what really stops you, and how to start your first 4 weeks.",
  progress: "Question {step} of {total}",
  back: "Previous question",
  questions: {
    goal: {
      ask: "What do you want to change first?",
      options: {
        fat_loss: "Lose weight",
        muscle: "Build muscle and strength",
        fitness: "Get fitter and more active",
      },
    },
    days: {
      ask: "How many days did you train last week?",
      options: { zero: "None", one: "One day", some: "Two or three", many: "Four or more" },
    },
    stairs: {
      ask: "The lift is broken and you have three floors to climb. What happens?",
      options: {
        easy: "I arrive and keep talking",
        breath: "I arrive and need to catch my breath",
        stop: "I stop on the way",
      },
    },
    sitting: {
      ask: "How many hours do you sit on a normal day?",
      options: { low: "Less than 4", mid: "4 to 8", high: "More than 8" },
    },
    obstacle: {
      ask: "What usually stops you from keeping it up?",
      options: {
        time: "I don't have enough time",
        boredom: "I get bored quickly",
        knowledge: "I don't know what to do exactly",
        motivation: "I start strong, then the drive fades",
      },
    },
    slot: {
      ask: "Last one: when would you rather train?",
      options: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" },
    },
  },
  replies: {
    fat_loss: "Clear goal. Let's find your starting point.",
    muscle: "Strong choice. Let's find your starting point.",
    fitness: "Good choice. Let's see where you are now.",
    zero: "No problem. Starting from zero, you notice every session.",
    one: "One day is a start. We build on it.",
    some: "Good base. You are closer than you think.",
    many: "You already show up. Now we organise it.",
    easy: "Your breath keeps up.",
    breath: "Honest answer. We start from here.",
    stop: "Thanks for being honest. Your plan starts with fewer sessions at a comfortable pace.",
    low: "Your day has movement in it. That helps.",
    mid: "Moderate sitting. Short breaks make a difference.",
    high: "That is a lot of sitting. There is a simple fix.",
    time: "Then you need a shorter plan, not more time.",
    boredom: "Then the answer is variety, not pressure.",
    knowledge: "That is the easiest one to fix.",
    motivation: "Then we rely on the appointment, not the mood.",
  },
  result: {
    typeLabel: "Your type",
    scoreLabel: "Your score out of 100",
    bands: { start: "Starting point", base: "Good base", ready: "Ready to progress" },
    parts: { days: "Movement", stairs: "Breath", sitting: "Less sitting" },
    note: "Worked out from your answers only, as guidance. It is not a medical measurement.",
    strength: "Your strength",
    trap: "Your trap",
    fix: "What works for you",
    gainTitle: "Your quickest win this week",
    gains: {
      days: "Add just one session, on a fixed day.",
      stairs: "Walk 10 minutes at a pace where you can still talk, three times.",
      sitting: "Stand up for two minutes after every hour of sitting.",
      keep: "Keep your rhythm, and change just one exercise.",
    },
    share: "Challenge a friend",
    shareText:
      "I got “{type}” and scored {score} out of 100 on the Masters Way fitness check. What's your score? {url}",
    again: "Take it again",
  },
  types: {
    time: {
      name: "The Busy One",
      strength: "You respect your time and hate wasting it.",
      trap: "You wait for a free week that never comes.",
      fix: "A short session at a fixed time beats a long one you postpone.",
    },
    boredom: {
      name: "The Restless One",
      strength: "You learn fast and enjoy new things.",
      trap: "You repeat the same workout until you hate it.",
      fix: "A different workout each session, and one small goal a week.",
    },
    knowledge: {
      name: "The Undecided One",
      strength: "You ask before you start, and that is smart.",
      trap: "You jump between videos and machines without a plan.",
      fix: "One clear plan, and someone to correct your first session.",
    },
    motivation: {
      name: "The Strong Starter",
      strength: "Your drive is high and you know how to begin.",
      trap: "You give everything for a week, then stop for a month.",
      fix: "Start with less than you can do, and never miss two sessions in a row.",
    },
  },
  plan: {
    title: "Your first 4 weeks",
    week: "Week {week}",
    sessions: { two: "2 sessions", three: "3 sessions", four: "4 sessions" },
    themes: ["Fix the time", "Add a little", "Raise the challenge", "Measure the difference"],
    lines: {
      fat_loss: [
        "Walk 20 minutes at a pace where you can still talk, then light full-body machines.",
        "Walk 5 minutes more, and do two rounds of each machine.",
        "Swap walking for the bike once, and do three rounds.",
        "Repeat week one and notice how much easier it is.",
      ],
      muscle: [
        "6 full-body exercises, two rounds, at a weight you control.",
        "Same weight, three rounds.",
        "Add a little weight where it now feels easy.",
        "Write down your weights and compare them with week one.",
      ],
      fitness: [
        "15 minutes of light cardio, then stability and mobility work.",
        "20 minutes of cardio, with one faster minute in every five.",
        "Add one full-body strength session.",
        "Climb the three floors again and notice your breath.",
      ],
    },
    safety:
      "If you have a health condition or an injury, ask your doctor before you start. Stop and ask your doctor if you feel chest pain, dizziness or unusual breathlessness.",
  },
  gate: {
    congrats: "Congratulations!",
    title: "You’ve got a free training day",
    lead: "Get your pass online right now, along with the rest of your plan.",
    terms: "For men aged 18 and over, once per mobile number.",
    name: "Name",
    mobile: "Mobile number",
    submit: "Get my pass now",
    pending: "Preparing your pass…",
    privacy:
      "We keep your name, mobile, goal, time, training days and what stops you, to contact you about your visit or a membership. Your score and other answers never reach us.",
    plans: "See memberships",
  },
};
