// Edit a local copy. The nurse can cancel without altering this patient's
// baseline or the encounter draft already in progress.
export function attachPersonalBaseline({panel, patient, onChange}) {
  const heading = [...panel.querySelectorAll('.bc-group h3')]
    .find(el => el.textContent.trim() === 'Personalized baseline');
  if (!heading || heading.closest('.pb-heading')) return;
  const header = document.createElement('div');
  header.className = 'pb-heading';
  heading.before(header);
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'pb-trigger';
  trigger.textContent = 'Edit';
  trigger.setAttribute('aria-label', 'Edit personalized baseline');
  trigger.setAttribute('aria-haspopup', 'dialog');
  header.append(heading, trigger);
  trigger.addEventListener('click', () => openEditor(panel, patient, onChange));
}

function openEditor(panel, patient, onChange) {
  const store = window.ShiftStore;
  const original = store.read(patient.id).personalized;
  const modal = document.createElement('dialog');
  modal.className = 'pb-dialog';
  modal.setAttribute('aria-labelledby', 'pb-title');
  modal.innerHTML = `
    <form>
      <header><p></p><h2 id="pb-title">Edit personalized baseline</h2>
        <small>Use fictional details only. Changes apply to this patient’s reference for future comparisons.</small>
      </header>
      <div class="pb-list"></div>
      <footer>
        <p class="pb-error" role="alert"></p>
        <button type="button" class="pb-add">+ Add criterion</button>
        <button type="button" class="pb-cancel">Cancel</button>
        <button type="submit" class="pb-save">Save changes</button>
      </footer>
    </form>`;
  modal.querySelector('header p').textContent = patient.name + ' · ' + patient.id;
  const list = modal.querySelector('.pb-list');
  const error = modal.querySelector('.pb-error');
  const items = new Map();

  function add(item) {
    const card = document.createElement('fieldset');
    items.set(card, item);
    card.innerHTML = `
      <legend></legend>
      <div class="pb-tools">
        <button type="button" aria-label="Move up">↑</button>
        <button type="button" aria-label="Move down">↓</button>
        <button type="button" class="pb-remove">Remove</button>
      </div>
      <label>Criterion name<input name="label" maxlength="80" required placeholder="e.g., Evening routine"></label>
      <label>Usual finding<textarea name="value" rows="2" maxlength="600" required></textarea></label>
      <label>Note shorthand <small>Optional, one label per line</small>
        <textarea name="aliases" rows="2" maxlength="500" placeholder="e.g., Bedtime routine"></textarea>
      </label>`;
    const {label, value, aliases} = card.elements;
    label.value = item.label || '';
    value.value = item.value || '';
    aliases.value = (item.aliases || []).join('\n');
    const [up, down, remove] = card.querySelectorAll('button');
    up.addEventListener('click', () => {
      card.previousElementSibling.before(card);
      renumber();
      label.focus();
    });
    down.addEventListener('click', () => {
      card.nextElementSibling.after(card);
      renumber();
      label.focus();
    });
    remove.addEventListener('click', () => {
      const removed = card.classList.toggle('pb-removed');
      for (const input of [label, value, aliases]) input.disabled = removed;
      remove.textContent = removed ? 'Undo removal' : 'Remove';
      renumber();
    });
    list.append(card);
    return label;
  }

  function renumber() {
    error.textContent = '';
    [...list.children].forEach((card, index) => {
      const [up, down] = card.querySelectorAll('button');
      up.disabled = !card.previousElementSibling;
      down.disabled = !card.nextElementSibling;
      card.querySelector('legend').textContent = card.classList.contains('pb-removed')
        ? (card.elements.label.value.trim() || 'Criterion') + ' · Removed'
        : 'Criterion ' + (index + 1);
    });
  }

  function invalid(input, message) {
    error.textContent = message;
    input.focus();
  }

  modal.querySelector('.pb-add').addEventListener('click', () => {
    const label = add({});
    renumber();
    label.focus();
  });
  modal.querySelector('.pb-cancel').addEventListener('click', () => modal.close());
  modal.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const updated = [];
    const names = new Set(['anxiety', 'orientation', 'behavior', 'mood']);
    for (const card of list.children) {
      if (card.classList.contains('pb-removed')) continue;
      const fields = card.elements;
      const label = fields.label.value.trim();
      const value = fields.value.value.trim();
      if (!label) return invalid(fields.label, 'Enter a criterion name.');
      if (!value) return invalid(fields.value, 'Enter the usual finding.');
      const aliases = fields.aliases.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      for (const [index, name] of [label, ...aliases].entries()) {
        const input = index ? fields.aliases : fields.label;
        if (name.includes(':')) return invalid(input, 'Leave colons out of names and shorthand.');
        const key = name.toLowerCase();
        if (names.has(key)) return invalid(input, '“' + name + '” is already used. Choose a distinct name or shorthand.');
        names.add(key);
      }
      const item = items.get(card);
      const id = item.id || crypto.randomUUID?.() || 'custom-' + Date.now() + '-' + updated.length;
      updated.push({...item, id, label, value, aliases});
    }
    if (JSON.stringify(store.read(patient.id).personalized) !== JSON.stringify(original)) {
      error.textContent = 'The saved baseline changed. Cancel and reopen to see the latest criteria.';
      return;
    }
    if (!store.write(patient.id, {personalized: updated})) {
      error.textContent = 'Could not save the baseline. Your edits are still here.';
      return;
    }
    modal.close();
    onChange(updated);
    panel.querySelector('.pb-trigger')?.focus({preventScroll:true});
  });
  modal.addEventListener('close', () => modal.remove(), {once:true});
  original.forEach(add);
  if (!original.length) add({});
  renumber();
  document.body.append(modal);
  modal.showModal();
}
