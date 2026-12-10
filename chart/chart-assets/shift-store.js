(() => {
  "use strict";

  const key = "securescribe-brown-chart-v1";
  for (const previousKey of ["securescribe-demo-v1", "securescribe-shift-v2"]) {
    try { globalThis.localStorage?.removeItem(previousKey); } catch { /* Browser storage may be disabled. */ }
  }
  const patients = Object.freeze([
    Object.freeze({ id: "SS-1042", name: "Maya Rivera", room: "201A", unit: "Behavioral health" }),
    Object.freeze({ id: "SS-1086", name: "Evan Brooks", room: "203B", unit: "Behavioral health" }),
    Object.freeze({ id: "SS-1123", name: "Nina Patel", room: "207A", unit: "Behavioral health" }),
  ]);

  function getPatient(id) {
    return patients.find((patient) => patient.id === id) ?? patients[0];
  }

  function today() {
    const now = new Date();
    const pad = (part) => String(part).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
  const traversalKey = "securescribe-brown-history-entry";
  const departingKey = "securescribe-brown-departing-entry";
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
    return seedExamples({ runId });
  }
  const seeded = !previous.runId || restoredSession || copiedTab ? freshRecords() : seedExamples(previous);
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
    return `documentation.html?${query}`;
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

  function clearTimeline(id) {
    const current = read(id);
    return write(id, { entries: current.entries.filter(entry => entry.kind === "starting"),
      followUpDrafts: {}, correctionDrafts: {}, handoff: null,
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
          ["00:10", "Patient asked to review the day's plan in writing. Written outline provided. He asked to revisit the plan after he had time to read it."],
          ["00:25", "Patient returned for a one-to-one check-in and identified headphones and a quiet space as helpful when the unit is busy."],
        ],
      },
      {
        id: "SS-1123", recordingConsent: true,
        baseline: { orientation: "Alert and oriented ×4", behavior: "Engaged and cooperative", mood: "Hopeful", anxiety: "2/10" },
        personalized: [{ id: "evening-routine", label: "Evening routine", value: "Reads before bed and prefers to keep her book within reach.", aliases: ["Bedtime routine"] }],
        notes: [
          ["00:05", "Nina requested a mystery novel and described reading before bed as part of her usual routine."],
          ["00:15", "Nina wrote down questions for rounds and asked to keep her notebook at the bedside."],
        ],
      },
    ];
    let seeded = existing;
    const date = today();
    for (const chart of charts) {
      if (existing[chart.id]) continue;
      const baseline = engine.makeStartingEntry(chart.baseline, "00:00", date);
      baseline.source = "Sample chart";
      const notes = chart.notes.map(([time, text]) => engine.makeUpdateEntry({
        text, time, date, narrative: [text], source: "Sample chart",
      }));
      if (seeded === existing) seeded = { ...existing };
      seeded[chart.id] = patientState({ entries: [baseline, ...notes], personalized: chart.personalized, recordingConsent: chart.recordingConsent });
    }
    return seeded;
  }

  function resetDemo() {
    if (!storeRecords(freshRecords())) return false;
    memoryFallback = null;
    return true;
  }

  const firstIntake = "./?patient=" + patients[0].id;
  function openFirstIntake() {
    document.documentElement.hidden = true;
    location.replace(firstIntake);
  }

  globalThis.ShiftStore = { key, patients, getPatient, read, write, documentLink, today, resumableDraft, clearTimeline, restoreTimeline, resetDemo };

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
      openFirstIntake();
    } else if ((current.chatRevision ?? 0) !== chatRevision) {
      chatRevision = current.chatRevision ?? 0;
      chat?.reset();
    }
  });

  // A history entry can outlive the run whose forms and dialogs it displayed.
  const historyRun = globalThis.history?.state?.secureScribeRun;
  const staleHistory = navigationType === "back_forward" && historyRun !== documentRunId;
  if (staleHistory) {
    openFirstIntake();
  } else if (globalThis.history?.replaceState) {
    history.replaceState({ ...history.state, secureScribeRun: documentRunId }, "");
  }
})();
