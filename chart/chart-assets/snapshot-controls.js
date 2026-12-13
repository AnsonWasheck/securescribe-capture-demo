"use strict";

(() => {
  const toggle = byId("quill-toggle");
  const panel = byId("quill-panel");
  const message = byId("quill-message");
  const history = byId("quill-history");
  const scroller = byId("quill-scroll");
  const dialog = byId("snapshot-dialog");
  const form = byId("snapshot-form");
  const compact = matchMedia("(max-width: 960px)");
  const firstName = selected.name.split(" ")[0];
  const prompts = byId("quill-prompts");
  const examples = byId("quill-examples");
  const dock = toggle.closest(".quill-dock");
  const questions = {
    coping: "What helps when " + firstName + " feels overwhelmed?",
    contact: "Who should we contact?",
    add: "Add to snapshot: " + demoPin(selected.id),
  };
  prompts.querySelector('[data-prompt="coping"]').textContent = "What helps " + firstName + "?";
  let review = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function showPrompts(show) {
    prompts.hidden = !show;
    scroller.hidden = show;
    examples.setAttribute("aria-expanded", String(show));
    examples.textContent = show && history.childElementCount ? "Back to chat" : "Sample prompts";
    examples.disabled = !history.childElementCount;
  }

  function setOpen(open) {
    panel.hidden = !open;
    if (open) showPrompts(!history.childElementCount);
    toggle.setAttribute("aria-expanded", String(open));
    const label = open ? "Hide Quill conversation" : "Ask Quill";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  }

  toggle.addEventListener("click", () => {
    setOpen(panel.hidden);
    if (!panel.hidden) message.focus();
  });
  message.addEventListener("focus", () => { if (panel.hidden) setOpen(true); });
  message.addEventListener("click", () => { if (panel.hidden) setOpen(true); });
  examples.addEventListener("click", () => showPrompts(prompts.hidden));
  prompts.addEventListener("click", event => {
    const text = questions[event.target.dataset.prompt];
    if (!text) return;
    const pending = message.value;
    send(text);
    message.value = pending;
  });
  document.addEventListener("pointerdown", event => {
    if (!panel.hidden && !dock.contains(event.target) && !review) setOpen(false);
  });
  byId("quill-hide").addEventListener("click", () => {
    setOpen(false);
    toggle.focus();
  });
  dock.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });

  function revealHit(hit, button) {
    const target = byId(hit.targetId);
    // A user can remove a pin while its earlier chat reply is still visible.
    if (!target || target.querySelector("dd")?.textContent !== hit.text) {
      button.textContent = "Snapshot item has changed";
      button.removeAttribute("aria-label");
      button.disabled = true;
      return;
    }
    const group = target.closest("details");
    if (group) group.open = true;
    if (compact.matches) setOpen(false);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", inline: "nearest" });
  }

  function showHits(reply, hits) {
    const list = element("ul", "quill-hits");
    for (const hit of hits) {
      const row = element("li", "quill-hit");
      const source = element("button", "quill-source", hit.source);
      source.type = "button";
      source.setAttribute("aria-label", "Show " + hit.title + " in the patient snapshot");
      source.addEventListener("click", () => revealHit(hit, source));
      row.append(element("strong", "", hit.title), element("p", "", hit.text), source);
      list.append(row);
    }
    reply.append(list);
  }

  function openAddition(trigger, draft = null) {
    review = { trigger, draft, id: globalThis.crypto?.randomUUID?.() ?? "pin-" + Date.now() + "-" + Math.random().toString(36).slice(2) };
    form.elements.title.value = draft?.title || "";
    form.elements.text.value = draft?.text || "";
    byId("snapshot-form-status").textContent = "";
    byId("snapshot-edit-title").textContent = draft?.text ? "Review snapshot item" : "Add snapshot item";
    byId("snapshot-edit-patient").textContent = selected.name + " · " + selected.id;
    dialog.showModal();
    form.elements.title.focus();
  }

  function suggestAddition(reply, draft) {
    reply.append(element("p", "", draft.text ? "Here’s a draft for " + firstName + "’s snapshot." : "Use the add tool to write a detail for " + firstName + "’s snapshot."));
    const card = element("div", "quill-draft");
    if (draft.text) card.append(element("strong", "", draft.title), element("p", "", draft.text));
    const button = element("button", "quill-review", draft.text ? "Review addition" : "Add snapshot item");
    button.type = "button";
    button.addEventListener("click", () => openAddition(button, draft));
    card.append(button);
    reply.append(card);
  }

  function send(text) {
    const question = text.trim();
    if (!question) return;
    const route = ChartSearch.route(question);
    message.value = "";
    message.focus();
    setOpen(true);

    const user = element("p", "quill-user", question);
    user.prepend(element("span", "sr-only", "You: "));
    const reply = element("div", "quill-reply");
    reply.append(element("span", "sr-only", "Quill: "));
    if (route.intent === "add") {
      suggestAddition(reply, route);
    } else {
      const hits = ChartSearch.search(selected.id, store.read(selected.id), route.query);
      if (hits.length) {
        reply.append(element("p", "", "Here’s what I found in " + firstName + "’s snapshot."));
        showHits(reply, hits);
      } else {
        reply.append(element("p", "", "I couldn’t find that in " + firstName + "’s snapshot. Try another term or select a sample prompt."));
      }
    }
    history.append(user, reply);
    showPrompts(false);
    // Keep the start of this answer visible even when all three excerpts are long.
    scroller.scrollTop += user.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 5;
  }

  byId("quill-form").addEventListener("submit", event => {
    event.preventDefault();
    send(message.value);
  });
  byId("quill-form").addEventListener("reset", () => {
    if (review?.draft) {
      review = null;
      dialog.close();
    }
    if (!review) {
      form.reset();
      byId("snapshot-edit-title").textContent = "Add snapshot item";
      byId("snapshot-edit-patient").textContent = "";
      byId("snapshot-form-status").textContent = "";
    }
    history.replaceChildren();
    scroller.scrollTop = 0;
    setOpen(false);
  });
  byId("add-snapshot-item").addEventListener("click", event => openAddition(event.currentTarget));
  byId("snapshot-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (review?.trigger.disabled) message.focus();
    else review?.trigger.focus();
    review = null;
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!review) return;
    const title = form.elements.title.value.trim();
    const text = form.elements.text.value.trim();
    if (!title || !text) {
      byId("snapshot-form-status").textContent = "Enter a title and context before saving.";
      return;
    }
    const state = store.read(selected.id);
    const item = { id: review.id, title, text, source: review.draft ? "Added with Quill" : "Manually added", entryId: null };
    const snapshotItems = state.snapshotItems.filter(pin => pin.id !== item.id).concat(item);
    if (!store.write(selected.id, { snapshotItems })) {
      byId("snapshot-form-status").textContent = "Unable to save in this browser.";
      return;
    }
    renderSnapshot(store.read(selected.id));
    if (review.draft) {
      review.trigger.textContent = "Added to snapshot";
      review.trigger.disabled = true;
      history.append(element("p", "quill-reply", "Saved “" + title + "” to " + firstName + "’s snapshot."));
      scroller.scrollTop = scroller.scrollHeight;
    }
    dialog.close();
  });

  byId("patient-snapshot").addEventListener("click", event => {
    const button = event.target.closest("[data-remove-pin]");
    if (!button) return;
    const state = store.read(selected.id);
    if (store.write(selected.id, { snapshotItems: state.snapshotItems.filter(item => item.id !== button.dataset.removePin) })) {
      renderSnapshot(store.read(selected.id));
      byId("add-snapshot-item").focus();
    }
  });
})();
