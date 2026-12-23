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

// =========================================================
// INDONESIAN DATE (DD MMM YYYY) & 24-HOUR TIME PICKERS (00:00-23:59)
// Replaces browser-locale native pickers (no MM/DD/YYYY or AM/PM ever!)
// =========================================================
const ID_MONTHS_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ID_WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const dtWidgets = new Map(); // inputEl -> { kind: 'date'|'time', triggerBtn, labelEl }
let openDtState = null; // { inputEl, popEl, triggerBtn, kind, viewYear, viewMonth }

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDateLocal(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIsoDateParts(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(year, monthIdx, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== monthIdx || dt.getDate() !== day) return null;
  return { year, monthIdx, day };
}

function formatIndonesianDate(iso) {
  const p = parseIsoDateParts(iso);
  if (!p) return '';
  return `${pad2(p.day)} ${ID_MONTHS_SHORT[p.monthIdx]} ${p.year}`;
}

function parseStrict24Time(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Compact 4-digit "1530" or 3-digit "905"
  const compact = /^(\d{1,2})(\d{2})$/.exec(s);
  if (compact) {
    const h = Number(compact[1]);
    const m = Number(compact[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${pad2(h)}:${pad2(m)}`;
    return null;
  }
  const sep = /^(\d{1,2})[:.](\d{1,2})$/.exec(s);
  if (sep) {
    const h = Number(sep[1]);
    const m = Number(sep[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${pad2(h)}:${pad2(m)}`;
    return null;
  }
  const hrOnly = /^(\d{1,2})$/.exec(s);
  if (hrOnly) {
    const h = Number(hrOnly[1]);
    if (h >= 0 && h <= 23) return `${pad2(h)}:00`;
  }
  return null;
}

function closeDtPopover() {
  if (!openDtState) return;
  openDtState.popEl.remove();
  openDtState.triggerBtn.classList.remove('is-open');
  openDtState.triggerBtn.setAttribute('aria-expanded', 'false');
  openDtState = null;
}

function positionDtPopover(triggerBtn, popEl) {
  const rect = triggerBtn.getBoundingClientRect();
  const estW = popEl.offsetWidth || 276;
  const estH = popEl.offsetHeight || 290;
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUp = spaceBelow < estH + 12 && rect.top > estH;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - estW - 8));
  popEl.style.left = `${left}px`;
  if (openUp) {
    popEl.style.top = 'auto';
    popEl.style.bottom = `${Math.max(8, window.innerHeight - rect.top + 4)}px`;
  } else {
    popEl.style.bottom = 'auto';
    popEl.style.top = `${Math.max(8, rect.bottom + 4)}px`;
  }
}

function setDtInputValue(inputEl, nextVal) {
  const clean = String(nextVal ?? '');
  if (inputEl.value !== clean) {
    inputEl.value = clean;
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  }
  syncSingleDtWidget(inputEl);
}

function renderDateCalendar(popEl, inputEl, viewYear, viewMonth) {
  const todayIso = toIsoDateLocal(new Date());
  const selectedIso = inputEl.value || '';
  const firstDay = new Date(viewYear, viewMonth, 1);
  // Monday-first offset: JS Sunday=0 -> 6, Mon=1 -> 0 ... Sat=6 -> 5
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

  const cells = [];
  for (let i = 0; i < 42; i++) {
    let y = viewYear;
    let m = viewMonth;
    let d;
    let outside = false;
    if (i < startOffset) {
      d = daysInPrev - startOffset + 1 + i;
      m -= 1;
      outside = true;
    } else if (i >= startOffset + daysInMonth) {
      d = i - startOffset - daysInMonth + 1;
      m += 1;
      outside = true;
    } else {
      d = i - startOffset + 1;
    }
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    const iso = `${y}-${pad2(m + 1)}-${pad2(d)}`;
    const isToday = iso === todayIso;
    const isSel = iso === selectedIso;
    cells.push(
      `<button type="button" class="obs-cal-day ${outside ? 'is-out' : ''} ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}" data-cal-iso="${iso}">${d}</button>`
    );
  }

  popEl.innerHTML = `
    <div class="obs-cal-head">
      <button type="button" class="obs-cal-nav" data-cal-nav="-1" aria-label="Bulan sebelumnya">‹</button>
      <div class="obs-cal-title">${ID_MONTHS_FULL[viewMonth]} ${viewYear}</div>
      <button type="button" class="obs-cal-nav" data-cal-nav="1" aria-label="Bulan berikutnya">›</button>
    </div>
    <div class="obs-cal-weekdays">
      ${ID_WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}
    </div>
    <div class="obs-cal-grid">${cells.join('')}</div>
    <div class="obs-dt-foot">
      <button type="button" class="btn btn-xs" data-cal-today="1">Hari Ini</button>
      <button type="button" class="btn btn-xs" data-cal-tomorrow="1">Besok</button>
      <button type="button" class="btn btn-xs" data-cal-clear="1">Kosongkan</button>
    </div>
  `;
}

function openDatePicker(inputEl, triggerBtn) {
  if (inputEl.disabled) return;
  if (openDtState && openDtState.inputEl === inputEl) {
    closeDtPopover();
    return;
  }
  closeCustomDropdown();
  closeDtPopover();

  const cur = parseIsoDateParts(inputEl.value);
  const now = new Date();
  const state = {
    inputEl,
    triggerBtn,
    kind: 'date',
    viewYear: cur ? cur.year : now.getFullYear(),
    viewMonth: cur ? cur.monthIdx : now.getMonth(),
    popEl: document.createElement('div')
  };
  state.popEl.className = 'obs-dt-popover obs-cal-popover';
  renderDateCalendar(state.popEl, inputEl, state.viewYear, state.viewMonth);
  document.body.appendChild(state.popEl);
  positionDtPopover(triggerBtn, state.popEl);

  triggerBtn.classList.add('is-open');
  triggerBtn.setAttribute('aria-expanded', 'true');
  openDtState = state;

  state.popEl.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-cal-nav]');
    if (navBtn) {
      const delta = Number(navBtn.dataset.calNav);
      state.viewMonth += delta;
      if (state.viewMonth < 0) {
        state.viewMonth = 11;
        state.viewYear -= 1;
      } else if (state.viewMonth > 11) {
        state.viewMonth = 0;
        state.viewYear += 1;
      }
      renderDateCalendar(state.popEl, inputEl, state.viewYear, state.viewMonth);
      return;
    }
    const dayBtn = e.target.closest('[data-cal-iso]');
    if (dayBtn) {
      setDtInputValue(inputEl, dayBtn.dataset.calIso);
      closeDtPopover();
      triggerBtn.focus();
      return;
    }
    if (e.target.closest('[data-cal-today]')) {
      setDtInputValue(inputEl, toIsoDateLocal(new Date()));
      closeDtPopover();
      triggerBtn.focus();
      return;
    }
    if (e.target.closest('[data-cal-tomorrow]')) {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      setDtInputValue(inputEl, toIsoDateLocal(t));
      closeDtPopover();
      triggerBtn.focus();
      return;
    }
    if (e.target.closest('[data-cal-clear]')) {
      setDtInputValue(inputEl, '');
      closeDtPopover();
      triggerBtn.focus();
    }
  });
}

