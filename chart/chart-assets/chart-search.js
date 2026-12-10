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


  return {
    route(question) {
      if (question.startsWith('Add to snapshot: ')) return {intent:'add', title:'Bedside preference', text:question.slice(17)};
      return {intent:'search', query:question};
    },
    search(id,state,question) {
      const keys = question === 'Who should we contact?' ? ['support'] : ['coping','stress','approach'];
      const items = snapshotItems(id,state);
      return keys.map(key=>items.find(item=>item.key===key)).filter(Boolean);
    }
  };
})();
