"use strict";

// Demo nursing intake. Values are confirmed by the nurse before they become chart context.
globalThis.Intake = (() => {
  const sections = [
    ["Admission & history", [
      ["admission", "Reason for admission"],
      ["course", "Onset and recent changes"],
      ["history", "Psychiatric diagnoses and treatment history"],
      ["medical", "Medical history and active concerns"],
      ["allergies", "Allergies and reactions"],
      ["medications", "Medication reconciliation and last doses"],
      ["substances", "Substance use and withdrawal concerns"],
      ["sources", "Information sources and collateral"],
    ]],
    ["Objective baseline", [
      ["orientation", "Orientation"],
      ["behavior", "Behavior"],
      ["mood", "Mood"],
      ["anxiety", "Anxiety"],
    ]],
    ["Mental status & daily functioning", [
      ["appearance", "Appearance and motor activity"],
      ["affect", "Affect"],
      ["speech", "Speech and communication"],
      ["cognition", "Cognition and processing speed"],
      ["thought", "Thought process and content"],
      ["perception", "Perceptual experiences"],
      ["insight", "Insight and judgment"],
      ["sleep", "Usual sleep pattern"],
      ["intake", "Appetite and hydration"],
      ["function", "Daily living, mobility and assistance"],
    ]],
    ["Safety & immediate care", [
      ["si", "Suicidal ideation", "Record current findings, including intent and plan when assessed, and distinguish them from history."],
      ["selfHarm", "Self-harm and attempt history"],
      ["harm", "Thoughts of harming others"],
      ["stress", "Triggers and early warning signs"],
      ["safety", "Protective factors and immediate safety plan"],
      ["physical", "Vital signs, pain and physical screening"],
      ["plan", "Initial care plan and follow-up"],
    ]],
    ["Patient snapshot", [
      ["identity", "Preferred name and pronouns"],
      ["access", "Language and access needs"],
      ["approach", "Communication preferences"],
      ["coping", "Coping strategies and comfort items"],
      ["interests", "Strengths, interests and routines"],
      ["support", "Support people and contact preferences"],
      ["living", "Living situation and responsibilities"],
      ["culture", "Cultural and spiritual preferences"],
      ["goals", "Patient priorities and goals"],
    ]],
  ];
  const exampleValues = {
    "Reason for admission": "Increased anxiety and disrupted sleep.",
    "Onset and recent changes": "Sleep shortened over the last week.",
    "Orientation": "Alert and oriented ×4.",
    "Behavior": "Calm and cooperative.",
    "Mood": "Anxious.",
    "Anxiety": "4/10.",
    "Cognition and processing speed": "Takes extra time with multi-step questions.",
    "Usual sleep pattern": "Reads before bed and typically sleeps seven hours.",
    "Preferred name and pronouns": "Maya Rivera, she/her.",
    "Language and access needs": "Prefers English for care discussions.",
    "Communication preferences": "Ask one question at a time and allow a pause.",
    "Coping strategies and comfort items": "Sketching and quiet walks.",
    "Strengths, interests and routines": "Draws in a sketchbook after dinner.",
    "Support people and contact preferences": "Ask Maya before calling her sister.",
    "Psychiatric diagnoses and treatment history": "Reports outpatient therapy for anxiety.",
    "Medical history and active concerns": "Reports no active medical concerns.",
    "Allergies and reactions": "Reports no known allergies.",
    "Medication reconciliation and last doses": "Reports no scheduled home medications.",
    "Substance use and withdrawal concerns": "Reports no recent substance use.",
    "Information sources and collateral": "Patient interview and available chart.",
    "Appearance and motor activity": "Neat appearance, seated comfortably.",
    "Affect": "Congruent with stated mood.",
    "Speech and communication": "Clear speech at conversational volume.",
    "Thought process and content": "Linear and goal-directed.",
    "Perceptual experiences": "Denies hallucinations.",
    "Insight and judgment": "Identifies anxiety triggers and asks for support.",
    "Appetite and hydration": "Reports regular meals and fluid intake.",
    "Daily living, mobility and assistance": "Independent with daily activities.",
    "Suicidal ideation": "Denies current suicidal thoughts, intent, or plan.",
    "Self-harm and attempt history": "Denies prior attempts or self-harm.",
    "Thoughts of harming others": "Denies thoughts of harming others.",
    "Triggers and early warning signs": "Crowded rooms and difficulty settling.",
    "Protective factors and immediate safety plan": "Names family support and agrees to alert staff with concerns.",
    "Vital signs, pain and physical screening": "No pain reported during intake.",
    "Initial care plan and follow-up": "Offer quiet space and review sleep routine.",
    "Living situation and responsibilities": "Lives with a roommate.",
    "Cultural and spiritual preferences": "No preferences identified during intake.",
    "Patient priorities and goals": "Rebuild a consistent bedtime routine."
  };
  const fields = sections.flatMap(([, items]) => items);
  const objective = new Set(sections[1][1].map(([key]) => key));
  const snapshot = new Set([...sections.at(-1)[1].map(([key]) => key), "stress", "safety", "function"]);
  const personalChoices = new Set(sections.slice(2).flatMap(([, items]) => items.map(([key]) => key)));
  const shortLabels = {
    cognition: ["Cognition", "Processing speed"], thought: ["Thought process"], si: ["SI"],
    approach: ["Communication"], identity: ["Preferred name"], support: ["Support"],
    coping: ["What helps"], interests: ["Interests"], stress: ["Triggers"], goals: ["Goals"],
  };

  function namedFindings(text, labels) {
    const source = String(text);
    const names = labels.filter(Boolean).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!names.length) return [];
    const headings = new RegExp("(?:^|[\\r\\n;]|(?<=[.!?])(?=\\s))[\\t ]*(?:" + names.join("|") + ")[\\t ]*:[\\t ]*", "gi");
    return Array.from(source.matchAll(headings)).flatMap(heading => {
      const sourceStart = heading.index + heading[0].length;
      const value = source.slice(sourceStart).match(/^[^\r\n;]*?(?:[.!?](?=\s)|(?=[;\r\n]|$))/)[0].trimEnd();
      return value ? [{ value, evidence: value, sourceStart }] : [];
    });
  }

  function namedValues(text, labels) {
    return namedFindings(text, labels).map(item => item.value);
  }

  function suggestions(text, facts, review = globalThis.DemoRecognition?.parse(text)) {
    const observations = facts?.length ? facts : review?.facts || [];
    // Copy only explicit wording. A safety statement is never summarized or
    // interpreted as a negative assessment for other domains.
    const suicide = (review?.safety || []).filter(line =>
      /\b(?:suicid\w*|s[./ ]?i)\b/i.test(line) &&
      !/\b(?:history|historical|previous|prior|past|attempts?|yesterday|last week)\b/i.test(line));

    const labeled = new Map();
    for (const line of String(text).split(/\r?\n/)) {
      const match = line.match(/^\s*([^:]+):\s*(.*?)\s*$/);
      if (!match?.[2]) continue;
      const label = match[1].trim().toLowerCase();
      const values = labeled.get(label) || [];
      values.push(match[2]);
      labeled.set(label, values);
    }
    return Object.fromEntries(fields.flatMap(([key, label]) => {
      const matches = [label, ...(shortLabels[key] || [])].flatMap(name => labeled.get(name.toLowerCase()) || []);
      const values = [...new Set(matches)];
      if (key === "anxiety" && review?.conflict) return [];
      if (!values.length && key === "si") values.push(...new Set(suicide));
      if ((objective.has(key) || key === "sleep") && !values.length) {
        values.push(...new Set(observations.filter(fact => fact.key === key).map(fact => fact.value)));
      }
      // Conflicting or oversized findings are left for manual review.
      return values.length === 1 && values[0].length <= 600 ? [[key, values[0]]] : [];
    }));
  }

  // Apply the nurse's explicit checklist edits to matching labeled lines only.
  // Additional narrative is kept intact, and the entry stores the raw source too.
  function reviewedText(text, overrides) {
    const remaining = new Map(fields.filter(([key]) => overrides[key]?.trim()));
    if (!remaining.size) return text;
    const result = text.split("\n").map(line => {
      const heading = line.match(/^\s*([^:]+):\s*/);
      if (!heading) return line;
      const label = heading[1].trim().toLowerCase();
      const field = fields.find(([key, name]) =>
        [name, ...(shortLabels[key] || [])].some(item => item.toLowerCase() === label));
      if (!field || !remaining.has(field[0])) return line;
      const [key] = field;
      remaining.delete(key);
      return heading[0] + overrides[key].trim();
    });
    for (const [key, label] of remaining) result.push(label + ": " + overrides[key].trim());
    return result.join("\n");
  }

  function personalized(values, tracked) {
    return fields.filter(([key]) => personalChoices.has(key) && tracked[key] && values[key]?.trim())
      .map(([key, label]) => ({ id: key, label, value: values[key].trim(), aliases: shortLabels[key] || [] }));
  }

  const suggestedTracking = { cognition: true };

  function restoreDraft(saved) {
    const draft = structuredClone(saved || {});
    return { ...draft, values: draft.values || {}, tracked: draft.tracked || {}, custom: Array.isArray(draft.custom) ? draft.custom : [] };
  }

  function draftCriteria(values, tracked, draft) {
    const suggested = personalized(values, tracked).map(item => ({ ...item, ...draft.criterionEdits?.[item.id] }));
    const items = [...suggested, ...draft.custom];
    const order = new Map((draft.criterionOrder || []).map((id, index) => [id, index]));
    return items.sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size));
  }

  function updateDraftCriteria(draft, before, next) {
    const tracked = { ...draft.tracked };
    const criterionEdits = { ...draft.criterionEdits };
    const byId = new Map(next.map(item => [item.id, item]));
    for (const prior of before.filter(item => personalChoices.has(item.id))) {
      const updated = byId.get(prior.id);
      if (!updated) {
        tracked[prior.id] = false;
        delete criterionEdits[prior.id];
        continue;
      }
      const overrides = { ...criterionEdits[prior.id] };
      for (const key of ["label", "value", "aliases"]) {
        if (JSON.stringify(updated[key]) !== JSON.stringify(prior[key])) overrides[key] = updated[key];
      }
      if (Object.keys(overrides).length) criterionEdits[prior.id] = overrides;
    }
    return { ...draft, tracked, criterionEdits, custom: next.filter(item => !personalChoices.has(item.id)),
      criterionOrder: next.map(item => item.id) };
  }

  function currentCriteria(state) {
    const saved = state.personalized || [];
    if (saved.length || !state.intake || state.intake.tracked) return saved;
    return personalized(state.intake.values || {}, suggestedTracking);
  }

  function needed(state) {
    return !state.intake && !state.entries.some(entry => entry.kind === "starting" && entry.source === "Sample chart");
  }

  function savedPatch(chart, entries, entry, values, criteria, at, now) {
    entry.intake = values;
    const old = entries.find(item => item.kind === 'starting' && item.intakeNoteId === entry.id);
    const initial = Object.fromEntries(Object.entries(values).filter(([key]) => objective.has(key)));
    const reference = SecureScribeEngine.makeStartingEntry(initial, at.time, at.date, old?.enteredAt || now);
    if (old) reference.id = old.id;
    reference.intakeNoteId = entry.id;
    // Later nurse changes to tracked criteria take precedence over an intake correction.
    const personalized = chart.intake && JSON.stringify(chart.intake.criteria) !== JSON.stringify(chart.personalized)
      ? chart.personalized : criteria;
    return {
      entries:[...entries.filter(item => item !== old && item.source !== 'Mock baseline'), reference],
      intake:{values, entryId:entry.id, tracked:true, criteria}, intakeDraft:null, personalized
    };
  }

  return { savedPatch, reviewedText, exampleValues, sections, fields, objective, snapshot, personalChoices, namedFindings, namedValues, suggestions, personalized, suggestedTracking,
    restoreDraft, draftCriteria, updateDraftCriteria, currentCriteria, needed };
})();
