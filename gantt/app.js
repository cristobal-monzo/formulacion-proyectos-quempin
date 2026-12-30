/*
 * app.js — Carta Gantt, herramienta aparte del Formulador (pedido del usuario, 2026-10-20).
 *
 * Hasta el 2026-10-20 la Carta Gantt era una pestaña del Formulador y se guardaba dentro de cada proyecto.
 * Ahora tiene su página (gantt/index.html), su lista de cartas y sus datos (gantt/datos.js); en el Portal
 * QUEMPIN es una herramienta más. Del Formulador solo lee: los proyectos, para vincular una carta y crear
 * sus tareas desde las partidas.
 *
 * Rutas:
 *   #/                     las cartas (y las eliminadas)
 *   #/c/<uid>              una carta
 *   #/proyecto/<uid>       la carta de un proyecto del Formulador (la abre el Portal con el proyecto
 *                          elegido); si todavía no tiene, una nueva que se guarda con el primer cambio
 *
 * El editor es el de antes (2026-10-13): calendario, tarjetas, lámina (SVG; la misma figura del PDF),
 * tareas con predecesoras, hitos y ruta crítica; Ctrl+Z / Ctrl+Y deshacen y rehacen.
 */
(function () {
  'use strict';

  const D = window.QGanttDatos;
  const QG = window.QGantt;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const app = $('#app');
  const EN_PORTAL = window.parent !== window;

  // ---- Formato -------------------------------------------------------------------------------
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
  const fechaG = (d, abierta) => QG.fechaTexto(d, !!abierta);
  const fechaHora = (iso) => {
    const d = new Date(iso || '');
    return isNaN(d) ? '' : `${d.toLocaleDateString('es-CL')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    download: svg('<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
    down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>'),
    more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
    sheet: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>'),
    layers: svg('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>'),
    open: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    gantt: svg('<path d="M4 6h8M8 12h10M6 18h6"/>'),
    folder: svg('<path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    restore: svg('<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>'),
    deshacer: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    rehacer: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    luna: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
    sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
    sangria: svg('<path d="M4 5h16M11 12h9M11 19h9M4 9l4 3-4 3"/>'),
    desangria: svg('<path d="M4 5h16M11 12h9M11 19h9M8 9l-4 3 4 3"/>')
  };

  function pintar(el, html) {
    if (!el || el._pintado === html) return false;
    el._pintado = html;
    el.innerHTML = html;
    return true;
  }
  function texto(el, valor) { if (el && el.textContent !== valor) el.textContent = valor; }

  // ---- Toast, diálogo, tooltip ---------------------------------------------------------------
  let toastTimer = null;
  function toast(msg, isErr, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = ''; }, ms || (isErr ? 5000 : 2600));
  }
  /* Diálogo modal. buttons: [{label, value, primary, danger}] → Promise(value | null). Un botón del cuerpo
     con su propio value (p. ej. una fila de una lista) cierra con ese valor. alAbrir(dlg): después de abrir. */
  function ask({ title, body, buttons, wide, alAbrir }) {
    const dlg = $('#modal');
    closePop();
    dlg.className = wide ? 'wide' : '';
    const btns = (buttons || [{ label: 'Aceptar', value: true, primary: true }]).filter(Boolean);
    dlg.innerHTML = `<form method="dialog">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" value="" aria-label="Cerrar">${ICON.x}</button></div>
      <div class="modal-body">${body || ''}</div>
      <div class="modal-foot">${btns.map((b, i) => `<button class="btn ${b.primary ? 'btn-primario' : ''} ${b.danger ? 'btn-danger' : ''}" value="${i}">${esc(b.label)}</button>`).join('')}</div>
    </form>`;
    return new Promise((resolve) => {
      const onClose = () => {
        dlg.removeEventListener('close', onClose);
        const rv = dlg.returnValue || '';
        const i = /^\d+$/.test(rv) ? parseInt(rv, 10) : NaN;
        if (Number.isInteger(i) && btns[i]) resolve(btns[i].value === undefined ? null : btns[i].value);
        else resolve(rv || null);
      };
      dlg.returnValue = '';
      dlg.addEventListener('close', onClose);
      dlg.showModal();
      const primary = dlg.querySelector('.btn-primario') || dlg.querySelector('.modal-foot .btn');
      const firstInput = dlg.querySelector('.modal-body input');
      (firstInput || primary).focus();
      if (alAbrir) alAbrir(dlg);
    });
  }

  // Tooltip negro (como el Formulador y los tableros): data-tip con HTML ya escapado
  const tip = $('#tooltip');
  function placeTip(x, y) {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x + 14, top = y - h - 10;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top < 8) top = y + 18;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = top + 'px';
  }
  document.addEventListener('mousemove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    // Sin ayudas mientras se dibuja una tarea en la lámina o está abierta su ventana
    const dibujando = typeof dib !== 'undefined' && (dib.arrastre || dib.pendiente !== null || !ficha.hidden);
    if (!el || dibujando) { tip.classList.remove('show'); return; }
    tip.innerHTML = el.dataset.tip;
    tip.classList.add('show');
    placeTip(e.clientX, e.clientY);
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { tip.classList.remove('show'); return; }
    const r = el.getBoundingClientRect();
    tip.innerHTML = el.dataset.tip;
    tip.classList.add('show');
    placeTip(r.left + r.width / 2, r.top);
  });
  document.addEventListener('focusout', () => tip.classList.remove('show'));
  const info = (text) => `<span class="info-icon" tabindex="0" role="img" aria-label="${esc(text)}" data-tip="${esc(text)}">i</span>`;

  // ---- Menú de acciones (el mismo aspecto que los del Formulador) -----------------------------
  const pop = $('#pop');
  let P = null;
  function closePop(refocus) {
    if (!P) return;
    const a = P.anchor;
    a.setAttribute('aria-expanded', 'false');
    pop.hidden = true;
    pop.innerHTML = '';
    P = null;
    if (refocus && a && document.contains(a)) a.focus();
  }
  function openPop(anchor, items) {
    closePop();
    P = { anchor, items };
    anchor.setAttribute('aria-expanded', 'true');
    pop.innerHTML = `<div class="pop-list" role="menu">${items.map((it, i) => (it.sep ? '<div class="pop-sep" role="separator"></div>'
      : `<button type="button" class="pop-item ${it.danger ? 'danger' : ''}" role="menuitem" data-pi="${i}" ${it.disabled ? 'disabled' : ''}>
        ${it.icon || ''}<span class="pi-main"><span class="pi-title">${esc(it.title)}</span>${it.desc ? `<span class="pi-desc">${esc(it.desc)}</span>` : ''}</span></button>`)).join('')}</div>`;
    pop.hidden = false;
    pop.style.minWidth = '240px';
    ubicarPop();
    const first = $('.pop-item:not([disabled])', pop);
    if (first) first.focus({ preventScroll: true });
  }
  function ubicarPop() {
    if (!P) return;
    const r = P.anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    let top = r.bottom + 4;
    if (top + h > window.innerHeight - 8 && r.top - h - 4 > 8) top = r.top - h - 4;
    pop.style.left = left + 'px';
    pop.style.top = Math.max(8, top) + 'px';
  }
  pop.addEventListener('click', (e) => {
    const b = e.target.closest('.pop-item');
    if (!b || !P) return;
    const it = P.items[+b.dataset.pi];
    closePop(true);
    if (it && it.run) it.run();
  });
  pop.addEventListener('keydown', (e) => {
    if (!P) return;
    const items = $$('.pop-item:not([disabled])', pop);
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closePop(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    else if (e.key === 'Tab') closePop();
  });
  document.addEventListener('mousedown', (e) => { if (P && !pop.contains(e.target) && !P.anchor.contains(e.target)) closePop(); });
  // Al desplazar, el menú sigue a su botón; se cierra solo si el botón sale de la vista (como en el Formulador:
  // un desplazamiento suave que termina justo al abrirlo no lo cierra)
  document.addEventListener('scroll', (e) => {
    if (!P || (e.target.closest && e.target.closest('.pop'))) return;
    const r = P.anchor.getBoundingClientRect();
    if (!document.contains(P.anchor) || r.bottom < 0 || r.top > window.innerHeight) closePop(); else ubicarPop();
  }, true);
  window.addEventListener('resize', () => closePop());

  // ---- Controles ------------------------------------------------------------------------------
  const seg = (name, opts, data, label, cls) => `<div class="segmentado ${cls || ''}" role="radiogroup" aria-label="${esc(label)}">${opts.map((o) =>
    `<label ${o.tip ? `data-tip="${esc(o.tip)}"` : ''}><input type="radio" name="${name}" value="${esc(o.v)}" ${o.checked ? 'checked' : ''} ${data}><span>${o.l}</span></label>`).join('')}</div>`;
  const abiertos = new Set();
  const plegable = (key, titulo, resumen, cuerpo) => `<details class="panel plegable" id="${key}" data-open-key="${key}" ${abiertos.has(key) ? 'open' : ''}>
      <summary><span class="pl-t"><span class="seccion-titulo">${titulo}</span><span class="pl-res" id="res-${key}">${resumen}</span></span><span class="pl-accion" aria-hidden="true"></span></summary>
      <div class="pl-cuerpo">${cuerpo}</div></details>`;
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.dataset || !d.dataset.openKey) return;
    if (d.open) abiertos.add(d.dataset.openKey); else abiertos.delete(d.dataset.openKey);
  }, true);
  const kpiTop = (label, value, sub, cls, tipText) => `<div class="kpi-card ${cls || ''}">
    <div class="kpi-label">${label}${tipText ? info(tipText) : ''}</div>
    <div class="kpi-value">${value}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;
  function flashRow(uid) {
    const tr = $(`tr[data-row="${uid}"]`);
    if (!tr) return;
    tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash');
  }

  // ---- Estado ---------------------------------------------------------------------------------
  const state = {
    carta: null,        // la carta abierta (puede ser nueva, todavía sin guardar)
    guardada: false,    // si la carta abierta ya está en la lista
    q: '',
    hist: { undo: [], redo: [], grupo: null }
  };
  const titulo = (c) => c.nombre || (c.proyecto && c.proyecto.titulo) || (c.proyecto && c.proyecto.codigo) || 'Carta sin nombre';
  /* El proyecto del Formulador de la carta, al día si está aquí o en la carpeta; si no, la foto guardada */
  const proyectoDe = (c) => (c && c.proyecto ? D.proyecto(c.proyecto.uid) : null);
  const identProyecto = (pr) => (pr ? `${pr.codigo || 'Sin código'} v${pr.version || 1}` : '');
  const datosProyecto = (c) => {
    const p = proyectoDe(c);
    return p ? D.fotoProyecto(p) : c.proyecto;
  };
  function codigosDe(c) {
    const p = proyectoDe(c);
    return new Map((p ? D.partidasDe(p) : []).map((pt) => [pt.uid, pt]));
  }
  const programa = () => QG.calcular(state.carta.gantt, D.hoy());
  const numeros = (g) => QG.numeros(g.tareas);   // uid → '1' | '1.2'
  const nuevaTarea = (o) => Object.assign({ uid: D.uid(), nombre: '', partida: '', responsable: '', duracion: 1, hito: false, avance: 0, noAntesDe: '', nivel: 1, predecesoras: [] }, o || {});
  const listaFechas = (xs) => (xs || []).map((x) => fechaG(QG.aDia(x))).join(', ');
  const resumenCalendario = (g) => `${QG.abiertas(g) ? 'Fechas abiertas (Sem 1, Sem 2…)' : `Inicio ${g.inicio ? fechaG(QG.aDia(g.inicio)) : 'hoy'}`} · ${(g.calendario || 'habiles') === 'corridos' ? 'días corridos' : 'días hábiles'}${!QG.abiertas(g) && (g.noLaborables || []).length ? ` · ${plural(g.noLaborables.length, 'día no laborable', 'días no laborables')}` : ''}`;
  /* «No antes de» con fechas abiertas: se escribe y se muestra como «Sem 2 · lun» */
  const textoNad = (t) => (t.noAntesDe && QG.aDia(t.noAntesDe) !== null ? QG.fechaTexto(QG.aDia(t.noAntesDe), true) : '');

  // ---- Guardar, deshacer ----------------------------------------------------------------------
  let saveTimer = null;
  function guardarPronto() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(guardarYa, 350);
  }
  function guardarYa() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!state.carta) return;
    D.guardar(state.carta);
    if (!state.guardada) {
      state.guardada = true;
      history.replaceState(null, '', `#/c/${state.carta.uid}`);
    }
    pintarHist();
  }
  window.addEventListener('pagehide', () => { if (saveTimer) guardarYa(); });
  const foto = () => JSON.stringify({ nombre: state.carta.nombre, proyecto: state.carta.proyecto, gantt: state.carta.gantt });
  /* Antes de cambiar la carta: lo de ahora queda para Ctrl+Z. grupo: escribir en el mismo campo es un solo paso. */
  function antes(grupo) {
    const h = state.hist;
    if (grupo && h.grupo === grupo) return;
    h.undo.push(foto());
    if (h.undo.length > 100) h.undo.shift();
    h.redo = [];
    h.grupo = grupo || null;
  }
  function volver(desde, hacia) {
    const h = state.hist;
    if (!h[desde].length || !state.carta) return;
    h[hacia].push(foto());
    const x = JSON.parse(h[desde].pop());
    Object.assign(state.carta, { nombre: x.nombre, proyecto: x.proyecto, gantt: x.gantt });
    h.grupo = null;
    renderCarta();
    guardarPronto();
    toast(desde === 'undo' ? 'Deshecho' : 'Rehecho');
  }
  function pintarHist() {
    const u = $('[data-act="deshacer"]'), r = $('[data-act="rehacer"]');
    if (u) u.disabled = !state.hist.undo.length;
    if (r) r.disabled = !state.hist.redo.length;
  }

  // ---- Rutas ----------------------------------------------------------------------------------
  function route() {
    closePop();
    if (typeof cerrarFicha === 'function') cerrarFicha();
    const dlg = $('#modal');
    if (dlg.open) dlg.close();
    if (saveTimer) guardarYa();
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 'c' && parts[1]) {
      if (state.carta && state.carta.uid === parts[1] && $('.g-volver', app)) return;   // ya está abierta
      const c = D.get(parts[1]);
      if (c && !c.eliminado) return abrir(c, true);
      if (state.carta && state.carta.uid === parts[1]) return abrir(state.carta, state.guardada);
      toast('Esa Carta Gantt no está en este navegador.', true);
      return irA('#/');
    }
    if (parts[0] === 'proyecto' && parts[1]) {
      const c = D.deProyecto(parts[1]);
      if (c) { history.replaceState(null, '', `#/c/${c.uid}`); return abrir(c, true); }
      const p = D.proyecto(parts[1]);
      if (!p) {
        state.aviso = 'Ese proyecto del Formulador no está en este navegador ni en la carpeta del equipo (si la conectas, aparece).';
        return irA('#/');
      }
      return abrir(D.nueva({ proyecto: D.fotoProyecto(p) }), false);
    }
    state.carta = null;
    renderLista();
  }
  function irA(hash) {
    if (location.hash === hash) route(); else location.hash = hash;
  }
  function abrir(c, guardada) {
    if (!state.carta || state.carta.uid !== c.uid) state.hist = { undo: [], redo: [], grupo: null };
    state.carta = c;
    state.guardada = guardada;
    renderCarta();
  }

  // ---- La carpeta del equipo ------------------------------------------------------------------
  function lineaCarpeta() {
    const i = D.info();
    if (!i.disponible) return '<span>Este navegador no puede abrir la carpeta del equipo: las cartas quedan solo aquí. Usa <b>Chrome o Edge de escritorio</b> para compartirlas.</span>';
    if (i.sinCarpeta) return `<span>Conecta la <b>carpeta del equipo</b> para compartir las cartas y elegir los proyectos que formuló el equipo.</span><button type="button" class="btn btn-sm" data-act="carpeta">${ICON.folder}Conectar la carpeta</button>`;
    if (i.sinPermiso) return `<span>Da el permiso de esta sesión para usar la <b>carpeta del equipo</b>.</span><button type="button" class="btn btn-sm" data-act="carpeta">${ICON.folder}Dar permiso</button>`;
    if (i.error) return `<span class="af-aviso">No se pudo leer la carpeta del equipo: ${esc(i.error)}</span><button type="button" class="btn btn-sm" data-act="carpeta">Reintentar</button>`;
    if (i.sincronizando) return '<span>Revisando la carpeta del equipo…</span>';
    return `<span>${ICON.folder}Compartidas con el equipo por la carpeta de intercambio${i.pendientes ? ` · ${plural(i.pendientes, 'cambio')} por subir` : i.ultima ? ' · al día' : ''}.</span>`;
  }
  function pintarCarpeta() { pintar($('#g-carpeta'), lineaCarpeta()); }

  // ---- Lista de cartas ------------------------------------------------------------------------
  function resumenDe(c) {
    if (!c.gantt.tareas.length) return null;
    try { const r = QG.calcular(c.gantt, D.hoy()); return { r, avance: D.avanceDe(r) }; } catch (e) { return null; }
  }
  function renderLista() {
    document.title = 'Cartas Gantt — QUEMPIN';
    const todas = D.all().slice().sort((a, b) => String(b.modificado || '').localeCompare(String(a.modificado || '')));
    const eliminadas = D.papelera();
    const aviso = state.aviso;
    state.aviso = '';
    app.innerHTML = `<div class="viz-container page g-pagina">
      <div class="page-head">
        <div>
          <h2>Cartas Gantt</h2>
          <p>El programa de trabajo de cada proyecto: tareas, hitos, dependencias y ruta crítica, en PDF y Excel.</p>
        </div>
        ${todas.length ? `<div class="actions"><button class="btn btn-primario" data-act="nueva">${ICON.plus}Nueva Carta Gantt</button></div>` : ''}
      </div>
      ${aviso ? `<div class="nota" role="status"><span>${esc(aviso)}</span></div>` : ''}
      <p class="g-carpeta" id="g-carpeta"></p>
      ${todas.length ? `
        <div class="viz-filterbar"><div class="viz-filtergrid">
          <div class="viz-field span-6"><label for="g-buscar">Buscar</label>
            <input type="search" id="g-buscar" class="${state.q ? 'is-set' : ''}" placeholder="Nombre, código, título o cliente" value="${esc(state.q)}" autocomplete="off"></div>
        </div></div>
        <div class="tabla-contenedor">
          <table class="tbl tbl-apilable tbl-cartas">
            <thead><tr><th>Carta</th><th>Proyecto del Formulador</th><th class="num">Tareas</th><th>Inicio</th><th>Término</th><th class="num">Plazo</th><th class="num">Avance</th><th>Modificada</th><th><span class="visualmente-oculto">Acciones</span></th></tr></thead>
            <tbody id="g-lista"></tbody>
          </table>
        </div>` : `<div class="hub-grid">
          <article class="hub-card">
            <div class="hub-card-cabecera"><div class="icon" aria-hidden="true">${ICON.gantt}</div><h3>Nueva Carta Gantt</h3></div>
            <p class="desc">Elige un proyecto del Formulador para crear las tareas desde sus partidas, o parte con una carta suelta.</p>
            <button class="btn btn-primario" data-act="nueva">Crear Carta Gantt →</button>
          </article>
        </div>`}
      ${eliminadas.length ? `<details class="panel plegable g-eliminadas" data-open-key="g-eliminadas" ${abiertos.has('g-eliminadas') ? 'open' : ''}>
        <summary><span class="pl-t"><span class="seccion-titulo">Eliminadas</span><span class="pl-res">${plural(eliminadas.length, 'carta')}</span></span><span class="pl-accion" aria-hidden="true"></span></summary>
        <div class="pl-cuerpo"><ul class="g-papelera">${eliminadas.map((c) => `<li><span><b>${esc(titulo(c))}</b>${c.proyecto ? ` · ${esc(identProyecto(c.proyecto))}` : ''} · eliminada el ${esc(fechaHora(c.eliminado))}</span>
          <button type="button" class="btn btn-sm" data-act="restaurar" data-uid="${esc(c.uid)}">${ICON.restore}Restaurar</button></li>`).join('')}</ul></div>
      </details>` : ''}
    </div>`;
    pintarCarpeta();
    pintarFilas();
  }
  /* Dentro del Portal, las cartas del año elegido en su cabecera (../js/filtro-anio.js): las que tienen trabajo en ese año;
     sin tareas o sin fechas, el de su última modificación. */
  const QAn = window.QuempinAnio;
  function aniosDe(c) {
    const s = resumenDe(c);
    const a = s && !s.r.abiertas ? QAn.deFecha(QG.aIso(s.r.inicio)) : null, b = a ? QAn.deFecha(QG.aIso(s.r.termino)) : null;
    if (a && b) return Array.from({ length: b - a + 1 }, (_, i) => a + i);
    return [QAn.deFecha(c.modificado) || QAn.SIN_FECHA];
  }
  const elAnioDe = (c) => { const as = aniosDe(c); return as.find(QAn.vale) || as[as.length - 1]; };
  QAn.alCambiar(() => pintarFilas());
  function pintarFilas() {
    const tb = $('#g-lista');
    if (!tb) return;
    const delAnio = QAn.filtrar(D.all(), elAnioDe);
    QAn.nota(delAnio.fuera, 'carta', 'cartas', $('.viz-filterbar'));
    const q = norm(state.q.trim());
    const lista = delAnio.dentro.sort((a, b) => String(b.modificado || '').localeCompare(String(a.modificado || '')))
      .filter((c) => !q || norm([c.nombre, c.proyecto && c.proyecto.codigo, c.proyecto && c.proyecto.titulo, c.proyecto && c.proyecto.cliente].join(' ')).includes(q));
    pintar(tb, lista.length ? lista.map((c) => {
      const s = resumenDe(c);
      const pr = datosProyecto(c);
      return `<tr data-abrir="${esc(c.uid)}" tabindex="0">
        <td data-label="Carta"><b>${esc(titulo(c))}</b></td>
        <td data-label="Proyecto">${pr ? `<span class="code-badge">${esc(identProyecto(pr))}</span> ${esc(pr.cliente || '')}` : '<span class="muted">Carta suelta</span>'}</td>
        <td data-label="Tareas" class="num">${c.gantt.tareas.length}</td>
        <td data-label="Inicio">${s ? esc(fechaG(s.r.inicio, s.r.abiertas)) : '—'}</td>
        <td data-label="Término">${s ? esc(fechaG(s.r.termino, s.r.abiertas)) : '—'}</td>
        <td data-label="Plazo" class="num">${s ? `${s.r.plazoLaborable} ${s.r.calendario.habiles ? 'd háb.' : 'd'}` : '—'}</td>
        <td data-label="Avance" class="num">${s ? `${s.avance} %` : '—'}</td>
        <td data-label="Modificada" class="small">${esc(fechaHora(c.modificado))}${c.modificadoPor ? ` · ${esc(c.modificadoPor)}` : ''}</td>
        <td class="cell-actions"><button type="button" class="icon-btn" data-menu="carta" data-uid="${esc(c.uid)}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${esc(titulo(c))}">${ICON.more}</button></td>
      </tr>`;
    }).join('') : `<tr><td colspan="9" class="muted">${q ? 'Ninguna carta coincide con la búsqueda.' : 'Ninguna carta del año elegido.'}</td></tr>`);
  }

  /* Elegir un proyecto del Formulador (o ninguno: carta suelta). Devuelve 'p:<uid>', 'suelta' o null. */
  async function elegirProyecto(titulo, actual) {
    const ps = D.proyectosFormulador();
    const fila = (p) => {
      const c = D.deProyecto(p.uid);
      const yo = actual && actual === p.uid;
      return `<button class="g-pfila ${yo ? 'sel' : ''}" value="p:${esc(p.uid)}" data-q="${esc(norm([p.codigo, p.titulo, p.cliente, p.responsable].join(' ')))}">
        <span class="g-pfila-t"><span class="code-badge">${esc(identProyecto(p))}</span> ${esc(p.titulo || 'Sin título')}</span>
        <span class="g-pfila-d">${esc([p.cliente, p.responsable ? `Responsable ${p.responsable}` : '', p.estado].filter(Boolean).join(' · '))}${yo ? ' · el de ahora' : c ? ' · ya tiene su Carta Gantt' : ''}</span>
      </button>`;
    };
    const i = D.info();
    const sinCarpeta = i.disponible && (i.sinCarpeta || i.sinPermiso);
    return ask({
      title: titulo, wide: true,
      body: `<p class="small">Con un proyecto, las tareas se pueden crear desde sus partidas y la carta lleva su código. ${sinCarpeta ? 'Conecta la carpeta del equipo para ver también los que formularon tus colegas.' : ''}</p>
        ${ps.length ? `<div class="campo"><label for="g-pbuscar">Buscar proyecto</label><input class="input" type="search" id="g-pbuscar" placeholder="Código, título, cliente o responsable" autocomplete="off"></div>
        <div class="g-plista" id="g-plista">${ps.map(fila).join('')}<p class="muted small" id="g-pnada" hidden>Ningún proyecto coincide.</p></div>`
          : '<p class="muted">Todavía no hay proyectos del Formulador en este navegador.</p>'}
        <p class="g-psuelta"><button class="btn" value="suelta">${ICON.gantt}Sin proyecto: carta suelta, con nombre propio</button></p>`,
      buttons: [{ label: 'Cancelar', value: '' }],
      alAbrir: (dlg) => {
        const b = $('#g-pbuscar', dlg);
        if (!b) return;
        // Enter en la búsqueda no elige el primer proyecto de la lista
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
        b.addEventListener('input', () => {
          const q = norm(b.value.trim());
          let n = 0;
          $$('.g-pfila', dlg).forEach((f) => { f.hidden = !!q && !f.dataset.q.includes(q); if (!f.hidden) n++; });
          $('#g-pnada', dlg).hidden = n > 0;
        });
      }
    });
  }
  async function nuevaCarta() {
    const v = await elegirProyecto('Nueva Carta Gantt');
    if (!v) return;
    if (v === 'suelta') {
      const c = D.nueva({});
      abiertos.add('g-cfg');
      location.hash = `#/c/${c.uid}`;
      abrir(c, false);
      const n = $('#g-nombre');
      if (n) n.focus();
      return;
    }
    const puid = v.slice(2);
    const ya = D.deProyecto(puid);
    if (ya) { toast('Ese proyecto ya tiene su Carta Gantt: se abre.'); location.hash = `#/c/${ya.uid}`; return; }
    location.hash = `#/proyecto/${encodeURIComponent(puid)}`;
  }

  // ---- Una carta ------------------------------------------------------------------------------
  function renderCarta() {
    const c = state.carta;
    const g = c.gantt;
    const pr = datosProyecto(c);
    const pf = proyectoDe(c);
    const partidas = pf ? D.partidasDe(pf) : [];
    const cods = new Map(partidas.map((pt) => [pt.uid, pt]));
    const sinTarea = partidas.filter((pt) => !g.tareas.some((t) => t.partida === pt.uid)).length;
    const nums = numeros(g);
    document.title = `${titulo(c)} — Carta Gantt QUEMPIN`;
    const ayuda = `<p><b>Crear desde las partidas</b> agrega una tarea por partida del proyecto del Formulador, una tras otra, con la duración que sugiere su mano de obra (días por unidad × cantidad, con una cuadrilla), más un hito de inicio y uno de entrega. Todo se puede cambiar.</p>
      <p><b>Predecesoras</b>: el N° de las tareas que van antes, separados por coma. <b>2</b> = empieza cuando termina la 2; <b>2CC</b> = empieza cuando empieza la 2; <b>2FF</b> = termina cuando termina la 2. <b>+n</b> o <b>−n</b> suma o resta días: <b>2+3</b> empieza tres días después de que termina la 2.</p>
      <p><b>Subtareas</b>: con <b>+ Subtarea</b> o el menú ⋯ de una tarea (<b>Agregar subtarea</b>, <b>Pasar a subtarea</b>; también Alt+Shift+→ y Alt+Shift+←) una tarea queda dentro de la de arriba: 1 Mantenimiento quemador, 1.1 Desmontar quemador, 1.2 Limpieza… La tarea principal resume a las suyas: sus días, fechas y avance salen de ellas. En predecesoras se escribe <b>1.2</b>; escribir <b>1</b> espera a que terminen todas las subtareas de la 1.</p>
      <p><b>Dibujar una tarea</b>: en un espacio libre de la lámina, arrastra el mouse del primer al último día (en cualquier sentido) o marca dos puntos. Se abre una ventana para su nombre, si va como subtarea, su responsable y sus predecesoras. La tarea dura los días del período y empieza «no antes de» su primer día. Esc cancela.</p>
      <p><b>Fechas abiertas</b> (en «Carta y calendario»): sin fecha fija, el programa se muestra en semanas desde el inicio: <b>Sem 1 · lun</b>, Sem 2… En «No antes de» se escribe S2, S3 mié o día 8.</p>
      <p><b>No antes de</b> fija la fecha más temprana de una tarea. La <b>ruta crítica</b>, en naranja, son las tareas sin holgura: si una se atrasa, se atrasa el término del proyecto.</p>
      <p>Los días son <b>hábiles</b> (lunes a viernes, sin los días no laborables que indiques) o <b>corridos</b>, según el calendario. Ctrl+Z deshace y Ctrl+Y rehace.</p>`;
    const opcCal = [{ v: 'habiles', l: 'Días hábiles', tip: 'Lunes a viernes, sin los días no laborables' }, { v: 'corridos', l: 'Días corridos', tip: 'Todos los días cuentan' }]
      .map((o) => Object.assign(o, { checked: (g.calendario || 'habiles') === o.v }));
    const escala = g.escala || 'auto';
    const opcEscala = [['auto', 'Auto', 'Según el plazo'], ['dias', 'Días'], ['semanas', 'Semanas'], ['meses', 'Meses']]
      .map(([v, l, t]) => ({ v, l, tip: t, checked: escala === v }));
    const enlaceF = pr ? `../#/p/${encodeURIComponent(pr.uid)}/ficha` : '';
    const ab = QG.abiertas(g);
    const opcFechas = [{ v: '', l: 'Con fecha', tip: 'Cada tarea con su fecha: 04-12-2026' }, { v: 'abiertas', l: 'Abiertas', tip: 'Sin fecha fija: Semana 1, Semana 2… desde el inicio' }]
      .map((o) => Object.assign(o, { checked: (ab ? 'abiertas' : '') === o.v }));
    const cuerpoCfg = `<div class="fila-campos">
        <div class="campo"><label for="g-nombre">Nombre de la carta ${pr ? '<span class="opc">(opcional)</span>' : ''}</label><input class="input" id="g-nombre" data-c="nombre" value="${esc(c.nombre)}" placeholder="${esc(pr ? pr.titulo || 'Título del proyecto' : 'Ej.: Mantención planta Quintero')}" autocomplete="off">
          <span class="hint">${pr ? 'Sin nombre, la carta lleva el título del proyecto.' : 'Una carta suelta se reconoce por su nombre.'}</span></div>
        <div class="campo"><span class="lbl">Proyecto del Formulador</span>
          <div class="g-vinculo">${pr ? `<span class="code-badge">${esc(identProyecto(pr))}</span> <span>${esc(pr.titulo || '')}</span>` : '<span class="muted">Ninguno: carta suelta</span>'}
            <button type="button" class="btn btn-sm" data-act="vincular">${pr ? 'Cambiar…' : 'Elegir…'}</button></div>
          <span class="hint">${pr && !pf ? 'El proyecto no está en este navegador ni en la carpeta del equipo: no se pueden crear tareas desde sus partidas.' : 'Las tareas creadas desde las partidas llevan su código.'}</span></div>
      </div>
      <div class="fila-campos">
        <div class="campo"><span class="lbl">Fechas</span>${seg('g-fechas', opcFechas, 'data-g="fechas"', 'Fechas')}
          <span class="hint">${ab ? 'Sin fecha fija: el programa se cuenta en semanas desde el inicio (Sem 1 · lun).' : 'Abiertas: Semana 1, Semana 2… en vez de fechas.'}</span></div>
        ${ab ? '' : `<div class="campo"><label for="g-inicio">Fecha de inicio</label><input class="input" type="date" id="g-inicio" data-g="inicio" value="${esc(g.inicio || '')}">
          <span class="hint">${g.inicio ? 'El primer día de trabajo.' : `Sin fecha, el programa parte hoy (${esc(fechaG(QG.aDia(D.hoy())))}).`}</span></div>`}
        <div class="campo"><span class="lbl">Calendario</span>${seg('g-cal', opcCal, 'data-g="calendario"', 'Calendario')}</div>
      </div>
      ${ab ? '' : `<div class="campo"><label for="g-nolab">Días no laborables <span class="opc">(opcional)</span></label><input class="input" id="g-nolab" data-g="noLaborables" value="${esc(listaFechas(g.noLaborables))}" placeholder="Ej.: 18-09-2026, 19-09-2026" autocomplete="off">
        <span class="hint">Feriados o días sin faena, separados por coma. Solo cuentan con el calendario de días hábiles.</span></div>`}`;
    const est = QG.estructura(g.tareas);
    const rows = g.tareas.map((t, i) => {
      const n = est[i].num;
      const sub = est[i].nivel === 2;
      const grupo = est[i].hijos.length > 0;
      const hito = t.hito && !grupo;
      const pt = t.partida ? cods.get(t.partida) : null;
      return `<tr data-row="${t.uid}" class="${hito ? 'g-hito' : ''}${sub ? ' g-sub' : ''}${grupo ? ' g-grupo' : ''}">
        <td class="code"><span class="g-num">${n}</span></td>
        <td data-label="Tarea"><div class="g-tarea">${hito ? '<span class="g-rombo" aria-hidden="true"></span>' : ''}<input class="ci desc" data-g="nombre" data-gt="${t.uid}" value="${esc(t.nombre || '')}" aria-label="Nombre de la tarea ${n}" placeholder="${hito ? 'Ej.: Entrega de la obra' : sub ? 'Ej.: Desmontar quemador' : 'Ej.: Montaje de la caldera'}">${pt ? `<span class="pcode" data-tip="<b>Desde la partida ${esc(pt.code)}</b>${esc(pt.descripcion || '')}">${esc(pt.code)}</span>` : ''}</div></td>
        <td data-label="Responsable" class="g-opc"><input class="ci" data-g="responsable" data-gt="${t.uid}" value="${esc(t.responsable || '')}" aria-label="Responsable de la tarea ${n}"></td>
        <td data-label="Días" class="num tercio">${grupo ? `<span class="g-calc" data-gc="dur:${t.uid}" data-tip="<b>Tarea principal</b>Sus días salen de sus subtareas"></span>` : hito ? '<span class="g-es-hito">hito</span>' : `<input class="ci num w-xs" type="number" min="1" step="1" inputmode="numeric" data-g="duracion" data-gt="${t.uid}" value="${esc(t.duracion)}" aria-label="Duración de la tarea ${n}, en días">`}</td>
        <td data-label="Predecesoras" class="tercio"><input class="ci w-sm" data-g="predecesoras" data-gt="${t.uid}" value="${esc(QG.textoPredecesoras(t, nums))}" placeholder="—" autocomplete="off" aria-label="Predecesoras de la tarea ${n}" data-tip="<b>Predecesoras</b>N° de las tareas que van antes: 2, 3CC, 4+2"></td>
        <td data-label="No antes de" class="g-opc tercio">${ab
          ? `<input class="ci" data-g="noAntesDe" data-gt="${t.uid}" value="${esc(textoNad(t))}" placeholder="Ej.: S2" autocomplete="off" aria-label="Semana más temprana de la tarea ${n}" data-tip="<b>No antes de</b>S2 · S3 mié · día 8">`
          : `<input class="ci" type="date" data-g="noAntesDe" data-gt="${t.uid}" value="${esc(t.noAntesDe || '')}" aria-label="Fecha más temprana de la tarea ${n}">`}</td>
        <td data-label="Avance %" class="num g-opc tercio">${grupo ? `<span class="g-calc" data-gc="av:${t.uid}" data-tip="<b>Tarea principal</b>Su avance sale de sus subtareas, ponderado por sus días"></span>` : hito ? '' : `<input class="ci num w-xs" type="number" min="0" max="100" step="5" inputmode="numeric" data-g="avance" data-gt="${t.uid}" value="${esc(t.avance || 0)}" aria-label="Avance de la tarea ${n}, en porcentaje">`}</td>
        <td data-label="Inicio" class="calc tercio" data-gc="ini:${t.uid}"></td>
        <td data-label="Término" class="calc tercio" data-gc="fin:${t.uid}"></td>
        <td class="cell-actions"><span class="g-mover">${[[-1, 'arriba', 'Subir', ICON.up], [1, 'abajo', 'Bajar', ICON.down]].map(([dir, k, txt, ic]) =>
          `<button type="button" class="icon-btn" data-mover="${k}" data-uid="${t.uid}" ${destino(g.tareas, i, dir) < 0 ? 'disabled' : ''} aria-label="${txt} la tarea ${n}${grupo ? ', con sus subtareas' : ''}" title="${txt}${grupo ? ' (con sus subtareas)' : ''}">${ic}</button>`).join('')}</span><button type="button" class="icon-btn" data-menu="tarea" data-uid="${t.uid}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de la tarea ${n}" title="Acciones de la tarea ${n}">${ICON.more}</button></td>
      </tr>`;
    }).join('');
    const vacio = `<div class="g-vacio">
        <p><b>Todavía no hay tareas.</b> ${partidas.length ? `Puedes partir de las ${plural(partidas.length, 'partida')} del proyecto o escribir las tareas a mano.` : pr ? 'El proyecto no tiene partidas a la vista: escribe las tareas a mano.' : 'Escribe las tareas a mano, o elige un proyecto del Formulador para crearlas desde sus partidas.'}</p>
        <div class="actions">${partidas.length ? `<button type="button" class="btn btn-primario" data-act="g-partidas">${ICON.layers}Crear desde las partidas</button>` : ''}
          <button type="button" class="btn" data-act="g-tarea">${ICON.plus}Agregar una tarea</button></div>
      </div>`;
    app.innerHTML = `<div class="viz-container page g-pagina">
      <a class="g-volver" href="#/">${ICON.back}Todas las cartas</a>
      <div class="paso-head">
        <div class="paso-head-txt">
          <h3 class="paso-titulo"><span class="paso-num">${pr ? esc(identProyecto(pr)) : 'Carta suelta'}</span><span id="g-titulo">${esc(titulo(c))}</span></h3>
          <p class="paso-proposito">${pr ? esc([pr.cliente, pr.responsable ? `Responsable ${pr.responsable}` : ''].filter(Boolean).join(' · ')) || 'Programa de trabajo del proyecto' : 'Programa de trabajo, sin proyecto del Formulador'}${state.guardada ? '' : ' · <span class="muted">se guarda con el primer cambio</span>'}</p>
        </div>
        <div class="g-cab-acc">
          <button type="button" class="icon-btn" data-act="deshacer" aria-label="Deshacer (Ctrl+Z)" title="Deshacer (Ctrl+Z)">${ICON.deshacer}</button>
          <button type="button" class="icon-btn" data-act="rehacer" aria-label="Rehacer (Ctrl+Y)" title="Rehacer (Ctrl+Y)">${ICON.rehacer}</button>
          ${enlaceF ? `<a class="btn btn-sm" href="${esc(enlaceF)}">${ICON.open}Abrir en el Formulador</a>` : ''}
          <details class="ayuda no-print"><summary><span>Cómo se usa</span></summary><div class="ayuda-body">${ayuda}</div></details>
        </div>
      </div>
      <p class="g-carpeta" id="g-carpeta"></p>
      ${plegable('g-cfg', 'Carta y calendario', esc(resumenCalendario(g)), cuerpoCfg)}
      ${g.tareas.length ? `<div id="g-errores"></div>
      <div id="g-resumen" class="kpis g-resumen" role="status"></div>
      <div class="g-lamina-cab">
        <span class="seccion-titulo">Lámina</span>
        <div class="g-lamina-ctl">${seg('g-escala', opcEscala, 'data-g="escala"', 'Escala de la lámina', 'g-escala')}
          <button type="button" class="btn btn-primario btn-sm" data-act="g-pdf">${ICON.download}Descargar PDF</button>
          <button type="button" class="btn btn-sm" data-act="g-excel">${ICON.sheet}Excel</button></div>
      </div>
      <div class="gantt-lienzo" id="g-lienzo"></div>
      <div class="g-leyenda small" id="g-leyenda">
        <span><i class="gl-barra"></i>Tarea</span><span><i class="gl-barra gl-critica"></i>Ruta crítica</span>
        <span><i class="gl-barra gl-avance"></i>Avance</span><span><i class="gl-holgura"></i>Holgura</span>
        <span><i class="gl-grupo"></i>Tarea principal</span><span><i class="gl-rombo"></i>Hito</span><span><i class="gl-hoy"></i>Hoy</span>
        <span class="muted gl-nota">Pasa el mouse por una barra para ver el detalle; con un clic vas a su fila. Arrastra en un espacio libre (o marca dos puntos) para crear una tarea.</span>
      </div>
      <div class="tbl-toolbar g-toolbar">
        <div class="left"><span class="seccion-titulo">Tareas <span class="tn">${plural(g.tareas.length, 'fila')}</span></span></div>
        <div class="right">
          ${sinTarea ? `<button type="button" class="btn btn-sm" data-act="g-partidas" data-tip="<b>Desde las partidas</b>Agrega una tarea por cada partida que todavía no tiene la suya">${ICON.layers}Desde las partidas (${sinTarea})</button>` : ''}
          <button type="button" class="btn btn-sm" data-act="g-hito">${ICON.plus}Hito</button>
          <button type="button" class="btn btn-sm" data-act="g-subtarea" data-tip="<b>Subtarea</b>Dentro de la última tarea principal: 1.1, 1.2…<div class=&quot;tt-hint&quot;>Para otra tarea: su menú ⋯</div>">${ICON.sangria}Subtarea</button>
          <button type="button" class="btn btn-sm" data-act="g-tarea">${ICON.plus}Tarea</button>
        </div>
      </div>
      <div class="tabla-contenedor">
        <table class="tbl tbl-apilable tbl-gantt">
          <colgroup><col class="c-n"><col><col class="c-resp g-opc"><col class="c-dias"><col class="c-pred"><col class="c-nad g-opc"><col class="c-av g-opc"><col class="c-fecha"><col class="c-fecha"><col class="c-acc"></colgroup>
          <thead><tr><th>N°</th><th>Tarea</th><th class="g-opc">Responsable</th><th class="num">Días</th><th>Predecesoras</th><th class="g-opc">No antes de</th><th class="num g-opc">Avance</th><th>Inicio</th><th>Término</th><th><span class="visualmente-oculto">Acciones</span></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="small muted g-pie-borrar"><span>Enter en el nombre baja a la tarea siguiente; en la última, agrega una nueva. Alt+Shift+→ la pasa a subtarea; Alt+Shift+← la devuelve.</span><button type="button" class="link-btn" data-act="g-borrar">Borrar todas las tareas</button></p>` : vacio}
      ${state.guardada ? `<p class="small muted g-pie-carta">Guardada el ${esc(fechaHora(c.modificado))}${c.modificadoPor ? ` por ${esc(c.modificadoPor)}` : ''}.</p>` : ''}
    </div>`;
    pintarCarpeta();
    pintarHist();
    pintarCalculo();
  }

  /* Lo calculado (fechas, resumen, ruta crítica y la lámina) sin redibujar los campos */
  function pintarCalculo() {
    const c = state.carta;
    if (!c) return;
    const g = c.gantt;
    const res = programa();
    const nums = numeros(g);
    const porUid = new Map(res.tareas.map((t) => [t.uid, t]));
    res.tareas.forEach((t) => {
      texto($(`[data-gc="ini:${t.uid}"]`, app), fechaG(t.dIni, res.abiertas));
      texto($(`[data-gc="fin:${t.uid}"]`, app), fechaG(t.dFin, res.abiertas));
      if (t.grupo) {
        texto($(`[data-gc="dur:${t.uid}"]`, app), String(t.dur));
        texto($(`[data-gc="av:${t.uid}"]`, app), `${t.avance} %`);
      }
      const tr = $(`tr[data-row="${t.uid}"]`, app);
      if (tr) tr.classList.toggle('g-critica', t.critica);
      const inp = $(`[data-g="predecesoras"][data-gt="${t.uid}"]`, app);
      if (inp) {
        const ds = (t.predecesoras || []).filter((d) => porUid.has(d.uid));
        const tp = ds.length
          ? `<b>Va después de</b>${ds.map((d) => { const x = porUid.get(d.uid); const des = Number(d.desfase) || 0; return `${nums.get(d.uid)} · ${esc(x.nombre || 'Sin nombre')} (${QG.NOMBRE_TIPO[d.tipo] || QG.NOMBRE_TIPO.FC}${des ? `, ${des > 0 ? '+' : '−'}${Math.abs(des)} d` : ''})`; }).join('<br>')}<div class="tt-hint">2 · 3CC · 4FF · 2+3</div>`
          : '<b>Predecesoras</b>N° de las tareas que van antes: 2, 3CC, 4+2<div class="tt-hint">Vacío: parte al inicio del proyecto</div>';
        if (inp.dataset.tip !== tp) inp.dataset.tip = tp;
      }
    });
    texto($('#res-g-cfg'), resumenCalendario(g));
    texto($('#g-titulo'), titulo(c));
    const tipoDias = res.calendario.habiles ? 'días hábiles' : 'días corridos';
    const conDur = res.tareas.filter((t) => !t.hito && !t.grupo);
    const sinGrupos = res.tareas.filter((t) => !t.grupo).length;
    const durTotal = conDur.reduce((a, t) => a + t.dur, 0);
    const avance = D.avanceDe(res);
    const crit = res.criticas;
    pintar($('#g-resumen'), res.tareas.length ? [
      kpiTop('Inicio', esc(fechaG(res.inicio, res.abiertas)), res.abiertas ? 'Fechas abiertas' : g.inicio ? 'Primer día de trabajo' : 'Sin fecha fija: parte hoy'),
      kpiTop('Término', esc(fechaG(res.termino, res.abiertas)), 'Entrega de la obra', 'accent'),
      kpiTop('Plazo', `${res.plazoLaborable} <span class="unit">${tipoDias}</span>`, res.calendario.habiles ? `${res.plazoCorrido} días corridos` : 'Todos los días cuentan'),
      kpiTop('Ruta crítica', `${crit.length} <span class="unit">de ${sinGrupos}</span>`, crit.length ? `${crit.length === 1 ? 'Tarea' : 'Tareas'} ${crit.join(', ')}` : '—', '', 'Las tareas sin holgura: si una se atrasa, se atrasa el término del proyecto.'),
      kpiTop('Avance', `${avance} <span class="unit">%</span>`, durTotal ? 'Ponderado por la duración' : 'Solo hitos', avance >= 100 ? 'sem-ok' : '')
    ].join('') : '');
    pintar($('#g-errores'), res.errores.length ? `<div class="nota" role="alert"><span>${res.errores.map(esc).join('<br>')}</span></div>` : '');
    const cont = $('#g-lienzo');
    if (!cont) return;
    if (!res.tareas.length) { pintar(cont, ''); return; }
    const escala = QG.escalaDe(g, res);
    const auto = $('input[name="g-escala"][value="auto"]', app);
    if (auto) auto.closest('label').dataset.tip = `<b>Escala automática</b>Ahora en ${{ dias: 'días', semanas: 'semanas', meses: 'meses' }[escala]}, según el plazo`;
    const ancho = Math.max(640, Math.floor(cont.clientWidth) - 2);
    const hoy = QG.aDia(D.hoy());
    const ley = (cls, ver) => { const i = $(`#g-leyenda .${cls}`); if (i) i.parentElement.hidden = !ver; };
    ley('gl-hoy', !res.abiertas && hoy >= res.inicio && hoy <= res.termino + 1);
    ley('gl-holgura', conDur.some((t) => !t.critica && t.holgura > 0));
    ley('gl-grupo', res.tareas.some((t) => t.grupo));
    ley('gl-avance', conDur.some((t) => Number(t.avance) > 0));
    ley('gl-rombo', res.tareas.some((t) => t.hito));
    const lam = QG.dibujo(res, res.tareas, {
      ancho, escala, columnas: false, filaAlto: 26, cabeceraAlto: 38, size: 11, pantalla: true, etiquetas: true, hoy,
      nombreAncho: Math.round(Math.max(170, Math.min(280, ancho * 0.24))),
      // Lugar libre después del término, para dibujar ahí tareas nuevas con el mouse
      margenFinal: Math.max(10, Math.round((res.termino - res.inicio) * 0.25))
    });
    dib.eje = Object.assign({ ancho: lam.ancho, alto: lam.alto }, lam.eje);
    dib.res = res;
    pintar(cont, QG.svg(lam));
    if (!$('.g-sel', cont)) cont.insertAdjacentHTML('beforeend', '<div class="g-sel" hidden><span class="g-sel-t"></span></div>');
    mostrarSel();
    if (enfoque) marcar(enfoque);
  }
  // ---- Dibujar una tarea en la lámina (pedido del usuario, 2026-11-27) -------------------------
  /* En el espacio de tiempo de la lámina se arrastra el mouse de un día a otro (en cualquier sentido) o
     se marcan dos puntos: inicio y término. Se abre una ventana flotante pequeña para el nombre, dónde
     va (tarea o subtarea de…), responsable y predecesoras. La tarea nueva dura los días laborables del
     período y lleva «no antes de» = su primer día: queda donde se dibujó (las predecesoras pueden
     correrla más tarde). */
  const dib = { eje: null, res: null, arrastre: null, pendiente: null, sel: null };
  /* Un punto del mouse en la lámina: { x, y (en puntos de la lámina), d (día o null fuera del tiempo), fila } */
  function puntoLamina(ev) {
    const e = dib.eje;
    const sv = $('#g-lienzo svg');
    if (!e || !sv) return null;
    const r = sv.getBoundingClientRect();
    if (!r.width) return null;
    const k = e.ancho / r.width;
    const x = (ev.clientX - r.left) * k, y = (ev.clientY - r.top) * k;
    const d = x < e.x0 || x > e.x1 ? null : Math.max(e.d0, Math.min(e.d1 - 1, e.d0 + Math.floor((x - e.x0) / e.px)));
    const i = Math.floor((y - e.H) / e.F);
    return { x, y, d, fila: y >= e.H && i >= 0 && i < e.filas.length ? e.filas[i] : null, dentro: y >= e.H && y <= e.alto };
  }
  /* El período marcado: días laborables, primer día laborable y su texto */
  function periodo(a, b) {
    const res = dib.res;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const cal = res.calendario;
    const ia = cal.indice(lo), ib = cal.indice(hi + 1);
    const dias = Math.max(1, ib - ia);
    const ini = cal.fecha(ia), fin = cal.fecha(ia + dias - 1);
    const unidad = cal.habiles ? (dias === 1 ? 'día hábil' : 'días hábiles') : (dias === 1 ? 'día' : 'días');
    return { lo, hi, dias, ini, fin, texto: `${fechaG(ini, res.abiertas)} → ${fechaG(fin, res.abiertas)} · ${dias} ${unidad}` };
  }
  /* La franja naranja sobre la lámina (encima del SVG; no lo redibuja) */
  function mostrarSel() {
    const cont = $('#g-lienzo');
    const el = cont && $('.g-sel', cont);
    if (!el) return;
    const sel = dib.sel || (dib.pendiente !== null ? { a: dib.pendiente, b: dib.pendiente, punto: true } : null);
    const e = dib.eje, sv = $('svg', cont);
    if (!sel || !e || !sv) { el.hidden = true; return; }
    const rs = sv.getBoundingClientRect(), rc = cont.getBoundingClientRect();
    const k = rs.width / e.ancho;
    const lo = Math.min(sel.a, sel.b), hi = Math.max(sel.a, sel.b);
    const X = (d) => e.x0 + (d - e.d0) * e.px;
    el.hidden = false;
    el.classList.toggle('punto', !!sel.punto);
    el.style.left = `${rs.left - rc.left + cont.scrollLeft + X(lo) * k}px`;
    el.style.width = `${Math.max(2, (X(hi + 1) - X(lo)) * k)}px`;
    el.style.top = `${rs.top - rc.top + cont.scrollTop + e.H * k}px`;
    el.style.height = `${(e.alto - e.H) * k}px`;
    texto($('.g-sel-t', el), sel.punto ? 'Marca el término' : periodo(sel.a, sel.b).texto);
  }
  function limpiarSel() {
    dib.sel = null;
    dib.pendiente = null;
    dib.arrastre = null;
    mostrarSel();
  }
  app.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !state.carta || !ev.target.closest || !ev.target.closest('#g-lienzo svg')) return;
    if (ev.target.closest('.g-barra')) return;   // la barra lleva a su fila
    const p = puntoLamina(ev);
    if (!p || p.d === null || !p.dentro) return;
    ev.preventDefault();
    cerrarFicha(false);
    dib.arrastre = { d: p.d, x: ev.clientX, y: ev.clientY, fila: p.fila, movio: false };
    try { $('#g-lienzo').setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
  });
  app.addEventListener('pointermove', (ev) => {
    const cont = $('#g-lienzo');
    if (!cont || !state.carta) return;
    const a = dib.arrastre;
    const p = puntoLamina(ev);
    if (!a) {
      // Cruz sobre el espacio de tiempo libre: ahí se puede dibujar
      const libre = p && p.d !== null && p.dentro && !(ev.target.closest && ev.target.closest('.g-barra'));
      cont.classList.toggle('g-dibujable', !!libre);
      if (libre && dib.pendiente !== null) { dib.sel = { a: dib.pendiente, b: p.d }; mostrarSel(); }
      return;
    }
    if (!p || p.d === null) return;
    if (Math.abs(ev.clientX - a.x) > 4) a.movio = true;
    if (a.movio) { dib.sel = { a: a.d, b: p.d }; mostrarSel(); }
  });
  app.addEventListener('pointerup', (ev) => {
    const a = dib.arrastre;
    if (!a) return;
    dib.arrastre = null;
    const p = puntoLamina(ev);
    const d = p && p.d !== null ? p.d : (dib.sel ? dib.sel.b : a.d);
    if (a.movio) { dib.sel = { a: a.d, b: d }; dib.pendiente = null; abrirFicha(ev, a.fila); return; }
    if (dib.pendiente === null) {
      // Primer punto: falta el término
      dib.pendiente = a.d;
      dib.fila = a.fila;
      dib.sel = null;
      mostrarSel();
      toast('Marca el término de la tarea · Esc cancela');
      return;
    }
    dib.sel = { a: dib.pendiente, b: a.d };
    dib.pendiente = null;
    abrirFicha(ev, dib.fila || a.fila);
  });

  /* La ventana flotante de la tarea nueva */
  const ficha = document.createElement('div');
  ficha.id = 'g-ficha';
  ficha.className = 'g-ficha';
  ficha.setAttribute('role', 'dialog');
  ficha.setAttribute('aria-label', 'Nueva tarea');
  ficha.hidden = true;
  ($('#root') || document.body).appendChild(ficha);   // dentro de .viz-root: sus colores, letra y modo oscuro
  function abrirFicha(ev, filaUid) {
    if (!dib.sel || !state.carta) return;
    const g = state.carta.gantt;
    const est = QG.estructura(g.tareas);
    const per = periodo(dib.sel.a, dib.sel.b);
    // Dónde va: por defecto, la tarea principal de la fila donde se empezó a dibujar
    const i = filaUid ? g.tareas.findIndex((t) => t.uid === filaUid) : -1;
    const sugerida = i < 0 ? '' : est[i].nivel === 2 ? g.tareas[est[i].padre].uid : est[i].hijos.length ? g.tareas[i].uid : '';
    const principales = g.tareas.map((t, k) => ({ t, e: est[k] })).filter((x) => x.e.nivel === 1 && !(x.t.hito && !x.e.hijos.length));
    ficha.innerHTML = `<form class="g-ficha-f" autocomplete="off">
      <div class="g-ficha-cab"><b>Nueva tarea</b><span class="g-ficha-per">${esc(per.texto)}</span>
        <button type="button" class="icon-btn" data-ficha="cerrar" aria-label="Cerrar">${ICON.x}</button></div>
      <label class="campo"><span class="lbl">Nombre</span><input class="input" name="nombre" required placeholder="Ej.: Montaje de plataformas"></label>
      <label class="campo"><span class="lbl">Va como</span><select class="input" name="dentro">
        <option value="">Tarea (al final de la carta)</option>
        ${principales.map((x) => `<option value="${esc(x.t.uid)}" ${x.t.uid === sugerida ? 'selected' : ''}>Subtarea de ${esc(x.e.num)} · ${esc(x.t.nombre || 'Sin nombre')}</option>`).join('')}
      </select></label>
      <div class="g-ficha-fila">
        <label class="campo"><span class="lbl">Responsable <span class="opc">(opcional)</span></span><input class="input" name="responsable"></label>
        <label class="campo"><span class="lbl">Predecesoras <span class="opc">(opcional)</span></span><input class="input" name="pred" placeholder="Ej.: 3, 1.2"></label>
      </div>
      <div class="g-ficha-acc"><button type="button" class="btn btn-sm" data-ficha="cerrar">Cancelar</button><button type="submit" class="btn btn-primario btn-sm">Agregar tarea</button></div>
    </form>`;
    ficha.hidden = false;
    tip.classList.remove('show');
    // Al lado de la franja (a la derecha o, si no cabe, a la izquierda), a la altura del mouse
    const w = ficha.offsetWidth, h = ficha.offsetHeight;
    const banda = $('#g-lienzo .g-sel');
    const rb = banda && !banda.hidden ? banda.getBoundingClientRect() : { left: ev.clientX, right: ev.clientX };
    let left = rb.right + 12;
    if (left + w > window.innerWidth - 8) left = rb.left - w - 12;
    if (left < 8) left = Math.max(8, Math.min(ev.clientX + 12, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(ev.clientY - 60, window.innerHeight - h - 8));
    ficha.style.left = `${left}px`;
    ficha.style.top = `${top}px`;
    $('input[name="nombre"]', ficha).focus();
  }
  function cerrarFicha(limpiar) {
    if (!ficha.hidden) { ficha.hidden = true; ficha.innerHTML = ''; }
    if (limpiar !== false) limpiarSel();
  }
  ficha.addEventListener('click', (ev) => { if (ev.target.closest('[data-ficha="cerrar"]')) cerrarFicha(); });
  ficha.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cerrarFicha(); } });
  ficha.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!dib.sel || !state.carta) { cerrarFicha(); return; }
    const f = ev.target;
    const nombre = f.nombre.value.trim();
    if (!nombre) { f.nombre.focus(); return; }
    const per = periodo(dib.sel.a, dib.sel.b);
    const ts = state.carta.gantt.tareas;
    antes();
    const t = nuevaTarea({ nombre, responsable: f.responsable.value.trim(), duracion: per.dias, noAntesDe: QG.aIso(per.ini), nivel: 1 });
    const dentro = f.dentro.value;
    const p = dentro ? ts.findIndex((x) => x.uid === dentro) : -1;
    if (p >= 0) {
      const est = QG.estructura(ts);
      t.nivel = 2;
      ts.splice(p + 1 + est[p].hijos.length, 0, t);
    } else ts.push(t);
    const txt = f.pred.value.trim();
    let errores = [];
    if (txt) {
      const r = QG.leerPredecesoras(txt, ts, t.uid);
      t.predecesoras = r.lista;
      errores = r.errores;
    }
    cerrarFicha();
    renderCarta();
    guardarPronto();
    flashRow(t.uid);
    const hecho = programa().tareas.find((x) => x.uid === t.uid);
    const num = hecho ? hecho.num : '';
    if (errores.length) toast(errores.join(' '), true);
    else if (hecho && hecho.dIni !== per.ini) toast(`Tarea ${num} agregada; sus predecesoras la corren a ${fechaG(hecho.dIni, dib.res && dib.res.abiertas)}.`);
    else toast(`Tarea ${num} agregada: ${per.texto}`);
  });
  document.addEventListener('mousedown', (ev) => {
    if (ficha.hidden || ficha.contains(ev.target) || (ev.target.closest && ev.target.closest('#g-lienzo'))) return;
    cerrarFicha();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && ficha.hidden && (dib.pendiente !== null || dib.sel)) limpiarSel();
  });
  const lienzoScroll = (ev) => { if (ev.target && ev.target.id === 'g-lienzo') mostrarSel(); };
  document.addEventListener('scroll', lienzoScroll, true);

  /* Une la fila de la tabla con su barra en la lámina: al pasar el mouse por una se marca la otra */
  let enfoque = null;
  function marcar(uid) {
    $$('.g-banda.on, .tbl-gantt tr.g-par', app).forEach((x) => x.classList.remove('on', 'g-par'));
    enfoque = uid || null;
    if (!enfoque) return;
    const b = $(`#g-lienzo .g-banda[data-uid="${enfoque}"]`);
    if (b) b.classList.add('on');
    const tr = $(`.tbl-gantt tr[data-row="${enfoque}"]`, app);
    if (tr) tr.classList.add('g-par');
  }
  document.addEventListener('mouseover', (e) => {
    if (!state.carta || !e.target.closest) return;
    const el = e.target.closest('#g-lienzo [data-uid], .tbl-gantt tr[data-row]');
    const uid = el ? (el.dataset.uid || el.dataset.row) : null;
    if (uid !== enfoque) marcar(uid);
  });
  let alRedimensionar = null;
  window.addEventListener('resize', () => {
    if (!state.carta) return;
    clearTimeout(alRedimensionar);
    alRedimensionar = setTimeout(pintarCalculo, 120);
  });

  // ---- Edición --------------------------------------------------------------------------------
  /* Un campo de la carta. Devuelve true si cambió algo (lo de antes ya quedó para Ctrl+Z). */
  function editar(el, e) {
    const c = state.carta;
    const g = c.gantt;
    const grupo = `${el.dataset.g || el.dataset.c}:${el.dataset.gt || ''}`;
    if (el.dataset.c === 'nombre') {
      if (c.nombre === el.value) return false;
      antes(grupo);
      c.nombre = el.value;
      return true;
    }
    const k = el.dataset.g, uid = el.dataset.gt;
    if (!uid) {
      if (k === 'noLaborables') {
        if (e.type !== 'change') return false;
        const fechas = [], malas = [];
        el.value.split(/[,;\s]+/).filter(Boolean).forEach((x) => { const f = QG.leerFecha(x); if (f) fechas.push(f); else malas.push(x); });
        const nuevas = [...new Set(fechas)].sort();
        if (malas.length) toast(`No se entiende ${malas.map((x) => `«${x}»`).join(', ')}: escribe las fechas como 18-09-2026.`, true);
        el.value = listaFechas(nuevas);
        if (JSON.stringify(nuevas) === JSON.stringify(g.noLaborables || [])) return false;
        antes();
        g.noLaborables = nuevas;
        return true;
      }
      if (k === 'fechas') {
        if (e.type !== 'change') return false;
        const modo = el.value === 'abiertas' ? 'abiertas' : '';
        if ((g.fechas || '') === modo) return false;
        antes();
        QG.cambiarFechas(g, modo, D.hoy());
        return 'render';
      }
      const v = k === 'calendario' ? (el.value === 'corridos' ? 'corridos' : 'habiles') : el.value || '';
      if (k === 'escala' && !['auto', 'dias', 'semanas', 'meses'].includes(v)) return false;
      if (!['inicio', 'calendario', 'escala'].includes(k) || g[k] === v) return false;
      antes(grupo);
      g[k] = v;
      return true;
    }
    const tarea = g.tareas.find((x) => x.uid === uid);
    if (!tarea) return false;
    if (k === 'predecesoras') {
      if (e.type !== 'change') return false;
      const r = QG.leerPredecesoras(el.value, g.tareas, uid);
      if (r.errores.length) toast(r.errores.join(' '), true);
      const previas = JSON.stringify(tarea.predecesoras || []);
      el.value = QG.textoPredecesoras(Object.assign({}, tarea, { predecesoras: r.lista }), numeros(g));
      if (previas === JSON.stringify(r.lista)) return false;
      antes();
      tarea.predecesoras = r.lista;
      return true;
    }
    if (k === 'duracion' || k === 'avance') {
      const x = parseFloat(el.value);
      const valido = k === 'duracion' ? x >= 1 : Number.isFinite(x);
      if (!valido) { if (e.type === 'change') el.value = tarea[k] || (k === 'duracion' ? 1 : 0); return false; }
      const v = k === 'duracion' ? Math.min(3650, Math.round(x)) : Math.max(0, Math.min(100, Math.round(x)));
      if (e.type === 'change' && String(v) !== el.value) el.value = v;
      if (tarea[k] === v) return false;
      antes(grupo);
      tarea[k] = v;
      return true;
    }
    if (k === 'noAntesDe' && QG.abiertas(g)) {
      if (e.type !== 'change') return false;
      const txt = el.value.trim();
      const v = txt ? QG.leerDiaAbierto(txt) : '';
      if (v === null) { toast(`«${txt}» no se entiende: escribe la semana o el día, por ejemplo S2, S3 mié o día 8.`, true); el.value = textoNad(tarea); return false; }
      el.value = v ? QG.fechaTexto(QG.aDia(v), true) : '';
      if ((tarea.noAntesDe || '') === v) return false;
      antes();
      tarea.noAntesDe = v;
      return true;
    }
    if (!['nombre', 'responsable', 'noAntesDe'].includes(k) || tarea[k] === el.value) return false;
    antes(grupo);
    tarea[k] = el.value;
    return true;
  }
  function onEdit(e) {
    const el = e.target;
    if (el.id === 'g-buscar') { state.q = el.value; el.classList.toggle('is-set', !!el.value); pintarFilas(); return; }
    if (!state.carta || !(el.dataset && (el.dataset.g || el.dataset.c))) return;
    if (el.type === 'radio' && e.type === 'input') return;   // los radios se procesan en 'change'
    if (e.type === 'change') state.hist.grupo = null;       // lo que se escriba después es otro paso de Deshacer
    const r = editar(el, e);
    if (!r) return;
    if (r === 'render') { renderCarta(); guardarPronto(); return; }
    pintarCalculo();
    pintarHist();
    guardarPronto();
  }
  app.addEventListener('input', onEdit);
  app.addEventListener('change', onEdit);

  /* Una tarea por partida que todavía no tiene la suya, una tras otra, con hito de inicio y de entrega */
  function desdePartidas() {
    const c = state.carta;
    const p = proyectoDe(c);
    if (!p) { toast('El proyecto no está en este navegador ni en la carpeta del equipo.', true); return; }
    const g = c.gantt;
    const con = new Set(g.tareas.map((t) => t.partida).filter(Boolean));
    const nuevas = D.partidasDe(p).filter((pt) => !con.has(pt.uid));
    if (!nuevas.length) { toast('Todas las partidas ya tienen su tarea.'); return; }
    antes();
    const ts = g.tareas;
    const esEntrega = (t) => t.hito && /entrega|t[ée]rmino|recepci/i.test(t.nombre || '');
    if (!ts.length) ts.push(nuevaTarea({ nombre: 'Inicio de obras', hito: true }));
    const iEntrega = ts.findIndex(esEntrega);
    const previas = iEntrega >= 0 ? ts.slice(0, iEntrega) : ts;
    let previa = [...previas].reverse().find((t) => !t.hito) || [...previas].reverse()[0] || null;
    const agregadas = nuevas.map((pt) => {
      const t = nuevaTarea({
        nombre: pt.descripcion || (pt.base ? 'Partida base' : pt.code), partida: pt.uid,
        duracion: QG.duracionSugerida(pt, p.manoObra),
        predecesoras: previa ? [{ uid: previa.uid, tipo: 'FC', desfase: 0 }] : []
      });
      previa = t;
      return t;
    });
    if (iEntrega >= 0) {
      ts.splice(iEntrega, 0, ...agregadas);
      ts[iEntrega + agregadas.length].predecesoras = [{ uid: previa.uid, tipo: 'FC', desfase: 0 }];
    } else {
      ts.push(...agregadas, nuevaTarea({ nombre: 'Entrega y recepción', hito: true, predecesoras: [{ uid: previa.uid, tipo: 'FC', desfase: 0 }] }));
    }
    renderCarta();
    guardarPronto();
    toast(`${plural(agregadas.length, 'tarea')} desde las partidas, una tras otra, con la duración que sugiere su mano de obra. Ajusta lo que haga falta.`);
  }
  /* Una tarea nueva. nivel 2 = subtarea. padreUid: la tarea principal donde va (al final de sus subtareas);
     sin él, va al final de la carta (una subtarea, dentro de la última tarea principal). Va después de la
     anterior de su mismo nivel; la primera subtarea parte con su tarea principal. */
  function agregarTarea(hito, nivel, padreUid) {
    const ts = state.carta.gantt.tareas;
    const est = QG.estructura(ts);
    const u = ts.length - 1;
    let pos = ts.length, previa = null, nv = nivel === 2 && ts.length ? 2 : 1;
    if (padreUid) {
      const p = ts.findIndex((x) => x.uid === padreUid);
      if (p < 0 || est[p].nivel !== 1) return;
      const hs = est[p].hijos;
      pos = p + 1 + hs.length;
      previa = hs.length ? ts[hs[hs.length - 1]] : null;
      nv = 2;
    } else if (nv === 2) {
      const cab = est[u].nivel === 2 ? est[u].padre : u;
      if (ts[cab].hito && !est[cab].hijos.length) { toast('La última tarea es un hito: para agregar una subtarea a otra tarea, usa su menú ⋯ → Agregar subtarea.', true); return; }
      previa = est[u].nivel === 2 ? ts[u] : null;
    } else if (ts.length) {
      previa = est[u].nivel === 2 ? ts[est[u].padre] : ts[u];
    }
    antes();
    const t = nuevaTarea({ hito: !!hito, nivel: nv, predecesoras: previa ? [{ uid: previa.uid, tipo: 'FC', desfase: 0 }] : [] });
    ts.splice(pos, 0, t);
    renderCarta();
    const n = $(`[data-g="nombre"][data-gt="${t.uid}"]`);
    if (n) n.focus();
    flashRow(t.uid);
    guardarPronto();
  }
  /* El bloque de una fila: una tarea principal con sus subtareas, o la fila sola. [desde, hasta) */
  function bloque(ts, i) {
    const est = QG.estructura(ts);
    return est[i].nivel === 2 ? [i, i + 1] : [i, i + 1 + est[i].hijos.length];
  }
  /* Adónde va una fila con Subir (-1) o Bajar (+1): una subtarea, entre las de su tarea principal; una
     tarea, con sus subtareas, antes o después de la tarea vecina (con las suyas). Índice destino o -1. */
  function destino(ts, i, dir) {
    const est = QG.estructura(ts);
    if (!est[i]) return -1;
    if (est[i].nivel === 2) {
      const j = i + dir;
      return est[j] && est[j].nivel === 2 && est[j].padre === est[i].padre ? j : -1;
    }
    if (dir < 0) return i === 0 ? -1 : est[i - 1].nivel === 2 ? est[i - 1].padre : i - 1;
    const fin = i + 1 + est[i].hijos.length;
    return fin < ts.length ? fin : -1;
  }
  /* Qué cambio de nivel admite la fila: 'sub' (pasar a subtarea), 'principal' (volver a tarea) o '' */
  function nivelPosible(ts, i) {
    const est = QG.estructura(ts);
    if (!est[i]) return '';
    if (est[i].nivel === 2) return 'principal';
    return i > 0 && !est[i].hijos.length ? 'sub' : '';
  }
  /* Una subtarea no depende de su tarea principal ni al revés: ya va dentro de ella */
  function limpiarParentesco(ts) {
    const est = QG.estructura(ts);
    ts.forEach((x, i) => {
      const e = est[i];
      const rel = new Set(e.hijos.map((h) => ts[h].uid).concat(e.padre >= 0 ? [ts[e.padre].uid] : []));
      if (rel.size) x.predecesoras = (x.predecesoras || []).filter((d) => !rel.has(d.uid));
    });
    if (ts[0]) ts[0].nivel = 1;
  }
  function accionTarea(act, uid, foco) {
    const g = state.carta.gantt;
    const ts = g.tareas;
    const i = ts.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    const t = ts[i];
    const est = QG.estructura(ts);
    const num = est[i].num;
    let nuevoFoco = null;
    let aviso = '';
    if (act === 'mover-arriba' || act === 'mover-abajo') {
      const dir = act === 'mover-arriba' ? -1 : 1;
      const j = destino(ts, i, dir);
      if (j < 0) return;
      antes();
      if (est[i].nivel === 2) ts.splice(j, 0, ts.splice(i, 1)[0]);
      else if (dir < 0) { const [a, b] = bloque(ts, i); ts.splice(j, 0, ...ts.splice(a, b - a)); }
      else { const [a, b] = bloque(ts, j); ts.splice(i, 0, ...ts.splice(a, b - a)); }
    } else if (act === 'duplicar') {
      antes();
      const [a, b] = bloque(ts, i);
      const mapa = new Map();
      const copias = ts.slice(a, b).map((x) => { const c = JSON.parse(JSON.stringify(x)); const nu = D.uid(); mapa.set(x.uid, nu); return Object.assign(c, { uid: nu, partida: '' }); });
      copias[0].nombre = `${t.nombre || 'Tarea'} (copia)`;
      copias.forEach((c) => { c.predecesoras = (c.predecesoras || []).map((d) => (mapa.has(d.uid) ? Object.assign({}, d, { uid: mapa.get(d.uid) }) : d)); });
      ts.splice(b, 0, ...copias.map((c) => nuevaTarea(c)));
      nuevoFoco = copias[0].uid;
    } else if (act === 'tipo') {
      if (est[i].hijos.length) return;
      antes();
      t.hito = !t.hito;
      if (!t.hito && !(t.duracion >= 1)) t.duracion = 1;
    } else if (act === 'a-subtarea' || act === 'a-principal') {
      const puede = nivelPosible(ts, i);
      if ((act === 'a-subtarea') !== (puede === 'sub') || !puede) {
        if (act === 'a-subtarea') toast(i === 0 ? 'La primera tarea no puede ser subtarea: no hay una tarea arriba.' : `La ${num} ya tiene subtareas: hay solo dos niveles.`, true);
        return;
      }
      antes();
      const quedan = act === 'a-principal' ? est[est[i].padre].hijos.filter((h) => h > i).length : 0;
      t.nivel = act === 'a-subtarea' ? 2 : 1;
      limpiarParentesco(ts);
      if (quedan) aviso = `Las ${quedan === 1 ? 'subtarea que venía' : `${quedan} subtareas que venían`} después ${quedan === 1 ? 'queda' : 'quedan'} dentro de ella.`;
    } else if (act === 'subtarea') {
      agregarTarea(false, 2, uid);
      return;
    } else {
      antes();
      const [a, b] = bloque(ts, i);
      const fuera = new Set(ts.slice(a, b).map((x) => x.uid));
      ts.splice(a, b - a);
      ts.forEach((x) => { x.predecesoras = (x.predecesoras || []).filter((d) => !fuera.has(d.uid)); });
      if (ts[0]) ts[0].nivel = 1;
      toast(b - a > 1 ? `Tarea ${num} y sus ${b - a - 1} subtareas eliminadas · Ctrl+Z las recupera` : `Tarea ${num} eliminada · Ctrl+Z la recupera`);
    }
    renderCarta();
    const f = $(`[data-g="${foco || 'nombre'}"][data-gt="${nuevoFoco || (foco ? uid : '')}"]`);
    if (f) f.focus();
    if (act !== 'quitar') flashRow(nuevoFoco || t.uid);
    if (aviso) toast(aviso);
    guardarPronto();
  }
  async function vincular() {
    const c = state.carta;
    const v = await elegirProyecto(c.proyecto ? 'Cambiar el proyecto de la carta' : 'Elegir el proyecto de la carta', c.proyecto && c.proyecto.uid);
    if (!v) return;
    if (v === 'suelta') {
      if (!c.proyecto) return;
      antes();
      if (!c.nombre) c.nombre = c.proyecto.titulo || c.proyecto.codigo || '';
      c.proyecto = null;
    } else {
      const p = D.proyecto(v.slice(2));
      if (!p || (c.proyecto && c.proyecto.uid === p.uid)) return;
      const otra = D.deProyecto(p.uid);
      if (otra && otra.uid !== c.uid) { toast('Ese proyecto ya tiene su propia Carta Gantt.', true); return; }
      antes();
      c.proyecto = D.fotoProyecto(p);
    }
    renderCarta();
    guardarPronto();
    toast(c.proyecto ? `Carta vinculada a ${identProyecto(c.proyecto)}.` : 'La carta quedó suelta, sin proyecto.');
  }

  // ---- PDF y Excel ----------------------------------------------------------------------------
  const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  function nombreArchivo(c) {
    const pr = datosProyecto(c);
    return pr ? `Carta Gantt ${pr.codigo || 'SIN-CODIGO'}_v${pr.version || 1}_${slug(c.nombre || pr.titulo)}` : `Carta Gantt ${slug(titulo(c)) || 'sin_nombre'}`;
  }
  function descargar(blob, nombre) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /* El logo oficial en JPEG con fondo blanco (el PDF lo incrusta tal cual) */
  function logoJpeg() {
    const L = window.QLogo;
    if (!L || !L.png) return Promise.resolve(null);
    return new Promise((listo) => {
      const img = new Image();
      img.onload = () => {
        try {
          const f = Math.min(1, 480 / img.naturalWidth);
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.naturalWidth * f); cv.height = Math.round(img.naturalHeight * f);
          const x = cv.getContext('2d');
          x.fillStyle = '#ffffff'; x.fillRect(0, 0, cv.width, cv.height);
          x.drawImage(img, 0, 0, cv.width, cv.height);
          const bin = atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]);
          const u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          listo({ jpeg: u, px: cv.width, py: cv.height });
        } catch (e) { listo(null); }
      };
      img.onerror = () => listo(null);
      img.src = 'data:image/png;base64,' + L.png;
    });
  }
  async function pdf() {
    const c = state.carta;
    const res = programa();
    if (!res.tareas.length) { toast('Agrega al menos una tarea antes de descargar el PDF.', true); return; }
    const pr = datosProyecto(c) || {};
    const papel = { gantt: c.gantt, codigo: pr.codigo || '', version: pr.version || 1, titulo: c.nombre || pr.titulo || titulo(c), cliente: pr.cliente || '', responsable: pr.responsable || '' };
    const bytes = QG.pdf(papel, res, await logoJpeg(), new Date());
    descargar(new Blob([bytes], { type: 'application/pdf' }), nombreArchivo(c) + '.pdf');
    toast('Carta Gantt descargada en PDF');
  }
  async function excel() {
    const c = state.carta;
    if (!c.gantt.tareas.length) { toast('Agrega al menos una tarea antes de descargar el Excel.', true); return; }
    toast('Generando Excel…');
    const pr = datosProyecto(c);
    const ident = pr ? `${identProyecto(pr)} · ${c.nombre || pr.titulo || 'Sin título'}` : titulo(c);
    try {
      const buf = await window.QGanttExcel.libro(c, {
        titulo: ident, ident, pie: pr ? identProyecto(pr) : titulo(c), hoy: D.hoy(),
        codigos: new Map(Array.from(codigosDe(c).values()).map((pt) => [pt.uid, pt.code]))
      });
      descargar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombreArchivo(c) + '.xlsx');
      toast('Carta Gantt descargada en Excel');
    } catch (e) { toast(e.message || String(e), true); }
  }

  // ---- Clics y teclas -------------------------------------------------------------------------
  function menuCarta(btn) {
    const c = D.get(btn.dataset.uid);
    if (!c) return;
    openPop(btn, [
      { icon: ICON.open, title: 'Abrir', run: () => { location.hash = `#/c/${c.uid}`; } },
      { icon: ICON.copy, title: 'Duplicar', desc: 'Una copia suelta, para otra versión u otro proyecto', run: () => {
        const n = D.guardar(D.duplicar(c, { proyecto: null, nombre: `${titulo(c)} (copia)` }));
        toast('Carta duplicada: elige su proyecto en «Carta y calendario».');
        abiertos.add('g-cfg');
        location.hash = `#/c/${n.uid}`;
      } },
      { sep: true },
      { icon: ICON.trash, title: 'Eliminar', desc: 'Queda en «Eliminadas»: se puede restaurar', danger: true, run: async () => {
        const v = await ask({ title: 'Eliminar la Carta Gantt', body: `<p>«${esc(titulo(c))}» pasa a <b>Eliminadas</b>, abajo en la lista: se puede restaurar.</p>`, buttons: [{ label: 'Cancelar', value: '' }, { label: 'Eliminar', value: 'si', danger: true }] });
        if (v !== 'si') return;
        D.eliminar(c.uid);
        renderLista();
        toast('Carta eliminada');
      } }
    ]);
  }
  function menuTarea(btn) {
    const g = state.carta.gantt;
    const uid = btn.dataset.uid;
    const i = g.tareas.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    const t = g.tareas[i];
    const est = QG.estructura(g.tareas);
    const e = est[i];
    const grupo = e.hijos.length > 0;
    const nv = nivelPosible(g.tareas, i);
    const arriba = i > 0 ? est[i - 1].nivel === 2 ? est[est[i - 1].padre].num : est[i - 1].num : '';
    openPop(btn, [
      { icon: ICON.up, title: 'Subir', desc: grupo ? 'Con sus subtareas' : '', disabled: destino(g.tareas, i, -1) < 0, run: () => accionTarea('mover-arriba', uid) },
      { icon: ICON.down, title: 'Bajar', desc: grupo ? 'Con sus subtareas' : '', disabled: destino(g.tareas, i, 1) < 0, run: () => accionTarea('mover-abajo', uid) },
      { sep: true },
      e.nivel === 1 ? { icon: ICON.plus, title: 'Agregar subtarea', desc: `La ${e.num}.${e.hijos.length + 1}, dentro de esta tarea`, run: () => accionTarea('subtarea', uid) } : null,
      nv === 'sub' ? { icon: ICON.sangria, title: 'Pasar a subtarea', desc: `Queda dentro de la ${arriba} · Alt+Shift+→`, run: () => accionTarea('a-subtarea', uid) } : null,
      nv === 'principal' ? { icon: ICON.desangria, title: 'Pasar a tarea principal', desc: 'Sale de su tarea principal · Alt+Shift+←', run: () => accionTarea('a-principal', uid) } : null,
      { sep: true },
      { icon: ICON.copy, title: 'Duplicar', desc: grupo ? 'Copia justo debajo, con sus subtareas' : 'Copia justo debajo, con las mismas predecesoras', run: () => accionTarea('duplicar', uid) },
      grupo ? null : { icon: ICON.gantt, title: t.hito ? 'Convertir en tarea' : 'Convertir en hito', desc: t.hito ? 'Con duración de 1 día' : 'Un momento clave, sin duración (inicio, entrega…)', run: () => accionTarea('tipo', uid) },
      { sep: true },
      { icon: ICON.trash, title: 'Eliminar', desc: grupo ? `Con sus ${e.hijos.length} subtareas. Las que dependen de ellas pierden esa predecesora` : 'Las que dependen de ella pierden esa predecesora', danger: true, run: () => accionTarea('quitar', uid) }
    ].filter(Boolean));
  }
  async function act(a, d) {
    switch (a) {
      case 'tema': cambiarTema(); break;
      case 'nueva': await nuevaCarta(); break;
      case 'restaurar': D.restaurar(d.uid); renderLista(); toast('Carta restaurada'); break;
      case 'carpeta':
        try { await D.activar(); toast('Carpeta del equipo conectada'); } catch (e) { if (e && e.name !== 'AbortError') toast(e.message || String(e), true); }
        if (state.carta) pintarCarpeta(); else renderLista();
        break;
      case 'vincular': await vincular(); break;
      case 'deshacer': volver('undo', 'redo'); break;
      case 'rehacer': volver('redo', 'undo'); break;
      case 'g-partidas': desdePartidas(); break;
      case 'g-tarea': agregarTarea(false); break;
      case 'g-hito': agregarTarea(true); break;
      case 'g-subtarea': agregarTarea(false, 2); break;
      case 'g-pdf': await pdf(); break;
      case 'g-excel': await excel(); break;
      case 'g-borrar': {
        const v = await ask({ title: 'Borrar todas las tareas', body: '<p>Se borran todas las tareas e hitos de esta carta. El calendario se queda.</p><p>Ctrl+Z lo deshace.</p>', buttons: [{ label: 'Cancelar', value: '' }, { label: 'Borrar', value: 'si', danger: true }] });
        if (v !== 'si') break;
        antes();
        state.carta.gantt.tareas = [];
        renderCarta();
        guardarPronto();
        break;
      }
      default: break;
    }
  }
  document.addEventListener('click', (e) => {
    const mb = e.target.closest('[data-menu]');
    if (mb) { if (P && P.anchor === mb) closePop(); else if (mb.dataset.menu === 'carta') menuCarta(mb); else menuTarea(mb); return; }
    // Subir y Bajar a la vista en la fila (pedido de LC, 2026-11-27), además del menú ⋯
    const mv = e.target.closest('[data-mover]');
    if (mv) { if (!mv.disabled) accionTarea(mv.dataset.mover === 'arriba' ? 'mover-arriba' : 'mover-abajo', mv.dataset.uid); return; }
    const gb = e.target.closest('#g-lienzo [data-uid]');
    // En el espacio de tiempo, la franja de la fila no lleva a la fila: ahí se dibuja una tarea nueva
    if (gb && gb.classList.contains('g-banda')) { const pl = puntoLamina(e); if (pl && pl.d !== null) return; }
    if (gb) { flashRow(gb.dataset.uid); const n = $(`[data-g="nombre"][data-gt="${gb.dataset.uid}"]`); if (n) n.focus({ preventScroll: true }); return; }
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled && !b.closest('#pop')) { act(b.dataset.act, b.dataset); return; }
    const tr = e.target.closest('tr[data-abrir]');
    if (tr && !e.target.closest('button, a, input')) location.hash = `#/c/${tr.dataset.abrir}`;
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && state.carta && !$('#modal').open && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
      const rehacer = e.key === 'y' || e.key === 'Y' || e.shiftKey;
      e.preventDefault();
      if (document.activeElement && document.activeElement.blur && app.contains(document.activeElement)) {
        // Lo escrito en el campo cuenta antes de deshacer
        const a = document.activeElement;
        if (a.dataset && (a.dataset.g || a.dataset.c)) a.dispatchEvent(new Event('change', { bubbles: true }));
      }
      volver(rehacer ? 'redo' : 'undo', rehacer ? 'undo' : 'redo');
      return;
    }
    if (e.key === 'Enter' && el.matches && el.matches('tr[data-abrir]')) { location.hash = `#/c/${el.dataset.abrir}`; return; }
    if (e.key === 'Enter' && el.dataset && el.dataset.g === 'nombre' && el.dataset.gt) {
      e.preventDefault();
      el.dispatchEvent(new Event('change', { bubbles: true }));
      const sig = el.closest('tr').nextElementSibling;
      const n = sig && $('[data-g="nombre"]', sig);
      if (n) { n.focus(); n.select(); } else agregarTarea(false, el.closest('tr').classList.contains('g-sub') ? 2 : 1);
    }
    // Alt+Shift+→ pasa la tarea a subtarea de la de arriba; Alt+Shift+← la devuelve (como en MS Project)
    if (e.altKey && e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && state.carta && el.dataset && el.dataset.gt) {
      e.preventDefault();
      el.dispatchEvent(new Event('change', { bubbles: true }));
      accionTarea(e.key === 'ArrowRight' ? 'a-subtarea' : 'a-principal', el.dataset.gt, el.dataset.g);
    }
  });

  // ---- Tema -----------------------------------------------------------------------------------
  const themeBtn = $('#themeToggle');
  function oscuro() {
    const t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' || (t !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function pintarTema() {
    const t = oscuro() ? 'Modo claro' : 'Modo oscuro';
    themeBtn.innerHTML = `${oscuro() ? ICON.sol : ICON.luna}<span class="hb-t">${t}</span>`;
    themeBtn.setAttribute('aria-label', t);
  }
  function cambiarTema() {
    const t = oscuro() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('quempin_gantt_theme', t); } catch (e) { /* sin almacenamiento */ }
    pintarTema();
    if (state.carta) pintarCalculo();
  }
  // El portal cambia el tema desde afuera: la lámina se vuelve a pintar con sus colores
  new MutationObserver(() => { pintarTema(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---- Cambios que llegan de la carpeta o de otra pestaña ---------------------------------------
  D.on((ev) => {
    if (ev.type === 'sync') { pintarCarpeta(); return; }
    if (ev.type === 'local' && ev.traspaso) {
      toast(`${plural(ev.ids.length, 'Carta Gantt traspasada', 'Cartas Gantt traspasadas')} desde el Formulador.`, false, 5000);
      if (!state.carta) renderLista();
      else if (!state.guardada && state.carta.proyecto && D.deProyecto(state.carta.proyecto.uid)) route();
      return;
    }
    if (ev.type !== 'remote') return;
    if (ev.conflictos) toast(`Una carta cambió aquí y en otro equipo a la vez: quedó la del equipo y la de aquí como copia.`, true, 8000);
    if (!state.carta) { renderLista(); return; }
    const c = state.guardada ? D.get(state.carta.uid) : null;
    const escribiendo = document.activeElement && app.contains(document.activeElement) && document.activeElement.matches('input');
    if (c && c !== state.carta && !saveTimer && !escribiendo && c.modificado !== state.carta.modificado) {
      state.carta = c;
      renderCarta();
      if (c.modificadoPor) toast(`Llegó un cambio de ${c.modificadoPor}.`);
    } else if (!state.guardada && state.carta.proyecto && D.deProyecto(state.carta.proyecto.uid)) route();
  });

  // ---- Arranque -------------------------------------------------------------------------------
  if (EN_PORTAL) document.documentElement.classList.add('en-marco');
  pintarTema();
  window.addEventListener('hashchange', route);
  D.iniciar();
  route();
})();
