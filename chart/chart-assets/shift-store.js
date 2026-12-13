(() => {
  "use strict";

  const key = "securescribe-demo-v2-session";
  const patients = Object.freeze([
    Object.freeze({ id: "SS-1086", name: "Evan Brooks", room: "203B", unit: "Behavioral health" }),
    Object.freeze({ id: "SS-1042", name: "Maya Rivera", room: "201A", unit: "Behavioral health" }),
    Object.freeze({ id: "SS-1123", name: "Nina Patel", room: "207A", unit: "Behavioral health" }),
  ]);

  function getPatient(id) {
    return patients.find((patient) => patient.id === id) ?? patients[0];
  }

  function localDate() {
    const now = new Date();
    const pad = (part) => String(part).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  // The shift advances only at scripted milestones, never with the presenter's wall clock.
  function today() { return records().shiftDate || localDate(); }
  function now() { return new Date(today() + "T" + (records().shiftTime || "06:45") + ":00"); }
  function advanceTo(time) {
    const current = records();
    if (current.runId !== documentRunId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time <= current.shiftTime) return;
    storeRecords({...current, shiftTime: time});
  }

  let memoryFallback = null;

  function records() {
    if (memoryFallback) return memoryFallback;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch {
      return {};
    }
  }

  function storeRecords(next) {
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  const navigationType = globalThis.performance?.getEntriesByType?.("navigation")[0]?.type;
  const navigation = globalThis.navigation;
  const traversalKey = "securescribe-demo-v2-history-entry";
  const departingKey = "securescribe-demo-v2-departing-entry";
  function consumeTraversal() {
    if (!navigation?.currentEntry) return true;
    try {
      const expected = sessionStorage.getItem(traversalKey);
      const departing = sessionStorage.getItem(departingKey);
      sessionStorage.removeItem(traversalKey);
      sessionStorage.removeItem(departingKey);
      return expected === navigation.currentEntry.key || departing === navigation.currentEntry.key;
    } catch {
      return false;
    }
  }
  // Browser session restoration also reports back_forward, but has no outgoing in-app traversal.
  const inAppTraversal = consumeTraversal();
  const restoredSession = navigationType === "back_forward" && !inAppTraversal;
  const previous = records();
  const copiedTab = navigationType === "navigate" && globalThis.opener && history.length === 1;
  function freshRecords() {
    const runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    return seedExamples({ runId, shiftTime: "06:45", shiftDate: localDate() });
  }
  // The unparameterized, shared URL is a new tour. Internal chart links include the patient.
  const sharedStart = navigationType === "navigate" && /\/(index\.html)?$/.test(location.pathname) && !location.search;
  const seeded = !previous.runId || restoredSession || copiedTab || sharedStart ? freshRecords() : seedExamples(previous);
  // A reload on any demo screen also retires conversations in cached worklists.
  const initial = navigationType === "reload"
    ? { ...seeded, chatRevision: (seeded.chatRevision ?? 0) + 1 }
    : seeded;
  if (initial !== previous && !storeRecords(initial)) memoryFallback = initial;
  const documentRunId = initial.runId;
  let chatRevision = initial.chatRevision ?? 0;

  function patientState(saved) {
    const drafts = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      entries: Array.isArray(saved?.entries) ? saved.entries : [],
      draft: saved?.draft ?? null,
      intakeDraft: saved?.intakeDraft ?? null,
      intake: saved?.intake ?? null,
      recordingConsent: typeof saved?.recordingConsent === "boolean" ? saved.recordingConsent : null,
      snapshotItems: Array.isArray(saved?.snapshotItems) ? saved.snapshotItems : [],
      personalized: Array.isArray(saved?.personalized) ? saved.personalized : [],
      captures: drafts(saved?.captures),
      followUpDrafts: drafts(saved?.followUpDrafts),
      correctionDrafts: drafts(saved?.correctionDrafts),
      handoff: saved?.handoff ?? null,
      note: saved?.note ?? null,
      timelineBackup: saved?.timelineBackup ?? null,
      timelineCleared: Boolean(saved?.timelineCleared),
    };
  }

  function read(id) {
    return patientState(records()[getPatient(id).id]);
  }

  function write(id, patch) {
    const patientId = getPatient(id).id;
    const changes = patch ?? id;
    const known = records();
    if (known.runId !== documentRunId) return false;
    const next = { ...known, [patientId]: patientState({ ...known[patientId], ...changes }) };
    if (memoryFallback) {
      memoryFallback = next;
      return false;
    }
    return storeRecords(next);
  }

  function documentLink(id, params = {}) {
    const query = new URLSearchParams({ patient: getPatient(id).id });
    for (const [name, value] of Object.entries(params)) {
      if (name !== "patient" && value != null && value !== "") query.set(name, value);
    }
    // Earlier V2 manual drafts and corrections keep their original editor.
    // All fresh notes open the shared waveform and typing workspace.
    const oldTask = params.followUp && read(id).followUpDrafts[params.followUp];
    const legacy = params.correct || params.resume || oldTask;
    return (legacy ? "documentation.html?" : "capture.html?") + query;
  }

  function resumableDraft(id) {
    const state = read(id);
    const candidates = [];
    const add = (draft, params, label) => {
      if (typeof draft?.text !== "string" || !draft.text.trim()) return;
      candidates.push({ draft, params, label, updatedAt: Date.parse(draft.updatedAt) || 0 });
    };
    add(state.draft, { resume: "1" }, state.draft?.review ? "Resume review" : "Resume draft");
    for (const [entryId, draft] of Object.entries(state.correctionDrafts)) {
      if (state.entries.some(entry => entry.id === entryId && entry.kind === "update"))
        add(draft, { correct: entryId }, "Resume correction");
    }
    for (const [entryId, draft] of Object.entries(state.followUpDrafts)) {
      if (state.entries.some(entry => entry.id === entryId && entry.followUp) &&
          !state.entries.some(entry => entry.followUpTo === entryId))
        add(draft, { followUp: entryId }, "Resume reassessment");
    }
    return candidates.sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  }

  function captureLink(id, params = {}) {
    return "capture.html?" + new URLSearchParams({patient: id, ...params});
  }
  function activeDraft(id) {
    const state = read(id);
    const manual = resumableDraft(id);
    const options = [];
    if (manual) options.push({...manual, href:documentLink(id,{ ...manual.params,mode:"manual" })});
    if (!state.intake && (state.intakeDraft || state.draft) && !manual) {
      options.push({label:"Resume intake", href:state.intakeDraft?.capture
        ? captureLink(id,{scenario:"intake"}) : documentLink(id,{mode:"manual",resume:"1"}), updatedAt:0});
    }
    for (const draft of Object.values(state.captures)) {
      if (draft.correct && !state.entries.some(e => e.id === draft.correct)) continue;
      if (!draft.correct && draft.followUp && !globalThis.SecureScribeEngine.openFollowUps(state.entries).some(f => f.entryId === draft.followUp)) continue;
      const params = draft.correct ? {correct:draft.correct} : draft.followUp ? {followUp:draft.followUp} : {};
      options.push({label:draft.review?.open ? "Resume review" : draft.correct ? "Resume correction" : draft.scenario === "intake" ? "Resume intake" : "Resume reassessment",
        href:captureLink(id,params), updatedAt:Date.parse(draft.updatedAt)});
    }
    return options.sort((a,b) => b.updatedAt - a.updatedAt)[0] || null;
  }

  function actionLink(id, entryId) {
    const state = read(id);
    if (!entryId) {
      const resume = activeDraft(id);
      if (resume) return resume.href;
      if (globalThis.Intake.needed(state)) return state.recordingConsent === false
        ? documentLink(id,{mode:"manual"}) : captureLink(id,{scenario:"intake"});
    }
    const params = entryId ? {followUp:entryId} : {};
    const task = state.entries.find(entry => entry.id === entryId);
    if (!state.recordingConsent || state.followUpDrafts[entryId] || (task && task.followUp?.key !== "anxiety")) {
      return documentLink(id,{...params, mode:"manual"});
    }
    if (entryId && !state.captures[entryId]) params.play = "1";
    return captureLink(id,params);
  }

  function clearTimeline(id) {
    const current = read(id);
    return write(id, { entries: current.entries.filter(entry => entry.kind === "starting"),
      captures: {}, followUpDrafts: {}, correctionDrafts: {}, handoff: null,
      timelineCleared: true,
      timelineBackup: [...(current.timelineBackup || []), ...current.entries.filter(entry => entry.kind !== "starting")] });
  }

  function restoreTimeline(id) {
    const current = read(id);
    const ids = new Set(current.entries.map(entry => entry.id));
    return write(id, { entries: [...current.entries, ...(current.timelineBackup || []).filter(entry => !ids.has(entry.id))], timelineBackup: null, timelineCleared: false });
  }

  function seedExamples(existing) {
    const engine = globalThis.SecureScribeEngine;
    if (!engine) return existing;
    const charts = [
      {
        id: "SS-1086", recordingConsent: true,
        baseline: { orientation: "Alert and oriented ×4", behavior: "Calm and cooperative", mood: "Anxious", anxiety: "4/10" },
        personalized: [{ id: "cognition", label: "Cognition and processing speed", value: "Takes extra time to process multi-step questions.", aliases: ["Cognition", "Processing speed"] }],
        notes: [
          ["06:15", "Evan requested a written outline of the morning plan. Anxiety reassessment planned for 6:45 AM."],
        ],
      },
      {
        id: "SS-1123", recordingConsent: true,
        baseline: { orientation: "Alert and oriented ×4", behavior: "Engaged and cooperative", mood: "Hopeful", anxiety: "2/10" },
        personalized: [{ id: "evening-routine", label: "Evening routine", value: "Reads before bed and prefers to keep her book within reach.", aliases: ["Bedtime routine"] }],
        notes: [
          ["05:55", "Nina requested a mystery novel and described reading before bed as part of her usual routine."],
          ["06:20", "Nina wrote down questions for rounds and asked to keep her notebook at the bedside."],
        ],
      },
    ];
    let seeded = existing;
    const date = existing.shiftDate;
    for (const chart of charts) {
      if (existing[chart.id]) continue;
      const baseline = engine.makeStartingEntry(chart.baseline, "05:45", date);
      baseline.source = "Sample chart";
      const notes = chart.notes.map(([time, text]) => engine.makeUpdateEntry({
        text, time, date, narrative: [text], source: "Sample chart",
      }));
      if (chart.id === "SS-1086") {
        notes[0].followUp = {key:"anxiety",dueAt:date + "T06:45",owner:"Assigned nurse"};
      }
      if (seeded === existing) seeded = { ...existing };
      seeded[chart.id] = patientState({ entries: [baseline, ...notes], personalized: chart.personalized, recordingConsent: chart.recordingConsent });
    }
    return seeded;
  }

  function resetDemo() {
    if (!storeRecords(freshRecords())) return false;
    memoryFallback = null;
    globalThis.Chartside?.publish("reset");
    return true;
  }

  const firstChart = "./?patient=" + patients[0].id;
  function openFirstChart() {
    document.documentElement.hidden = true;
    location.replace(firstChart);
  }

  globalThis.ShiftStore = { key, patients, getPatient, read, write, documentLink, today, now, advanceTo, activeDraft, actionLink, resumableDraft, clearTimeline, restoreTimeline, resetDemo };

  if (navigation?.currentEntry) {
    const screens = ["./", "./index.html", "./documentation.html", "./handoff.html", "./capture.html"].map(path => new URL(path, location.href).pathname);
    let leavingDemo = false;
    function trackNavigation(event) {
      if (event.destination.sameDocument || event.signal.aborted) return;
      const target = new URL(event.destination.url);
      leavingDemo = target.origin !== location.origin || !screens.includes(target.pathname);
      if (!leavingDemo) {
        try {
          if (event.navigationType === "traverse") sessionStorage.setItem(traversalKey, event.destination.key);
          // Back can run before the next document has even installed its navigation listeners.
          else if (event.navigationType !== "reload") sessionStorage.setItem(departingKey, navigation.currentEntry.key);
        } catch { /* Temporary storage unavailable. */ }
      }
    }
    navigation.addEventListener("navigate", trackNavigation);
    if (window.pendingChartNavigation) {
      trackNavigation(window.pendingChartNavigation);
      delete window.pendingChartNavigation;
    }
    globalThis.addEventListener("pagehide", () => {
      // Toolbar refresh can fire pagehide without a preceding navigate event.
      if (leavingDemo && records().runId === documentRunId) {
        try { sessionStorage.removeItem(key); } catch { /* Temporary storage unavailable. */ }
      }
      leavingDemo = false;
    });
  }
  globalThis.addEventListener?.("pageshow", event => {
    const chat = document.getElementById("quill-form");
    if (!event.persisted) {
      if (navigationType === "reload") chat?.reset();
      return;
    }
    consumeTraversal();
    const current = records();
    if (current.runId !== documentRunId) {
      event.stopImmediatePropagation();
      openFirstChart();
    } else if ((current.chatRevision ?? 0) !== chatRevision) {
      chatRevision = current.chatRevision ?? 0;
      chat?.reset();
    }
  });

  // A history entry can outlive the run whose forms and dialogs it displayed.
  const historyRun = globalThis.history?.state?.secureScribeV2Run;
  const staleHistory = navigationType === "back_forward" && historyRun !== documentRunId;
  if (staleHistory) {
    openFirstChart();
  } else if (globalThis.history?.replaceState) {
    history.replaceState({ ...history.state, secureScribeV2Run: documentRunId }, "");
  }
})();