function openTimePicker(inputEl, triggerBtn) {
  if (inputEl.disabled) return;
  if (openDtState && openDtState.inputEl === inputEl) {
    closeDtPopover();
    return;
  }
  closeCustomDropdown();
  closeDtPopover();

  const cur = parseStrict24Time(inputEl.value) || '';
  let selH = cur ? cur.slice(0, 2) : '13';
  let selM = cur ? cur.slice(3, 5) : '00';

  const popEl = document.createElement('div');
  popEl.className = 'obs-dt-popover obs-time-popover';
  const hours = Array.from({ length: 24 }, (_, i) => pad2(i));
  const mins = Array.from({ length: 12 }, (_, i) => pad2(i * 5));

  popEl.innerHTML = `
    <div class="obs-time-input-row">
      <input type="text" class="input obs-time-manual" value="${escapeHtml(cur)}" placeholder="Ketik 00:00–23:59" maxlength="5" inputmode="numeric" />
      <span class="obs-time-24-pill">24 JAM</span>
    </div>
    <div class="obs-time-cols">
      <div class="obs-time-col">
        <div class="obs-time-col-head">Jam</div>
        <div class="obs-time-scroll" data-time-hours>
          ${hours.map((h) => `<button type="button" class="obs-time-cell ${h === selH ? 'is-selected' : ''}" data-pick-hour="${h}">${h}</button>`).join('')}
        </div>
      </div>
      <div class="obs-time-col">
        <div class="obs-time-col-head">Menit</div>
        <div class="obs-time-scroll" data-time-mins>
          ${mins.map((m) => `<button type="button" class="obs-time-cell ${m === selM ? 'is-selected' : ''}" data-pick-min="${m}">${m}</button>`).join('')}
        </div>
      </div>
    </div>
    <div class="obs-dt-foot">
      <button type="button" class="btn btn-xs" data-time-now="1">Sekarang</button>
      <button type="button" class="btn btn-xs" data-time-clear="1">Kosongkan</button>
      <button type="button" class="btn btn-xs btn-primary" data-time-done="1">OK</button>
    </div>
  `;

  document.body.appendChild(popEl);
  positionDtPopover(triggerBtn, popEl);
  triggerBtn.classList.add('is-open');
  triggerBtn.setAttribute('aria-expanded', 'true');
  openDtState = { inputEl, popEl, triggerBtn, kind: 'time' };

  const manualInp = popEl.querySelector('.obs-time-manual');
  const syncActiveCells = () => {
    popEl.querySelectorAll('[data-pick-hour]').forEach((b) => b.classList.toggle('is-selected', b.dataset.pickHour === selH));
    popEl.querySelectorAll('[data-pick-min]').forEach((b) => b.classList.toggle('is-selected', b.dataset.pickMin === selM));
  };
  const activeHourBtn = popEl.querySelector('[data-pick-hour].is-selected');
  if (activeHourBtn) activeHourBtn.scrollIntoView({ block: 'center' });
  const activeMinBtn = popEl.querySelector('[data-pick-min].is-selected');
  if (activeMinBtn) activeMinBtn.scrollIntoView({ block: 'center' });
  setTimeout(() => {
    manualInp?.focus();
    manualInp?.select();
  }, 10);

  const commitManualAndClose = () => {
    const raw = manualInp.value.trim();
    if (!raw) {
      setDtInputValue(inputEl, '');
    } else {
      const parsed = parseStrict24Time(raw);
      if (parsed) {
        setDtInputValue(inputEl, parsed);
      }
    }
    closeDtPopover();
    triggerBtn.focus();
  };

  manualInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitManualAndClose();
    }
  });

  popEl.addEventListener('click', (e) => {
    const hBtn = e.target.closest('[data-pick-hour]');
    if (hBtn) {
      selH = hBtn.dataset.pickHour;
      const val = `${selH}:${selM}`;
      manualInp.value = val;
      setDtInputValue(inputEl, val);
      syncActiveCells();
      return;
    }
    const mBtn = e.target.closest('[data-pick-min]');
    if (mBtn) {
      selM = mBtn.dataset.pickMin;
      const val = `${selH}:${selM}`;
      manualInp.value = val;
      setDtInputValue(inputEl, val);
      syncActiveCells();
      return;
    }
    if (e.target.closest('[data-time-now]')) {
      const now = new Date();
      selH = pad2(now.getHours());
      selM = pad2(now.getMinutes());
      const val = `${selH}:${selM}`;
      manualInp.value = val;
      setDtInputValue(inputEl, val);
      closeDtPopover();
      triggerBtn.focus();
      return;
    }
    if (e.target.closest('[data-time-clear]')) {
      setDtInputValue(inputEl, '');
      closeDtPopover();
      triggerBtn.focus();
      return;
    }
    if (e.target.closest('[data-time-done]')) {
      commitManualAndClose();
    }
  });
}

