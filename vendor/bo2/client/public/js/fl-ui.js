/* ============================================================
   FL-UI — JavaScript d'accompagnement (variante Material)
   Modules : ripple sur boutons, modales (avec effet d'étirement
   au clic extérieur), datepicker, timepicker, multi-sélecteur,
   bascule de mode clair/sombre.
   Aucune dépendance. Implémentation originale.
   ============================================================ */
(function () {
  'use strict';

  /* ---------- Ripple sur les boutons ---------- */
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('.btn');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const d = Math.max(r.width, r.height);
    const s = document.createElement('span');
    s.className = 'fl-ripple';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (e.clientX - r.left - d / 2) + 'px';
    s.style.top = (e.clientY - r.top - d / 2) + 'px';
    btn.appendChild(s);
    setTimeout(function () { s.remove(); }, 550);
  });

  /* ---------- Modales ----------
     HTML attendu :
       <div class="modal-backdrop" id="monModal">
         <div class="modal"> ... </div>
       </div>
     Ouverture  : flOpenModal('#monModal')
                 ou bouton <button data-fl-open="#monModal">
     Fermeture  : bouton .btn-close ou [data-close] dans la modale,
                 touche Échap, clic sur le fond (déclenche l'effet
                 d'étirement). */
  window.flOpenModal = function (selector) {
    const b = document.querySelector(selector);
    if (b) b.classList.add('open');
  };
  window.flCloseModal = function (selector) {
    const b = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (b && b.classList) b.classList.remove('open');
  };

  document.addEventListener('click', function (e) {
    const opener = e.target.closest('[data-fl-open]');
    if (opener) { flOpenModal(opener.getAttribute('data-fl-open')); return; }

    const closer = e.target.closest('.btn-close, [data-close]');
    if (closer) {
      const backdrop = closer.closest('.modal-backdrop');
      if (backdrop) backdrop.classList.remove('open');
      return;
    }

    if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
      const modal = e.target.querySelector('.modal');
      modal.classList.remove('fl-nudge');
      void modal.offsetWidth; // relance l'animation CSS
      modal.classList.add('fl-nudge');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      const open = document.querySelectorAll('.modal-backdrop.open');
      for (let i = 0; i < open.length; i++) open[i].classList.remove('open');
    }
  });

  /* ---------- Bascule clair / sombre ----------
     <html data-mode="light"> ... flToggleMode() inverse et
     retourne le nouveau mode. */
  window.flToggleMode = function () {
    const root = document.documentElement;
    const dark = root.getAttribute('data-mode') === 'dark';
    root.setAttribute('data-mode', dark ? 'light' : 'dark');
    return dark ? 'light' : 'dark';
  };

  /* ---------- Multi-sélecteur en dropdown ----------
     flMultiSelect(el, { items: [...], selected: [...], placeholder: '...' })
     Retourne { value } : tableau des valeurs choisies. */
  window.flMultiSelect = function (host, opts) {
    opts = opts || {};
    const items = opts.items || [];
    const selected = new Set(opts.selected || []);
    const placeholder = opts.placeholder || 'Sélectionner...';
    host.classList.add('fl-multi');
    host.innerHTML =
      '<button type="button" class="fl-multi-toggle form-control"></button>' +
      '<div class="fl-multi-panel">' +
      '<label class="fl-multi-item fl-multi-all"><input type="checkbox" data-all="1"> Tout sélectionner</label>' +
      items.map(function (it, i) {
        return '<label class="fl-multi-item"><input type="checkbox" data-i="' + i + '"' +
          (selected.has(it) ? ' checked' : '') + '> ' + it + '</label>';
      }).join('') +
      '</div>';
    const toggle = host.querySelector('.fl-multi-toggle');
    const allBox = host.querySelector('[data-all]');
    function render() {
      toggle.textContent = selected.size ? Array.from(selected).join(', ') : placeholder;
      toggle.classList.toggle('has-value', selected.size > 0);
      allBox.checked = items.length > 0 && items.every(function (it) { return selected.has(it); });
    }
    host.querySelector('.fl-multi-panel').addEventListener('change', function (e) {
      if (e.target.hasAttribute('data-all')) {
        if (e.target.checked) { items.forEach(function (it) { selected.add(it); }); }
        else { selected.clear(); }
        host.querySelectorAll('[data-i]').forEach(function (cb) { cb.checked = e.target.checked; });
      } else {
        const it = items[e.target.getAttribute('data-i')];
        if (!it) return;
        if (e.target.checked) { selected.add(it); } else { selected.delete(it); }
      }
      render();
      host.dispatchEvent(new Event('change', { bubbles: true }));
    });
    toggle.addEventListener('click', function (e) { e.stopPropagation(); host.classList.toggle('open'); });
    document.addEventListener('click', function (e) {
      if (!host.contains(e.target)) host.classList.remove('open');
    });
    render();
    return {
      get value() { return Array.from(selected); },
      set value(v) {
        selected.clear();
        (Array.isArray(v) ? v : (v ? [v] : [])).forEach(function (x) { selected.add(x); });
        host.querySelectorAll('[data-i]').forEach(function (cb) {
          cb.checked = selected.has(items[Number(cb.getAttribute('data-i'))]);
        });
        var allBox = host.querySelector('[data-all]');
        if (allBox) allBox.checked = items.length > 0 && items.every(function (it) { return selected.has(it); });
        render();
      }
    };
  };

  /* ---------- Autocomplete (single select from an entity list) ----------
     flAutocomplete(el, { url, value, label, labelKey }) — value = current id, label = displayed text.
     Returns { value (id), set value, getItems, setValue }. Emits "change" on the host on selection. */
  window.flAutocomplete = function (host, opts) {
    opts = opts || {};
    const labelKey = opts.labelKey || 'name';
    host.classList.add('fl-autocomplete');
    host.innerHTML =
      '<input class="form-control" placeholder=" " autocomplete="off">' +
      '<div class="bo-autocomplete-list"></div>';
    const input = host.querySelector('input');
    const list = host.querySelector('.bo-autocomplete-list');
    let items = [], selected = null;
    function renderList(filter) {
      list.innerHTML = '';
      const f = (filter || '').toLowerCase();
      items.filter(function (x) { return !f || x.label.toLowerCase().includes(f); }).forEach(function (it) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bo-autocomplete-item';
        b.textContent = it.label;
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () {
          selected = it;
          input.value = it.label;
          list.innerHTML = '';
          list.classList.remove('open');
          host.dispatchEvent(new Event('change', { bubbles: true }));
        });
        list.appendChild(b);
      });
      list.classList.toggle('open', list.children.length > 0);
    }
    input.addEventListener('focus', function () { renderList(input.value); });
    input.addEventListener('input', function () { selected = null; renderList(input.value); });
    input.addEventListener('blur', function () {
      setTimeout(function () { list.classList.remove('open'); }, 150);
      if (!selected) { input.value = ''; host.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    fetch(opts.url, { credentials: 'include' })
      .then(function (r) { return r.ok ? r.json() : { rows: [] }; })
      .then(function (data) {
        items = (data.rows || []).map(function (r) {
          const lbl = r[labelKey] != null ? String(r[labelKey]) : String(r.id);
          return { id: r.id, label: lbl };
        });
        if (opts.value != null && opts.value !== '') {
          const found = items.find(function (x) { return String(x.id) === String(opts.value); });
          if (found) { selected = found; input.value = found.label; }
        } else if (opts.label) input.value = opts.label;
      });
    return {
      get value() { return selected ? selected.id : ''; },
      set value(v) {
        const found = items.find(function (x) { return String(x.id) === String(v); });
        selected = found || null;
        input.value = found ? found.label : '';
      },
      getItems: function () { return items; },
      setValue: function (it) { selected = it; input.value = it ? it.label : ''; }
    };
  };

  /* ---------- Timepicker (saisie + flèches intégrées) ----------
     flTimepicker(el, { value: '09:00', step: 30 }) — step en minutes */
  window.flTimepicker = function (host, opts) {
    opts = opts || {};
    const step = opts.step || 30;
    const empty = opts.value === ''; // '' = no value yet (HH:MM mask shown); undefined/null = default 09:00
    const parts = (empty ? '' : (opts.value || '09:00')).split(':');
    let h = empty ? null : (Number(parts[0]) || 0), m = empty ? null : (Number(parts[1]) || 0);
    host.classList.add('fl-time');
    host.innerHTML =
      '<input class="form-control" inputmode="numeric" aria-label="heure" placeholder="HH:MM" value="' +
      (empty ? '' : String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0')) + '">' +
      '<div class="fl-time-steppers">' +
      '<button type="button" class="fl-step up" title="Augmenter">▲</button>' +
      '<button type="button" class="fl-step down" title="Diminuer">▼</button>' +
      '</div>';
    const input = host.querySelector('input');
    function fmt() { return (h == null) ? '' : String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }
    function render() { input.value = fmt(); }
    function shift(dir) {
      if (h == null) { h = 0; m = 0; }
      m += dir * step;
      if (m >= 60) { m -= 60; h = (h + 1) % 24; }
      if (m < 0) { m += 60; h = (h + 23) % 24; }
      render();
    }
    // Saisie manuelle : accepte "9", "930", "09:30" — normalisée à la sortie
    input.addEventListener('input', function () {
      const digits = input.value.replace(/\D/g, '').slice(0, 4);
      if (digits.length >= 3) {
        h = Math.min(23, Number(digits.slice(0, digits.length - 2)));
        m = Math.min(59, Number(digits.slice(-2)));
      } else if (digits.length > 0) {
        h = Math.min(23, Number(digits));
        m = 0;
      } else { h = null; m = null; }
    });
    input.addEventListener('blur', render);
    host.querySelector('.up').addEventListener('click', function () { shift(1); input.focus(); });
    host.querySelector('.down').addEventListener('click', function () { shift(-1); input.focus(); });
    return {
      get value() { return fmt(); },
      set value(v) { if (!v) { h = null; m = null; } else { var p = v.split(':'); h = Number(p[0]) || 0; m = Number(p[1]) || 0; } render(); }
    };
  };

  /* ---------- Datepicker (calendrier popup) ----------
     flDatepicker(el, {
       value: '02/11/2026',
       locale: { months: [...], days: [...] }
     })
     Retourne { value, set value } — format JJ/MM/AAAA. */
  window.flDatepicker = function (host, opts) {
    opts = opts || {};
    const loc = {
      months: (opts.locale && opts.locale.months) ||
        ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
          'août', 'septembre', 'octobre', 'novembre', 'décembre'],
      days: (opts.locale && opts.locale.days) || ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di']
    };
    function parse(s) { const p = s.split('/'); return new Date(+p[2], +p[1] - 1, +p[0]); }
    function dfmt(d) {
      return String(d.getDate()).padStart(2, '0') + '/' +
        String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }
    let cur = opts.value ? parse(opts.value) : new Date();
    let sel = opts.value ? parse(opts.value) : null; // no default date when empty
    host.classList.add('fl-date');
    host.innerHTML =
      '<input class="form-control" aria-label="date" placeholder="JJ/MM/AAAA">' +
      '<div class="fl-cal"></div>';
    const input = host.querySelector('input');
    const cal = host.querySelector('.fl-cal');
    function renderCal() {
      const y = cur.getFullYear(), mo = cur.getMonth();
      const first = new Date(y, mo, 1);
      const offset = (first.getDay() + 6) % 7; // lundi = 0
      const start = new Date(y, mo, 1 - offset);
      let html = '<div class="fl-cal-head">' +
        '<button type="button" class="fl-cal-nav" data-d="-1">‹</button>' +
        '<span>' + loc.months[mo] + ' ' + y + '</span>' +
        '<button type="button" class="fl-cal-nav" data-d="1">›</button></div>' +
        '<div class="fl-cal-grid">' +
        loc.days.map(function (d) { return '<span class="fl-cal-dow">' + d + '</span>'; }).join('');
      // Keep weekday alignment: blank cells for the leading offset and to complete the last row
      const daysInMonth = new Date(y, mo + 1, 0).getDate();
      for (let i = 0; i < offset; i++) html += '<span class="fl-cal-day fl-cal-empty"></span>';
      for (let i = 0; i < daysInMonth; i++) {
        const d = new Date(y, mo, 1 + i);
        const cls = 'fl-cal-day' +
          (sel && d.toDateString() === sel.toDateString() ? ' sel' : '') +
          (d.toDateString() === new Date().toDateString() ? ' today' : '');
        html += '<span class="' + cls + '" data-t="' + d.getTime() + '">' + d.getDate() + '</span>';
      }
      const total = offset + daysInMonth;
      for (let i = total; i < Math.ceil(total / 7) * 7; i++) html += '<span class="fl-cal-day fl-cal-empty"></span>';
      cal.innerHTML = html + '</div>';
    }
    function renderInput() { input.value = sel ? dfmt(sel) : ''; }
    input.addEventListener('click', function (e) { e.stopPropagation(); renderCal(); cal.classList.toggle('open'); });
    // Masked manual entry: digits only, '/' separators are fixed and cannot be erased
    input.addEventListener('input', function () {
      const digits = input.value.replace(/\D/g, '').slice(0, 8);
      let masked = digits.slice(0, 2);
      if (digits.length > 2) masked += '/' + digits.slice(2, 4);
      if (digits.length > 4) masked += '/' + digits.slice(4, 8);
      input.value = masked;
    });
    // On blur: parse the masked date, position the calendar on it
    input.addEventListener('blur', function () {
      const v = input.value.trim();
      if (!v || v.replace(/\D/g, '').length < 8) { sel = null; renderInput(); return; }
      const p = v.split('/');
      const d = new Date(+p[2], +p[1] - 1, +p[0]);
      if (!isNaN(d.getTime())) { sel = d; cur = new Date(d.getFullYear(), d.getMonth(), 1); }
      renderInput();
    });
    cal.addEventListener('mousedown', function (e) {
      e.preventDefault(); // keep focus on input so blur doesn't clear the selection
      e.stopPropagation();
      const nav = e.target.closest('.fl-cal-nav');
      if (nav) { cur = new Date(cur.getFullYear(), cur.getMonth() + Number(nav.getAttribute('data-d')), 1); renderCal(); return; }
      const day = e.target.closest('.fl-cal-day');
      if (day && !day.classList.contains('other')) {
        sel = new Date(Number(day.getAttribute('data-t')));
        cur = new Date(sel.getFullYear(), sel.getMonth(), 1);
        renderCal();
        renderInput();
        cal.classList.remove('open');
        // notifie les widgets parents (calendarView sync, dateFramePicker sync) :
        // la valeur a été posée par programme, aucun événement natif n'est émis
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    document.addEventListener('click', function (e) { if (!host.contains(e.target)) cal.classList.remove('open'); });
    renderInput();
    return {
      get value() { return sel ? dfmt(sel) : ""; },
      set value(v) { sel = v ? parse(v) : null; cur = sel ? new Date(sel) : new Date(); renderInput(); }
    };
  };
})();
