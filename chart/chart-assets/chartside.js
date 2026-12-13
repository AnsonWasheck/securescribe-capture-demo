(() => {
  "use strict";

  const engine = window.SecureScribeEngine;
  const get = id => document.getElementById(id);
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const dateLabel = new Intl.DateTimeFormat("en-US", {month:"short", day:"numeric", year:"numeric"});
  let patientId, today, notice;

  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
  const day = value => dateLabel.format(new Date(value + "T12:00:00"));
  const stamp = item => (item.date && item.date !== today ? day(item.date) + " · " : "") + engine.formatTime(item.time);
  const dateTime = item => item.date + "T" + item.time;
  const time = item => '<time datetime="' + escape(dateTime(item)) + '">' + escape(stamp(item)) + '</time>';
  const empty = message => '<p class="empty">' + escape(message) + '</p>';
  const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';

  function header(symbol, title, extra = "") {
    return '<header class="heading"><h2>' + icon(symbol) + escape(title) + '</h2>' + extra + '</header>';
  }
  function view(panel, label) {
    return '<button type="button" data-view="' + panel + '">' + label + ' <span aria-hidden="true">→</span></button>';
  }
  function selectTab(name, focus = false) {
    for (const tab of tabs) {
      const key = tab.getAttribute("aria-controls");
      const active = name === key;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      get(key).hidden = !active;
    }
    if (focus) get("tab-" + name).focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab.getAttribute("aria-controls")));
    tab.addEventListener("keydown", event => {
      const next = {ArrowLeft:index - 1, ArrowRight:index + 1, Home:0, End:tabs.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectTab(tabs[(next + tabs.length) % tabs.length].getAttribute("aria-controls"), true);
    });
  });
  get("chart").addEventListener("click", event => {
    const button = event.target.closest("button[data-view]");
    if (button) selectTab(button.dataset.view, true);
  });
  get("view-entry").addEventListener("click", () => {
    const record = Array.from(get("history").querySelectorAll("details")).find(el => el.dataset.id === notice?.id);
    if (!record) return;
    selectTab("history");
    record.open = true;
    record.querySelector("summary").focus();
    record.scrollIntoView({block:"nearest"});
  });

  function title(entry) {
    if (entry.intake) return "Admission intake";
    if (entry.kind === "starting") return "Baseline assessment";
    if (entry.followUpTo || entry.kind === "reassessment") return "Reassessment";
    return "Nursing note";
  }
  function label(entry) {
    if (entry.correctedAt) return "Corrected";
    if (entry.approvedNote) return "Approved";
    return "On file";
  }
  function narrative(entry) {
    if (entry.kind === "starting") {
      return entry.facts.map(fact => fact.label + " · " + fact.value).join("\n");
    }
    return entry.approvedNote || entry.text || engine.shiftNote([entry]);
  }
  function renderNote(entry) {
    const meta = entry ? '<p class="meta">' + (entry.savedTime ? "Encounter" : label(entry)) + ' · ' + time(entry) + '</p>' : '';
    const heading = header("note", entry?.intake ? "Admission note" : "Nursing note", meta);
    if (!entry) return heading + empty("No nursing notes on file.");
    const body = '<p class="note-body">' + escape(narrative(entry)) + '</p>';
    if (!entry.intake) return heading + body;
    return heading + '<div class="intake-link">Admission intake recorded.' + view("intake","View intake") +
      '</div><details><summary>Approved note</summary>' + body + '</details>';
  }

  // Each cell keeps its own assessment time. A reference never fills a missing current value.
  function collect(state, now) {
    const {entries} = state;
    const records = entries.filter(entry => !entry.intakeNoteId)
      .reverse().sort((a,b) => dateTime(b).localeCompare(dateTime(a)));
    const baseline = engine.baselineReference(entries,today,now.toTimeString().slice(0,5));
    const references = new Map((baseline?.facts || []).map(fact => [fact.key, fact]));
    for (const item of state.personalized || []) {
      if (!references.has(item.id)) references.set(item.id, item);
    }
    const findings = new Map();
    const care = [];
    const updates = entries.filter(entry => entry.kind !== "starting" && !entry.intake);
    const index = new Map(updates.map(entry => [entry.id,entry]));
    for (const event of engine.timeline(updates)) {
      if (baseline && event.occurredAt < dateTime(baseline)) continue;
      const entry = index.get(event.entryId);
      const add = fact => {
        const row = {label:fact.label,value:fact.value || fact.text,date:event.date,time:event.time,id:entry.id};
        if (fact.kind === "intervention" || fact.kind === "response" || fact.kind === "event") {
          if (fact.kind === "intervention") row.label = "Intervention";
          if (fact.kind === "response") row.label = "Patient response";
          care.push(row);
        } else if (fact.key) {
          findings.set(fact.key,row);
        }
      };
      for (const fact of event.facts) add(fact);
      if (event.occurredAt === dateTime(entry)) {
        for (const finding of entry.personalizedFindings || []) add(finding);
        if (entry.request) add({kind:"event", label:"Patient request", value:entry.request});
      }
    }
    const keys = new Set([...findings.keys(), ...references.keys()]);
    const rows = Array.from(keys, key => ({key, current:findings.get(key), reference:references.get(key)}));
    const priority = row => (row.current ? 0 : 2) + (row.key === "anxiety" ? 0 : 1);
    rows.sort((a,b) => priority(a) - priority(b));
    return {records,baseline,rows,care};
  }

  function flowTable(rows, baseline) {
    if (!rows.length) return empty("No assessments on file.");
    const body = rows.map(({key,reference,current}) => {
      const changed = current && current.id === notice?.id;
      const name = current?.label || reference.label;
      const numeric = key === "anxiety" && current && /^(?:[0-9]|10)\/10$/.test(current.value);
      const result = !current ? "—" : numeric ? '<strong>' + escape(current.value) + '</strong>' : escape(current.value);
      return '<tr' + (changed ? ' class="updated"' : '') + '><th scope="row">' + escape(name) + '</th>' +
        '<td>' + escape(reference?.value || "—") + '</td><td class="latest">' + result +
        (current ? time(current) : '') + '</td></tr>';
    }).join("");
    const when = baseline ? time(baseline) : "";
    return '<table aria-label="Assessment flowsheet"><thead><tr><th scope="col">Finding</th>' +
      '<th scope="col">Baseline ' + when + '</th><th scope="col">Latest assessment</th></tr></thead><tbody>' +
      body + '</tbody></table>' + (rows.some(row => !row.current || !row.reference) ?
        '<p class="legend">— &nbsp;No value recorded</p>' : '');
  }

  function followUp(entries, now) {
    const tasks = engine.openFollowUps(entries);
    if (!tasks.length) return empty("No open follow-ups.");
    return tasks.map(task => {
      const source = entries.find(entry => entry.id === task.entryId);
      const action = engine.requiresAnxiety(source) ? "Reassess anxiety" : "Reassess patient";
      const [date,clock] = (task.dueAt || "").split("T");
      const overdue = engine.followUpTiming(task.dueAt,now) === "Overdue";
      return '<div class="task"><strong>' + (clock ? time({date,time:clock.slice(0,5)}) : "Time not set") +
        '</strong><div><b>' + action + '</b><span>' + escape(task.owner) + '</span></div>' +
        (overdue ? '<span class="overdue">Overdue</span>' : '') + '</div>';
    }).join("");
  }

  function renderCare(items) {
    if (!items.length) return empty("No interventions or responses on file.");
    return '<dl class="care-list">' + items.map(item => '<div><dt>' + escape(item.label) + time(item) +
      '</dt><dd>' + escape(item.value) + '</dd></div>').join("") + '</dl>';
  }

  function historyList(records, expanded) {
    if (!records.length) return empty("No chart entries yet.");
    return records.map(entry => '<details data-id="' + escape(entry.id) + '"' +
      (expanded.has(entry.id) ? ' open' : '') + (entry.id === notice?.id ? ' class="updated"' : '') +
      '><summary>' + time(entry) + '<b>' + title(entry) + '</b><span>' + label(entry) + '</span></summary>' +
      '<p class="note-body">' + escape(narrative(entry)) + '</p>' +
      (entry.intake ? view("intake","View intake") : '') + '</details>').join("");
  }

  function renderIntake(intake, entry) {
    const heading = header("note","Admission intake",entry ? time(entry) : "");
    if (!intake) return heading + empty("No admission intake on file.");
    return heading + window.Intake.sections.map(([title, fields]) => {
      const items = fields.filter(([key]) => intake.values[key]).map(([key, label]) =>
        '<div><dt>' + escape(label) + '</dt><dd>' + escape(intake.values[key]) + '</dd></div>').join("");
      return items ? '<h3>' + escape(title) + '</h3><dl>' + items + '</dl>' : "";
    }).join("");
  }

  function render({patient,state,now,today:date,change,entryId}) {
    const reset = patientId !== patient.id || change === "reset";
    patientId = patient.id;
    today = date;
    if (reset) {
      notice = null;
      selectTab("overview");
    }
    const {entries,intake} = state;
    if (change === "saved" || change === "corrected") notice = {id:entryId,change};
    const posted = entries.find(entry => entry.id === notice?.id);
    if (!posted) notice = null;
    const {records,baseline,rows,care} = collect(state,now);
    document.title = patient.name + " · Chartside · Simulated EHR";
    get("initials").textContent = patient.name.split(" ").map(word => word[0]).join("");
    get("patient-name").textContent = patient.name;
    get("patient-id").textContent = "MRN " + patient.id + " · Room " + patient.room;
    get("patient-unit").textContent = "Inpatient · " + patient.unit;
    get("chart-clock").textContent = day(today) + " · " + engine.formatTime(now.toTimeString().slice(0,5));
    get("chart-clock").dateTime = now.toISOString();
    get("notice").hidden = !posted;
    get("notice-text").textContent = posted ? title(posted) +
      (notice.change === "corrected" ? " corrected" : " posted") + " · " + (posted.savedTime ? engine.formatTime(posted.savedTime) : stamp(posted)) : "";

    const expanded = panel => new Set(reset ? [] :
      Array.from(get(panel).querySelectorAll("details[open]"), detail => detail.dataset.id));
    const latest = records.find(entry => entry.kind !== "starting");
    get("nursing-note").innerHTML = renderNote(latest);
    const current = rows.filter(row => row.current);
    get("assessment").innerHTML = header("flow","Assessment flowsheet",view("flowsheet","View all")) +
      flowTable((current.length ? current : rows).slice(0,4),baseline);
    get("flowsheet").innerHTML = header("flow","Assessment flowsheet") + flowTable(rows,baseline);
    get("follow-up").innerHTML = header("clock","Follow-up") + followUp(entries,now);
    get("care").innerHTML = header("care","Nursing care") + renderCare(care);
    get("recent").innerHTML = header("history","Recent entries",view("history","Full history")) +
      historyList(records.slice(0,3),expanded("recent"));
    get("history").innerHTML = header("history","Chart history") + historyList(records,expanded("history"));
    get("intake").innerHTML = renderIntake(intake,entries.find(entry => entry.id === intake?.entryId));
    get("waiting").hidden = true;
    get("chart").hidden = false;
  }

  window.Chartside?.subscribe(render);
})();