function syncSingleDtWidget(inputEl) {
  const widget = dtWidgets.get(inputEl);
  if (!widget) return;
  const val = String(inputEl.value || '').trim();
  if (widget.kind === 'date') {
    const formatted = formatIndonesianDate(val);
    widget.labelEl.textContent = formatted || 'Pilih tanggal...';
    widget.triggerBtn.classList.toggle('is-placeholder', !formatted);
    widget.triggerBtn.title = formatted ? `Tanggal: ${formatted}` : 'Pilih tanggal (format Indonesia)';
  } else {
    const parsed = parseStrict24Time(val);
    widget.labelEl.textContent = parsed || '--:--';
    widget.triggerBtn.classList.toggle('is-placeholder', !parsed);
    widget.triggerBtn.title = parsed ? `Jam: ${parsed} (format 24 jam)` : 'Pilih jam (format 24 jam)';
  }
  widget.triggerBtn.disabled = Boolean(inputEl.disabled);
}

export function syncDateTimePickers(specificEl = null) {
  if (specificEl) {
    syncSingleDtWidget(specificEl);
    return;
  }
  for (const el of dtWidgets.keys()) {
    syncSingleDtWidget(el);
  }
}

export function initIndonesianDateTimePickers() {
  const inputs = document.querySelectorAll('input[type="date"]:not([data-native-dt]), input[type="time"]:not([data-native-dt])');
  inputs.forEach((inputEl) => {
    if (dtWidgets.has(inputEl)) return;
    const kind = inputEl.type === 'date' ? 'date' : 'time';
    const triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.className = `obs-dt-trigger is-${kind}`;
    triggerBtn.setAttribute('aria-haspopup', 'dialog');
    triggerBtn.setAttribute('aria-expanded', 'false');

    const labelEl = document.createElement('span');
    labelEl.className = 'obs-dt-label';
    const icoEl = document.createElement('span');
    icoEl.className = 'obs-dt-icon';
    icoEl.innerHTML =
      kind === 'date'
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

    triggerBtn.appendChild(labelEl);
    triggerBtn.appendChild(icoEl);

    inputEl.classList.add('native-select-hidden');
    inputEl.tabIndex = -1;
    inputEl.insertAdjacentElement('afterend', triggerBtn);

    dtWidgets.set(inputEl, { kind, triggerBtn, labelEl });
    syncSingleDtWidget(inputEl);

    triggerBtn.addEventListener('click', () => {
      if (kind === 'date') openDatePicker(inputEl, triggerBtn);
      else openTimePicker(inputEl, triggerBtn);
    });
    inputEl.addEventListener('change', () => syncSingleDtWidget(inputEl));
  });

  document.addEventListener('mousedown', (e) => {
    if (!openDtState) return;
    if (openDtState.popEl.contains(e.target) || openDtState.triggerBtn.contains(e.target)) return;
    closeDtPopover();
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!openDtState) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const btn = openDtState.triggerBtn;
        closeDtPopover();
        btn.focus();
      }
    },
    true
  );
  window.addEventListener('resize', () => {
    if (openDtState) positionDtPopover(openDtState.triggerBtn, openDtState.popEl);
  });
}
