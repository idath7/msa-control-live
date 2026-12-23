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
  const estHeight = Math.min(320, menuEl.scrollHeight || 240);
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUp = spaceBelow < estHeight + 12 && rect.top > estHeight;
  const maxAllowedW = Math.max(200, window.innerWidth - 16);
  const width = Math.min(maxAllowedW, Math.max(rect.width, 280));
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  menuEl.style.width = `${width}px`;
  menuEl.style.left = `${left}px`;
  if (openUp) {
    menuEl.style.top = 'auto';
    menuEl.style.bottom = `${Math.max(8, window.innerHeight - rect.top + 4)}px`;
  } else {
    menuEl.style.bottom = 'auto';
    menuEl.style.top = `${Math.max(8, rect.bottom + 4)}px`;
  }
}

function renderDropdownItems(menuEl, selectEl, filterText = '', activeIdx = -1) {
  const listEl = menuEl.querySelector('.obs-dd-list');
  const q = filterText.trim().toLowerCase();
  const opts = Array.from(selectEl.options);
  const filtered = q ? opts.filter((o) => o.textContent.toLowerCase().includes(q)) : opts;

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="obs-dd-empty">Tidak ada pilihan cocok.</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((o, idx) => {
      const selected = o.value === selectEl.value;
      const focused = idx === activeIdx;
      return `
      <button type="button" class="obs-dd-option ${selected ? 'is-selected' : ''} ${focused ? 'is-active' : ''}" data-dd-val="${escapeHtml(o.value)}" data-dd-idx="${idx}" ${o.disabled ? 'disabled' : ''}>
        <span class="obs-dd-opt-text">${escapeHtml(o.textContent)}</span>
        ${
          selected
            ? '<span class="obs-dd-check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>'
            : ''
        }
      </button>`;
    })
    .join('');

  const activeEl = listEl.querySelector('.obs-dd-option.is-active, .obs-dd-option.is-selected');
  if (activeEl) {
    activeEl.scrollIntoView({ block: 'nearest' });
  }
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
        ? '<div class="obs-dd-search-wrap"><input type="text" class="obs-dd-search" placeholder="🔍 Cari pilihan..." /></div>'
        : ''
    }
    <div class="obs-dd-list" role="listbox"></div>
  `;

  const initIdx = Math.max(0, selectEl.selectedIndex);
  renderDropdownItems(menuEl, selectEl, '', initIdx);
  document.body.appendChild(menuEl);
  positionMenu(triggerBtn, menuEl);

  triggerBtn.classList.add('is-open');
  triggerBtn.setAttribute('aria-expanded', 'true');
  openMenuState = { selectEl, menuEl, triggerBtn, activeIdx: initIdx };

  const searchInp = menuEl.querySelector('.obs-dd-search');
  if (searchInp) {
    searchInp.addEventListener('input', () => {
      openMenuState.activeIdx = 0;
      renderDropdownItems(menuEl, selectEl, searchInp.value, 0);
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
  const labelText = selectedOpt ? selectedOpt.textContent : 'Pilih...';
  widget.labelEl.textContent = labelText;
  widget.triggerBtn.title = labelText;
  widget.triggerBtn.disabled = Boolean(selectEl.disabled);
  if (openMenuState && openMenuState.selectEl === selectEl) {
    const searchVal = openMenuState.menuEl.querySelector('.obs-dd-search')?.value || '';
    renderDropdownItems(openMenuState.menuEl, selectEl, searchVal, openMenuState.activeIdx);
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
  const selects = document.querySelectorAll('select:not([data-native-select])');
  selects.forEach((selectEl) => {
    if (selectWidgets.has(selectEl)) return;

    const isCompact =
      selectEl.classList.contains('profile-quick-select') || selectEl.style.width === 'auto';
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
    caretEl.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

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

  window.addEventListener(
    'keydown',
    (e) => {
      if (!openMenuState) return;
      const { selectEl, menuEl, triggerBtn } = openMenuState;
      const items = Array.from(menuEl.querySelectorAll('.obs-dd-option:not([disabled])'));
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeCustomDropdown();
        triggerBtn.focus();
      } else if (e.key === 'ArrowDown' && items.length > 0) {
        e.preventDefault();
        openMenuState.activeIdx = Math.min(items.length - 1, (openMenuState.activeIdx ?? -1) + 1);
        const searchVal = menuEl.querySelector('.obs-dd-search')?.value || '';
        renderDropdownItems(menuEl, selectEl, searchVal, openMenuState.activeIdx);
      } else if (e.key === 'ArrowUp' && items.length > 0) {
        e.preventDefault();
        openMenuState.activeIdx = Math.max(0, (openMenuState.activeIdx ?? 1) - 1);
        const searchVal = menuEl.querySelector('.obs-dd-search')?.value || '';
        renderDropdownItems(menuEl, selectEl, searchVal, openMenuState.activeIdx);
      } else if (e.key === 'Enter' && items.length > 0) {
        const target = items[openMenuState.activeIdx];
        if (target) {
          e.preventDefault();
          target.click();
        }
      }
    },
    true
  );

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
