"use strict";

globalThis.PatientContext = (() => {
  const sample = {
    "SS-1086": {
      identity: "Evan Brooks · he/him",
      approach: "Use straightforward language and offer a written outline before discussing changes.",
      coping: "Short walks, headphones, and time to process before responding.",
      interests: "Repairs bikes and likes working with his hands.",
      support: "Prefers his brother Jordan to be contacted for practical arrangements.",
      living: "Lives alone and works early shifts at a repair shop.",
      stress: "Several people talking at once. A one-to-one check-in helps him re-engage.",
      goals: "Wants a manageable plan for returning to work.",
    },
    "SS-1123": {
      identity: "Nina Patel · she/her",
      approach: "Ask before moving her belongings and give advance notice of room changes.",
      coping: "Reading, music, and a quiet place to call home.",
      interests: "Gardening and mystery novels. Likes to write questions down before rounds.",
      support: "Ask Nina whom she wants involved before contacting family.",
      access: "Prefers English for care discussions. Ask if she wants an interpreter for family meetings.",
      goals: "Wants to rebuild a steady sleep and meal routine."
    }
  };

  const groups = [
    ["Communication & access", [["identity", "How to address"], ["approach", "How to approach"], ["access", "Access needs"], ["culture", "Cultural and spiritual preferences"]]],
    ["What helps", [["coping", "Coping strategies"], ["stress", "Triggers and early signs"], ["safety", "Safety and protective factors"], ["function", "Daily assistance"]]],
    ["Life & support", [["support", "Support people"], ["living", "Home and responsibilities"], ["interests", "Interests and routines"], ["goals", "Patient priorities"]]],
  ];

  function read(id, state) {
    const saved = state.intake?.values;
    if (saved) return Object.fromEntries(Object.entries(saved).filter(([key]) => Intake.snapshot.has(key)));
    return sample[id] || {};
  }

  function quickNote(id, state) {
    const profile = read(id, state);
    return profile.approach || profile.coping || "";
  }

  return { read, quickNote, groups };
})();
