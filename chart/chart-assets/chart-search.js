function demoPin(id) {
  return ({'SS-1086':'Prefers a written schedule at the bedside.', 'SS-1042':'Prefers her sketchbook at the bedside.', 'SS-1123':'Prefers her book at the bedside.'})[id];
}
globalThis.ChartSearch = (() => {
  function snapshotItems(patientId, state) {
    const pins = (state.snapshotItems || []).map((item, index) => ({
      key: "pinned", title: item.title, text: item.text, source: item.source || "Pinned context",
      targetId: item.id ? "snapshot-pin-" + item.id : "snapshot-pin-index-" + index,
    }));
    const criteria = Intake.currentCriteria(state).map((item, index) => ({
      key: item.id, title: item.label, text: item.value, aliases: item.aliases, source: "Personalized baseline",
      targetId: "snapshot-baseline-" + index,
    }));
    const profile = PatientContext.read(patientId, state);
    const fields = PatientContext.groups.flatMap(([, group]) => group.map(([key, title]) => ({
      key, title, text: profile[key], targetId: "snapshot-field-" + key, source: state.intake?.values ? "Saved intake" : "Sample patient context",
    })));
    return [...pins, ...criteria, ...fields].filter(item => typeof item.text === "string" && item.text.trim());
  }
  // The sample chat retrieves only the current patient's visible snapshot text.
  const topics = [
    [/\b(contact|call|reach|family|support|brother|sister|emergency contact)\b/, ["support"]],
    [/\b(helps?|coping|cope|calm|soothe|comfort|overwhelmed|de-escalate)\b/, ["coping", "stress", "approach"]],
    [/\b(trigger\w*|stress\w*|warning signs?)\b/, ["stress"]],
    [/\b(communication|communicate|speak|talk|approach)\b/, ["approach", "access", "cognition"]],
    [/\b(hobbies|interests?|likes?|enjoy|activities)\b/, ["interests"]],
    [/\b(goals?|priorities)\b/, ["goals"]],
    [/\b(living|live|lives|housing)\b/, ["living"]],
    [/\b(baseline|personalized)\b/, ["baseline"]],
    [/\b(pins?|pinned|preferences?)\b/, ["pinned", "approach"]],
    [/\b(pronouns?|preferred name)\b/, ["identity"]],
  ];
  const skip = new Set("what when where have does with their about this that tell should patient patients please from take takes taking".split(" "));
  function search(id, state, question) {
    const query = question.toLowerCase();
    const terms = new Set(query.match(/[a-z0-9-]+/g) || []);
    const otherPatient = ShiftStore.patients.some(patient => patient.id !== id &&
      [patient.id, ...patient.name.split(" ")].some(name => terms.has(name.toLowerCase())));
    if (otherPatient) return [];
    const items = snapshotItems(id, state);
    const keys = topics.filter(([pattern]) => pattern.test(query)).flatMap(([, keys]) => keys);
    const matches = keys.flatMap(key => items.filter(item => key === "baseline"
      ? item.targetId.startsWith("snapshot-baseline-") : item.key === key));
    const patientNames = ShiftStore.getPatient(id).name.toLowerCase().split(" ");
    const words = [...terms].filter(word => word.length > 3 && !skip.has(word) && !patientNames.includes(word));
    for (const item of items) {
      const detail = [item.title, item.text, ...(item.aliases || [])].join(" ").toLowerCase().split(/[^a-z0-9-]+/);
      if (words.some(word => detail.includes(word))) matches.push(item);
    }
    return [...new Set(matches)].slice(0, 3);
  }

  return {
    route(question) {
      const addition = question.match(/^(?:add to snapshot|pin)\s*:\s*(.*)$/i);
      if (addition) return {intent:'add', title:'Bedside preference', text:addition[1]};
      return {intent:'search', query:question};
    },
    search,
  };
})();
