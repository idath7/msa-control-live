import { escapeHtml } from '/js/overlay-common.js';

// =========================================================
// CUSTOM MODAL DIALOGS (replaces window.confirm & prompt)
// =========================================================
let activeBackdrop = null;

function closeDialog() {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
}

export function obsConfirm(opts) {
  const cfg = typeof opts === 'string' ? { message: opts } : opts || {};
  const title = cfg.title || 'Konfirmasi';
  const message = cfg.message || '';
  const confirmLabel = cfg.confirmLabel || 'Ya, Lanjutkan';
  const cancelLabel = cfg.cancelLabel || 'Batal';
  const danger = Boolean(cfg.danger);

  return new Promise((resolve) => {
    closeDialog();
    const backdrop = document.createElement('div');
    backdrop.className = 'obs-dialog-backdrop';
    backdrop.innerHTML = `
      <div class="obs-dialog-card ${danger ? 'is-danger' : ''}" role="dialog" aria-modal="true">
        <div class="obs-dialog-stripe"></div>
        <div class="obs-dialog-head">
          <div class="obs-dialog-title">${escapeHtml(title)}</div>
          <button type="button" class="obs-dialog-close" data-dlg-cancel aria-label="Tutup">✕</button>
        </div>
        <div class="obs-dialog-body">
          <p class="obs-dialog-msg">${escapeHtml(message).replace(/\n/g, '<br/>')}</p>
        </div>
        <div class="obs-dialog-foot">
          <button type="button" class="btn" data-dlg-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-dlg-ok>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    const finish = (val) => {
      document.removeEventListener('keydown', onKey);
      closeDialog();
      resolve(val);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') finish(false);
      else if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      }
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-dlg-cancel]')) finish(false);
      else if (e.target.closest('[data-dlg-ok]')) finish(true);
    });

    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    activeBackdrop = backdrop;
    backdrop.querySelector('[data-dlg-ok]')?.focus();
  });
}

export function obsPrompt(opts) {
  const cfg = opts || {};
  const title = cfg.title || 'Masukkan Data';
  const message = cfg.message || '';
  const confirmLabel = cfg.confirmLabel || 'Simpan';
  const cancelLabel = cfg.cancelLabel || 'Batal';
  const fields = Array.isArray(cfg.fields)
    ? cfg.fields
    : [
        {
          key: 'value',
          label: cfg.label || '',
          value: cfg.defaultValue ?? '',
          placeholder: cfg.placeholder || ''
        }
      ];

  return new Promise((resolve) => {
    closeDialog();
    const backdrop = document.createElement('div');
    backdrop.className = 'obs-dialog-backdrop';
    const fieldsHtml = fields
      .map(
        (f, idx) => `
      <div class="field" style="margin-bottom:${idx < fields.length - 1 ? '10px' : '0'};">
        ${f.label ? `<label>${escapeHtml(f.label)}</label>` : ''}
        <input type="text" class="input" data-dlg-field="${escapeHtml(f.key)}" value="${escapeHtml(f.value ?? '')}" placeholder="${escapeHtml(f.placeholder || '')}" />
      </div>`
      )
      .join('');

    backdrop.innerHTML = `
      <form class="obs-dialog-card" role="dialog" aria-modal="true">
        <div class="obs-dialog-stripe"></div>
        <div class="obs-dialog-head">
          <div class="obs-dialog-title">${escapeHtml(title)}</div>
          <button type="button" class="obs-dialog-close" data-dlg-cancel aria-label="Tutup">✕</button>
        </div>
        <div class="obs-dialog-body">
          ${message ? `<p class="obs-dialog-msg" style="margin-bottom:12px;">${escapeHtml(message)}</p>` : ''}
          ${fieldsHtml}
        </div>
        <div class="obs-dialog-foot">
          <button type="button" class="btn" data-dlg-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="submit" class="btn btn-primary">${escapeHtml(confirmLabel)}</button>
        </div>
      </form>
    `;

    const form = backdrop.querySelector('form');

    const finish = (val) => {
      document.removeEventListener('keydown', onKey);
      closeDialog();
      resolve(val);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') finish(null);
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!Array.isArray(cfg.fields)) {
        const inp = form.querySelector('[data-dlg-field="value"]');
        finish(inp ? inp.value : '');
        return;
      }
      const out = {};
      form.querySelectorAll('[data-dlg-field]').forEach((inp) => {
        out[inp.dataset.dlgField] = inp.value;
      });
      finish(out);
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-dlg-cancel]')) finish(null);
    });

    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    activeBackdrop = backdrop;
    const firstInput = form.querySelector('input');
    if (firstInput) {
      firstInput.focus();
      firstInput.select();
    }
  });
}

// =========================================================
// CUSTOM FLOATING DROPDOWN ENHANCER (replaces native <select>)
// =========================================================
const selectWidgets = new Map(); // selectEl -> { triggerBtn, labelEl }
let openMenuState = null; // { selectEl, menuEl, triggerBtn, activeIdx }

function closeCustomDropdown() {
  if (!openMenuState) return;
  openMenuState.menuEl.remove();
  openMenuState.triggerBtn.classList.remove('is-open');
  openMenuState.triggerBtn.setAttribute('aria-expanded', 'false');
  openMenuState = null;
}

function positionMenu(triggerBtn, menuEl) {
  const rect = triggerBtn.getBoundingClientRect();
  const estHeight = Math.min(310, menuEl.scrollHeight || 220);
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUp = spaceBelow < estHeight + 12 && rect.top > estHeight;
  const width = Math.max(rect.width, 180);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  menuEl.style.width = `${width}px`;
  menuEl.style.left = `${left}px`;
  if (openUp) {
    menuEl.style.top = `${rect.top - 4}px`;
    menuEl.style.transform = 'translateY(-100%)';
  } else {
    menuEl.style.top = `${rect.bottom + 4}px`;
    menuEl.style.transform = 'none';
  }
}

function renderDropdownItems(menuEl, selectEl, filterText = '') {
  const listEl = menuEl.querySelector('.obs-dd-list');
  const q = filterText.trim().toLowerCase();
  const opts = Array.from(selectEl.options);
  const filtered = q ? opts.filter((o) => o.textContent.toLowerCase().includes(q)) : opts;

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="obs-dd-empty">Tidak ada pilihan cocok.</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((o) => {
      const selected = o.value === selectEl.value;
      return `
      <button type="button" class="obs-dd-option ${selected ? 'is-selected' : ''}" data-dd-val="${escapeHtml(o.value)}" ${o.disabled ? 'disabled' : ''}>
        <span class="obs-dd-opt-text">${escapeHtml(o.textContent)}</span>
        ${selected ? '<span class="obs-dd-check">✓</span>' : ''}
      </button>`;
    })
    .join('');
}

function openCustomDropdown(selectEl, triggerBtn) {
  if (selectEl.disabled) return;
  if (openMenuState && openMenuState.selectEl === selectEl) {
    closeCustomDropdown();
    return;
  }
  closeCustomDropdown();

  const menuEl = document.createElement('div');
  menuEl.className = 'obs-dd-menu';
  const showSearch = selectEl.options.length >= 8;

  menuEl.innerHTML = `
    ${
      showSearch
        ? '<div class="obs-dd-search-wrap"><input type="text" class="obs-dd-search" placeholder="Cari..." /></div>'
        : ''
    }
    <div class="obs-dd-list"></div>
  `;

  renderDropdownItems(menuEl, selectEl, '');
  document.body.appendChild(menuEl);
  positionMenu(triggerBtn, menuEl);

  triggerBtn.classList.add('is-open');
  triggerBtn.setAttribute('aria-expanded', 'true');
  openMenuState = { selectEl, menuEl, triggerBtn };

  const searchInp = menuEl.querySelector('.obs-dd-search');
  if (searchInp) {
    searchInp.addEventListener('input', () => {
      renderDropdownItems(menuEl, selectEl, searchInp.value);
    });
    setTimeout(() => searchInp.focus(), 10);
  }

  menuEl.addEventListener('click', (e) => {
    const optBtn = e.target.closest('[data-dd-val]');
    if (!optBtn || optBtn.disabled) return;
    const val = optBtn.dataset.ddVal;
    if (selectEl.value !== val) {
      selectEl.value = val;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    syncSingleSelect(selectEl);
    closeCustomDropdown();
    triggerBtn.focus();
  });
}

function syncSingleSelect(selectEl) {
  const widget = selectWidgets.get(selectEl);
  if (!widget) return;
  const selectedOpt = selectEl.options[selectEl.selectedIndex];
  widget.labelEl.textContent = selectedOpt ? selectedOpt.textContent : 'Pilih...';
  widget.triggerBtn.disabled = Boolean(selectEl.disabled);
  if (openMenuState && openMenuState.selectEl === selectEl) {
    const searchVal = openMenuState.menuEl.querySelector('.obs-dd-search')?.value || '';
    renderDropdownItems(openMenuState.menuEl, selectEl, searchVal);
  }
}

export function syncCustomSelects(specificEl = null) {
  if (specificEl) {
    syncSingleSelect(specificEl);
    return;
  }
  for (const selectEl of selectWidgets.keys()) {
    syncSingleSelect(selectEl);
  }
}

export function initCustomSelects() {
  const selects = document.querySelectorAll('select.select, select.profile-quick-select');
  selects.forEach((selectEl) => {
    if (selectWidgets.has(selectEl)) return;

    const isCompact = selectEl.classList.contains('profile-quick-select');
    const triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.className = `obs-dd-trigger ${isCompact ? 'is-compact' : ''}`;
    triggerBtn.setAttribute('aria-haspopup', 'listbox');
    triggerBtn.setAttribute('aria-expanded', 'false');
    if (selectEl.title) triggerBtn.title = selectEl.title;
    if (selectEl.style.marginTop) triggerBtn.style.marginTop = selectEl.style.marginTop;

    const labelEl = document.createElement('span');
    labelEl.className = 'obs-dd-label';
    const caretEl = document.createElement('span');
    caretEl.className = 'obs-dd-caret';
    caretEl.textContent = '▾';

    triggerBtn.appendChild(labelEl);
    triggerBtn.appendChild(caretEl);

    selectEl.classList.add('native-select-hidden');
    selectEl.tabIndex = -1;
    selectEl.insertAdjacentElement('afterend', triggerBtn);

    selectWidgets.set(selectEl, { triggerBtn, labelEl });
    syncSingleSelect(selectEl);

    triggerBtn.addEventListener('click', () => openCustomDropdown(selectEl, triggerBtn));
    triggerBtn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCustomDropdown(selectEl, triggerBtn);
      }
    });

    selectEl.addEventListener('change', () => syncSingleSelect(selectEl));

    // Observe dynamic option changes (e.g. team list, profile list, LAN IPs)
    const mo = new MutationObserver(() => syncSingleSelect(selectEl));
    mo.observe(selectEl, { childList: true, subtree: true, attributes: true });
  });

  document.addEventListener('mousedown', (e) => {
    if (!openMenuState) return;
    if (openMenuState.menuEl.contains(e.target) || openMenuState.triggerBtn.contains(e.target)) return;
    closeCustomDropdown();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openMenuState) {
      e.preventDefault();
      const btn = openMenuState.triggerBtn;
      closeCustomDropdown();
      btn.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (openMenuState) positionMenu(openMenuState.triggerBtn, openMenuState.menuEl);
  });
  window.addEventListener(
    'scroll',
    (e) => {
      if (!openMenuState) return;
      if (openMenuState.menuEl.contains(e.target)) return;
      positionMenu(openMenuState.triggerBtn, openMenuState.menuEl);
    },
    true
  );
}
