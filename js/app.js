/*
 * app.js — Interfaz de la herramienta de formulación de proyectos QUEMPIN.
 * Vistas: listado de proyectos (#/), editor de proyecto (#/p/<id>/<pestaña>) y guía de KPIs (#/guia).
 * El editor se recorre en 5 pasos: datos, partidas, costos, utilidad y precio, y evaluación.
 * La utilidad de cada partida se ingresa en el paso «Utilidad y precio», junto al margen
 * que cambia, para ver el efecto al instante.
 */
(function () {
  'use strict';

  const { computeProject, num, partidasDe, MONEDAS, monedaDe, redondear } = window.QCalc;
  const S = window.QStore;
  const X = window.QExcel;
  const KP = window.QKPIs;
  const QU = () => window.QUsuario;
  /* Las iniciales de quien trabaja (js/usuario.js, las mismas del Portal QUEMPIN), o '' */
  const yo = () => (QU() ? QU().actual() : '');
  const app = document.getElementById('app');
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  // ---------------------------------------------------------------------------
  //  Formato
  // ---------------------------------------------------------------------------
  const fCLP = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const fNum = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
  const ok = (v) => v !== null && v !== undefined && Number.isFinite(v);
  const fMon = {};
  /* Monto en la moneda indicada o, si no se indica, en la del proyecto abierto (en el listado,
     sin proyecto abierto, en pesos). Pesos chilenos con el formato de siempre: $1.234.567 */
  const dinero = (v, moneda) => {
    if (!ok(v)) return '—';
    const m = MONEDAS[moneda] ? moneda : monedaDe(state.project);
    if (m === 'CLP') return fCLP.format(Math.round(v));
    const d = MONEDAS[m].decimales;
    const f = fMon[m] || (fMon[m] = new Intl.NumberFormat('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d }));
    const x = redondear(v, m);
    return `${x < 0 ? '-' : ''}${MONEDAS[m].simbolo} ${f.format(Math.abs(x))}`;
  };
  /* Símbolo de la moneda del proyecto abierto, para los campos de monto ($, S/, US$, €) */
  const simbolo = () => MONEDAS[monedaDe(state.project)].simbolo;
  /* Suma de montos de varios proyectos, separada por moneda: «$12.000.000 + US$ 3.500,00».
     enLineas: para una tarjeta, cada moneda en su línea (HTML) */
  const sumaPorMoneda = (ps, valor, enLineas) => {
    const t = {};
    ps.forEach((p) => { const m = monedaDe(p); t[m] = (t[m] || 0) + valor(p); });
    const ms = Object.keys(MONEDAS).filter((m) => m in t);
    if (!ms.length) return dinero(0, 'CLP');
    const xs = ms.map((m) => dinero(t[m], m));
    return enLineas && xs.length > 1 ? xs.map((x) => `<span class="kpi-linea">${x}</span>`).join('') : xs.join(' + ');
  };
  const pct = (v) => (ok(v) ? (v * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %' : '—');
  const nf = (v) => (ok(v) ? fNum.format(v) : '—');
  const fmt = (v, f) => (f === 'clp' ? dinero(v) : f === 'pct' ? pct(v) : nf(v));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
  const fechaCorta = (iso) => {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso)); // fecha sin hora: evitar desfase de zona horaria
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    const d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleDateString('es-CL');
  };
  /* Mes en que el proyecto se ingresó al Formulador («2026-06»), en hora local. Sale de
     p.creado (una importación lo conserva; una copia o versión nueva lo renueva). */
  const mesIngreso = (p) => {
    const d = new Date(p.creado || '');
    if (!isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const m = /^(\d{4})-(\d{2})/.exec(String(p.fecha || ''));
    return m ? `${m[1]}-${m[2]}` : '';
  };
  /* El año del proyecto para el selector del Portal (js/filtro-anio.js): el de su N° si lo lleva (27001 → 2027) o el del
     mes en que se ingresó. Fuera del Portal no se filtra nada. */
  const QAn = window.QuempinAnio;
  const anioDe = (p) => QAn.deN(window.QHerramientas && window.QHerramientas.reqDe(p)) || QAn.deFecha(mesIngreso(p));
  const delAnio = () => QAn.filtrar(S.all(), anioDe).dentro;
  /* «2026-06» → «Junio 2026» */
  const nombreMes = (ym) => {
    const [a, m] = ym.split('-').map(Number);
    const s = new Date(a, m - 1, 1).toLocaleDateString('es-CL', { month: 'long' });
    return `${s.charAt(0).toUpperCase()}${s.slice(1)} ${a}`;
  };

  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
    upload: svg('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'),
    download: svg('<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
    down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>'),
    print: svg('<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/>'),
    more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
    chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    caret: '<svg class="caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    chevR: svg('<path d="M9 6l6 6-6 6"/>'),
    chevD: svg('<path d="M6 9l6 6 6-6"/>'),
    sheet: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>'),
    file: svg('<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
    archive: svg('<path d="M3 7h18v4H3zM5 11v9h14v-9M10 15h4"/>'),
    layers: svg('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>'),
    version: svg('<path d="M8 4h11a1 1 0 0 1 1 1v11"/><rect x="4" y="8" width="12" height="12" rx="1"/><path d="M10 11v6M7 14h6"/>'),
    open: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
    enlace: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    sparkle: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>'),
    target: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    luna: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
    sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.5M12 17h.01"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    folder: svg('<path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    login: svg('<path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M9 16l4-4-4-4M13 12H3"/>'),
    logout: svg('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10"/>'),
    restore: svg('<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>'),
    deshacer: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    rehacer: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    enviar: svg('<path d="M21 3L3 10.5l7 3 3 7.5z"/><path d="M21 3L10 13.5"/>'),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    monitor: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>')
  };

  // ---------------------------------------------------------------------------
  //  Estado de la interfaz
  // ---------------------------------------------------------------------------
  const state = {
    project: null,
    result: null,
    lineIdx: new Map(),
    partIdx: new Map(),
    tab: 'ficha',
    filtro: { materiales: '', equipos: '', manoObra: '', otros: '' },
    buscar: { materiales: '', equipos: '', manoObra: '', otros: '' }, // texto del buscador de cada tabla de costos
    orden: { materiales: '', equipos: '', manoObra: '', otros: '' }, // '' como se ingresaron · mayor · menor · az
    // Filas marcadas en cada tabla de costos, para eliminar varias de una vez (2026-11-12)
    sel: { materiales: new Set(), equipos: new Set(), manoObra: new Set(), otros: new Set() },
    selAncla: null, // última casilla marcada: con Mayús se marca el tramo hasta ahí
    apuOpen: new Set(),
    kpiOpen: new Set(),
    abiertos: new Set(), // secciones desplegables abiertas (parámetros de la ficha, ayudas)
    costoTab: 'materiales', // último tipo de costo visitado: el paso 3 vuelve ahí
    imprimir: false, // true mientras se imprime: utilidad y evaluación en una sola página
    /* Utilidad que había antes de "Aplicar" / "Llevar al margen objetivo", para "Deshacer":
       { puid, antes: Map(uid de partida → { utilidadTipo, utilidadValor }), accion } */
    utilUndo: null,
    // resp: '' (todos), '@yo' (Mis proyectos: el responsable es el usuario; se recuerda en este
    // navegador), '@sin' (sin responsable) o unas iniciales
    list: { q: '', estado: '', resp: misProyectosGuardado() ? '@yo' : '', mes: '', tipo: '', sort: { k: 'mod', dir: -1 } },
    conflicto: false,
    buscando: null // uid del proyecto que un enlace pidió y todavía no llega de la carpeta compartida
  };
  /* Pendientes del equipo (ver pintarPendientes): lo último leído de la Planilla y del buzón.
     porNumero: filas de la Planilla por N° (los avisos «Cierra en N días» de la lista y del editor).
     abierta: la sección desplegada. Parte plegada (ocupaba mucho, pedido del 2026-10-15) y este
     navegador recuerda cómo la dejó la persona. */
  const CLAVE_PEND_ABIERTA = 'quempin_fp_pendientes_abierta';
  const pend = { html: '', t: 0, enCurso: null, crudo: null, datos: null, porNumero: null, firma: '', abiertos: new Set(),
    abierta: (() => { try { return localStorage.getItem(CLAVE_PEND_ABIERTA) === '1'; } catch (e) { return false; } })() };

  const DETALLE = {
    materiales: { titulo: 'Materiales', singular: 'material', total: 'mat', factory: S.newMaterial, cat: 'cat-mat' },
    equipos: { titulo: 'Equipos', singular: 'equipo', total: 'eq', factory: S.newEquipo, cat: 'cat-eq' },
    manoObra: { titulo: 'Mano de obra', singular: 'tarea', total: 'mo', factory: S.newManoObra, cat: 'cat-mo' },
    otros: { titulo: 'Otros', singular: 'costo', total: 'otros', factory: S.newOtro, cat: 'cat-otros' }
  };
  /* Vistas del editor. Se agrupan en 5 pasos numerados (PASOS): los cuatro tipos de
     costo son subpestañas del paso 3. Los id se mantienen para no romper enlaces guardados. */
  const TABS = [
    { id: 'ficha', label: 'Datos del proyecto', paso: 1 },
    { id: 'partidas', label: 'Partidas', list: 'partidas', paso: 2 },
    { id: 'materiales', label: 'Materiales', list: 'materiales', paso: 3 },
    { id: 'equipos', label: 'Equipos', list: 'equipos', paso: 3 },
    { id: 'manoObra', label: 'Mano de obra', list: 'manoObra', paso: 3 },
    { id: 'otros', label: 'Otros', list: 'otros', paso: 3 },
    { id: 'resumen', label: 'Utilidad y precio', paso: 4 },
    { id: 'evaluacion', label: 'Evaluación', paso: 5 },
    // Después de formular: la cotización, la oferta y la ejecución (2026-10-06)
    { id: 'seguimiento', label: 'Seguimiento', paso: 6 }
  ];
  const COSTOS = ['materiales', 'equipos', 'manoObra', 'otros'];
  const PASOS = [
    { n: 1, label: 'Datos', tabs: ['ficha'] },
    { n: 2, label: 'Partidas', tabs: ['partidas'] },
    { n: 3, label: 'Costos', tabs: COSTOS },
    { n: 4, label: 'Utilidad y precio', tabs: ['resumen'] },
    { n: 5, label: 'Evaluación', tabs: ['evaluacion'] }
  ];
  const tabInfo = (id) => TABS.find((t) => t.id === id) || TABS[0];
  /* Orden de recorrido con «Siguiente»: pasa por cada tipo de costo */
  const ORDEN = TABS.map((t) => t.id);

  /* Qué es cada vista, en una frase, y cómo se usa (ayuda desplegable) */
  const PROPOSITO = {
    ficha: 'Identifica el proyecto y su categoría. Los parámetros de cálculo ya vienen con los valores habituales.',
    partidas: 'Divide el trabajo en partidas, por ejemplo «3 medidores de 2"».',
    materiales: 'Insumos de cada partida, por una unidad de la partida: la herramienta multiplica por su cantidad.',
    equipos: 'Equipos que se compran o arriendan, por una unidad de la partida.',
    manoObra: 'Personas y días por nivel para ejecutar una unidad de la partida.',
    otros: 'Traslados, viáticos y otros gastos por unidad de partida.',
    resumen: 'Define la utilidad de cada partida y copia los valores para la cotización.',
    evaluacion: '¿Conviene enviar la oferta? Rentabilidad, riesgo y presupuesto del mandante.',
    seguimiento: 'Lo que pasa después de formular: la cotización, el envío al cliente, la adjudicación y la ejecución. Cada etapa dice en qué herramienta se hace, en qué va y qué sigue.'
  };

  /* Categorías de costo en los gráficos: colores oficiales y, cuando se acaban,
     texturas con esos mismos colores (ver css/styles.css). Orden y color fijos. */
  const CATS = [
    { k: 'mat', n: 'Materiales', cls: 'cat-mat' },
    { k: 'eq', n: 'Equipos', cls: 'cat-eq' },
    { k: 'mo', n: 'Mano de obra', cls: 'cat-mo' },
    { k: 'otros', n: 'Otros', cls: 'cat-otros' },
    { k: 'gg', n: 'Gastos generales + imprevistos', cls: 'cat-gg' },
    { k: 'util', n: 'Utilidad', cls: 'cat-util' }
  ];

  const ESTADO_INFO = {
    'Borrador': { cls: 'eb-borrador', desc: 'En formulación' },
    'En revisión': { cls: 'eb-revision', desc: 'Lista para revisión interna' },
    'Enviada': { cls: 'eb-enviada', desc: 'Oferta enviada al cliente' },
    'Adjudicada': { cls: 'eb-adjudicada', desc: 'El cliente aceptó la oferta' },
    'Cerrada': { cls: 'eb-cerrada', desc: 'Proyecto terminado: ya no está en ejecución' },
    'Perdida': { cls: 'eb-perdida', desc: 'Se adjudicó a otro oferente' },
    'Descartada': { cls: 'eb-descartada', desc: 'No se presentó la oferta' }
  };
  const EN_CURSO = ['Borrador', 'En revisión', 'Enviada'];
  const EN_FORMULACION = ['Borrador', 'En revisión'];   // los demás estados ya salieron de la formulación
  const GANADAS = ['Adjudicada', 'Cerrada'];   // Cerrada (2026-10-26): adjudicada y con la ejecución terminada

  const UNIDAD_NOMBRE = { 'Un.': 'Unidad', kg: 'Kilogramo', m: 'Metro lineal', m2: 'Metro cuadrado', m3: 'Metro cúbico', gl: 'Global', km: 'Kilómetro', 'día': 'Día', hr: 'Hora', lt: 'Litro', noche: 'Noche' };

  // ---------------------------------------------------------------------------
  //  Toast, diálogo, tooltip
  // ---------------------------------------------------------------------------
  let toastTimer = null;
  function toast(msg, isErr, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = ''; }, ms || (isErr ? 5000 : 2600));
  }

  /* Portapapeles: API moderna y, si no está disponible, el método antiguo */
  async function copiarTexto(txt) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); return true; }
    } catch (e) { /* se intenta el método antiguo */ }
    const prev = document.activeElement;
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let hecho = false;
    try { hecho = document.execCommand('copy'); } catch (e) { hecho = false; }
    ta.remove();
    if (prev && prev.focus) prev.focus();
    return hecho;
  }
  function marcarCopiado(btn) {
    if (!btn) return;
    const icono = btn.classList.contains('copiar');
    btn.classList.add('hecho');
    if (icono) btn.innerHTML = ICON.check;
    clearTimeout(btn._copiado);
    btn._copiado = setTimeout(() => { btn.classList.remove('hecho'); if (icono) btn.innerHTML = ICON.copy; }, 1500);
  }

  /* Diálogo modal. buttons: [{label, value, primary, danger, left}] → Promise(value | null) */
  function ask({ title, body, buttons, wide }) {
    const dlg = $('#modal');
    closePop();
    dlg.className = wide ? 'wide' : '';
    const btns = (buttons || [{ label: 'Aceptar', value: true, primary: true }]).filter(Boolean);
    dlg.innerHTML = `<form method="dialog">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" value="" aria-label="Cerrar">${ICON.x}</button></div>
      <div class="modal-body">${body || ''}</div>
      <div class="modal-foot">${btns.map((b, i) => `<button class="btn ${b.primary ? 'btn-primario' : ''} ${b.danger ? 'btn-danger' : ''} ${b.left ? 'izq' : ''}" value="${i}">${esc(b.label)}</button>`).join('')}</div>
    </form>`;
    return new Promise((resolve) => {
      const onClose = () => {
        dlg.removeEventListener('close', onClose);
        const rv = dlg.returnValue || '';
        const i = /^\d+$/.test(rv) ? parseInt(rv, 10) : NaN;
        if (Number.isInteger(i) && btns[i]) resolve(btns[i].value === undefined ? null : btns[i].value);
        else resolve(rv && !/^\d+$/.test(rv) ? rv : null); // botones del cuerpo con valor propio
      };
      dlg.returnValue = '';
      dlg.addEventListener('close', onClose);
      dlg.dataset.ruta = location.hash;   // route() lo cierra si se navega a otra página
      dlg.showModal();
      const primary = dlg.querySelector('.btn-primario') || dlg.querySelector('.modal-foot .btn');
      const firstInput = dlg.querySelector('.modal-body input, .modal-body select');
      (firstInput || primary).focus();
    });
  }

  // Tooltip negro (igual que los tableros de Finanzas): data-tip con HTML ya escapado
  const tip = $('#tooltip');
  function placeTip(x, y) {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x + 14, top = y - h - 10;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top < 8) top = y + 18;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = top + 'px';
  }
  // data-tip-de (2026-11-05): el «i» de un campo muestra lo que dice en ese momento su nota escondida (la que el código
  // puede cambiar y que los lectores de pantalla leen con aria-describedby)
  const tipDe = (el) => (el.dataset.tipDe ? esc((($('#' + el.dataset.tipDe) || {}).textContent || '').trim()) : el.dataset.tip);
  // Dentro de una ventana emergente (una <dialog> modal, en la capa superior) el globo va adentro de ella, o quedaría detrás
  const tipEn = (el) => { const host = el.closest('dialog[open]') || document.body; if (tip.parentNode !== host) host.appendChild(tip); };
  document.addEventListener('mousemove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip], [data-tip-de]');
    if (!el) { tip.classList.remove('show'); return; }
    tipEn(el);
    tip.innerHTML = tipDe(el);
    tip.classList.add('show');
    placeTip(e.clientX, e.clientY);
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip], [data-tip-de]');
    if (!el) { tip.classList.remove('show'); return; }
    const r = el.getBoundingClientRect();
    tipEn(el);
    tip.innerHTML = tipDe(el);
    tip.classList.add('show');
    placeTip(r.left + r.width / 2, r.top);
  });
  document.addEventListener('focusout', () => tip.classList.remove('show'));
  // El «i» dentro de una etiqueta no la activa: tocarlo muestra la explicación, no abre el campo
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('label .info-icon')) e.preventDefault(); });
  const info = (text) => `<span class="info-icon" tabindex="0" role="img" aria-label="${esc(text)}" data-tip="${esc(text)}">i</span>`;
  /* La explicación de un campo, en un «i» junto a su etiqueta (pedido del usuario, 2026-11-05: interfaz limpia).
     Su nota sigue en la página, escondida (.hint.en-icono): la leen los lectores de pantalla y el código la puede cambiar;
     si pasa a ser un error (.err) o un dato (sin .en-icono), se ve. */
  const infoDe = (id) => `<span class="info-icon" tabindex="0" role="img" aria-label="Más información" data-tip-de="${id}">i</span>`;
  // Un «i» cuya explicación queda también en la página, escondida: para la que se lee en orden (lectores de pantalla)
  let infoN = 0;
  const infoTexto = (text) => { const id = 'info-txt-' + (++infoN); return `${infoDe(id)}<span class="visualmente-oculto" id="${id}">${esc(text)}</span>`; };

  // ---------------------------------------------------------------------------
  //  Menús y selectores desplegables propios
  //  Un solo "popover" para menús de acciones (role=menu) y listas de opciones
  //  (role=listbox): opciones completas y legibles, iconos, descripciones,
  //  búsqueda y manejo con teclado (flechas, Inicio/Fin, Enter, Esc).
  // ---------------------------------------------------------------------------
  const pop = $('#pop');
  const popCasa = pop.parentNode;   // .viz-root: de ahí hereda la letra y los colores del tema
  let P = null;

  function closePop(refocus) {
    if (!P) return;
    const a = P.anchor, f = P.refocus || a;
    a.setAttribute('aria-expanded', 'false');
    pop.hidden = true;
    pop.innerHTML = '';
    P = null;
    if (refocus && f && document.contains(f)) f.focus();
  }
  function openPop(anchor, o) {
    closePop();
    P = Object.assign({ anchor, q: '', kind: 'menu' }, o);
    anchor.setAttribute('aria-expanded', 'true');
    // Dentro de un diálogo modal la lista tiene que vivir en él: lo de afuera queda inerte y debajo
    const host = anchor.closest('dialog[open]') || popCasa;
    if (pop.parentNode !== host) host.appendChild(pop);
    pop.innerHTML = `${o.search ? `<div class="pop-search"><input type="search" placeholder="${esc(o.search)}" aria-label="${esc(o.search)}" autocomplete="off"></div>` : ''}
      <div class="pop-list" role="${P.kind === 'menu' ? 'menu' : 'listbox'}" aria-label="${esc(o.label || '')}"></div>
      ${o.foot ? '<div class="pop-foot"></div>' : ''}`;
    renderPopList();
    pintarPiePop();
    pop.hidden = false;
    pop.style.minWidth = Math.max(o.minWidth || 220, anchor.getBoundingClientRect().width) + 'px';
    $('.pop-list', pop).style.maxHeight = o.alto ? `min(${o.alto}px, calc(100vh - 120px))` : '';
    positionPop();
    const s = $('.pop-search input', pop);
    if (o.noFocus) return;   // lista de un campo de texto mientras se escribe: el foco sigue en el campo
    // Sin desplazar la página: la lista es fija y ya quedó dentro de la ventana, y cualquier
    // desplazamiento la cierra (cerca del borde inferior, Chrome la cerraba al abrirla)
    if (s) s.focus({ preventScroll: true });
    else {
      const first = $('.pop-item[aria-selected="true"]', pop) || $('.pop-item:not([disabled])', pop);
      if (first) first.focus({ preventScroll: true });
    }
  }
  function renderPopList() {
    const list = $('.pop-list', pop);
    const q = norm(P.q.trim());
    const vis = P.items.map((it, i) => ({ it, i }))
      .filter(({ it }) => !q || (!it.sep && !it.head && norm(`${it.title} ${it.desc || ''} ${it.right || ''}`).includes(q)));
    const role = P.kind === 'menu' ? 'menuitem' : 'option';
    list.innerHTML = vis.length ? vis.map(({ it, i }) => {
      if (it.sep) return '<div class="pop-sep" role="separator"></div>';
      if (it.head) return `<div class="pop-head" role="presentation">${esc(it.head)}</div>`;
      const fila = `<button type="button" class="pop-item ${it.danger ? 'danger' : ''} ${it.cls || ''}" role="${role}" data-pi="${i}" ${it.disabled ? 'disabled' : ''} ${it.actual ? 'aria-current="page"' : ''} ${P.kind === 'menu' ? '' : `aria-selected="${!!it.selected}"`}>
        ${P.kind === 'menu' ? '' : `<span class="check" aria-hidden="true">${it.selected ? '✓' : ''}</span>`}
        ${it.lead || it.icon || ''}
        <span class="pi-main"><span class="pi-title">${esc(it.title)}</span>${it.desc ? `<span class="pi-desc">${esc(it.desc)}</span>` : ''}</span>
        ${it.right ? `<span class="pi-right">${esc(it.right)}</span>` : ''}
      </button>`;
      // Casilla al lado de la opción (it.chk: true/false; null deja el espacio para alinear): marcar
      // varias, sin cerrar la lista; el pie de la lista aplica lo marcado
      if (it.chk === undefined) return fila;
      return `<div class="pop-fila">${it.chk === null ? '<span class="pop-chk-vacio"></span>'
        : `<input type="checkbox" class="pop-chk" data-pc="${i}" tabindex="-1" ${it.chk ? 'checked' : ''} aria-label="${esc(`Marcar ${it.chkLabel || it.title}`)}">`}${fila}</div>`;
    }).join('') : '<div class="pop-empty">Sin coincidencias</div>';
  }
  /* Pie de la lista: texto fijo, o una función que se vuelve a pintar al marcar una casilla */
  function pintarPiePop() {
    const f = $('.pop-foot', pop);
    if (f && P) f.innerHTML = typeof P.foot === 'function' ? P.foot() : P.foot;
  }
  function marcarPop(i, v) {
    P.items[i].chk = v;
    $$('.pop-chk', pop).forEach((c) => { c.checked = !!P.items[+c.dataset.pc].chk; });
    pintarPiePop();
  }
  pop.addEventListener('change', (e) => {
    const c = e.target.closest('.pop-chk');
    if (c && P) marcarPop(+c.dataset.pc, c.checked);
  });
  pop.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pop]');
    if (b && P && P.onFoot) P.onFoot(b.dataset.pop);
  });
  function positionPop() {
    if (!P) return;
    const r = P.anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let left = P.align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    let top = r.bottom + 4;
    if (top + h > window.innerHeight - 8 && r.top - h - 4 > 8) top = r.top - h - 4;
    top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  pop.addEventListener('input', (e) => {
    if (!P || !e.target.closest('.pop-search')) return;
    P.q = e.target.value;
    renderPopList();
    positionPop();
  });
  document.addEventListener('keydown', (e) => {
    if (!P) return;
    if (e.key === 'Escape') { e.preventDefault(); closePop(true); return; }
    if (e.key === 'Tab') { closePop(false); return; }
    if (!pop.contains(document.activeElement)) return;
    const items = $$('.pop-item:not([disabled])', pop);
    const inSearch = document.activeElement.closest('.pop-search');
    const idx = items.indexOf(document.activeElement);
    if (inSearch) {
      if (e.key === 'ArrowDown' && items[0]) { e.preventDefault(); items[0].focus(); }
      if (e.key === 'Enter' && items[0]) { e.preventDefault(); items[0].click(); }
      return;
    }
    // Espacio sobre una opción con casilla: la marca o desmarca (Enter la elige sola, como siempre)
    const conChk = idx >= 0 && P.items[+items[idx].dataset.pi];
    if (e.key === ' ' && conChk && typeof conChk.chk === 'boolean') { e.preventDefault(); marcarPop(+items[idx].dataset.pi, !conChk.chk); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[idx + 1] || items[0]).focus(); }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const s = $('.pop-search input', pop);
      if (idx <= 0 && s) s.focus(); else (items[idx - 1] || items[items.length - 1]).focus();
    } else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  }, true);
  window.addEventListener('resize', () => closePop());
  // Al desplazarse lo que contiene la lista (la página, un diálogo, una tabla), la lista sigue a su campo,
  // y se cierra solo si el campo sale de la vista. Antes se cerraba con cualquier desplazamiento: también
  // con el ajuste que hace el navegador cuando aparece un aviso más arriba, o con el carrusel de la barra
  // del recorrido, y la lista se cerraba sola.
  document.addEventListener('scroll', (e) => {
    if (!P) return;
    const t = e.target;
    if (t.closest && t.closest('.pop')) return;
    if (!(t === document || t === document.documentElement || !t.contains || t.contains(P.anchor))) return;
    const r = P.anchor.getBoundingClientRect();
    if (!document.contains(P.anchor) || r.bottom < 0 || r.top > window.innerHeight) closePop(); else positionPop();
  }, true);

  /* Campos de texto con lista propia, en vez de <datalist>: esa lista la dibuja cada navegador
     a su manera, sin los colores ni la letra del Formulador, y no admite estilos. La lista se
     abre al escribir (filtrada por lo escrito, sin quitar el foco del campo), con ↓ o con la
     flecha del campo. combos[id del input] = { label, minWidth, vacio, items(texto, actual) }. */
  const combos = {};
  function abrirCombo(input, teclado) {
    const c = combos[input.id];
    if (!c) return;
    const wrap = input.closest('.combo') || input;
    let items = c.items(teclado ? '' : input.value, input.value.trim());
    if (!items.length) {
      if (!teclado) { if (P && P.anchor === wrap) closePop(); return; }
      items = [{ title: c.vacio || 'Sin opciones', disabled: true }];
    }
    openPop(wrap, {
      kind: 'listbox', align: 'left', label: c.label, items, minWidth: c.minWidth || 280, refocus: input, noFocus: !teclado,
      onPick: (it) => {
        input.value = it.value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }
  document.addEventListener('input', (e) => { if (e.isTrusted && combos[e.target.id]) abrirCombo(e.target, false); });

  /* Primera letra en mayúscula en los campos de texto (pedido del usuario, 2026-10-20): al escribir o
     pegar al comienzo del campo. Si después se cambia a minúscula, se respeta. Antes que los demás
     (fase de captura), para que se guarde ya en mayúscula. Quedan fuera las unidades (m, kg, m2), las
     búsquedas, los números y lo que se pega para importar. */
  const SIN_MAYUS = '[data-k="unidad"], #pg-texto, [data-sin-mayus]';
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!e.isTrusted || e.isComposing || !/^insert/.test(e.inputType || '')) return;
    const esTexto = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el.type === 'text' || el.type === ''));
    if (!esTexto || el.readOnly || /numeric|decimal/.test(el.inputMode) || el.matches(SIN_MAYUS)) return;
    const v = el.value, fin = el.selectionEnd;
    const txt = typeof e.data === 'string' ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : null;
    if (txt === null || fin - txt.length > 0 || !/^\p{Ll}/u.test(v)) return;   // lo escrito no quedó al comienzo, o ya parte en mayúscula
    el.value = v.charAt(0).toLocaleUpperCase('es-CL') + v.slice(1);
    el.setSelectionRange(fin, fin);
  }, true);
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key !== 'ArrowDown' || !combos[t.id]) return;
    e.preventDefault();
    const abierta = P && P.anchor.contains(t) && $('.pop-item:not([disabled])', pop);
    if (abierta) abierta.focus(); else abrirCombo(t, true);
  });

  /* Usuario (js/usuario.js, pedido del usuario, 2026-10-16): quién trabaja, con las iniciales del
     equipo. Queda como responsable de lo que crea, autor en el Control de Documentos y en lo que envía
     a las demás herramientas, y la lista muestra «Mis proyectos». Es el mismo del Portal QUEMPIN. */
  function pintarUsuario() {
    const b = $('#usuarioBtn');
    if (!b) return;
    const u = yo();
    b.innerHTML = `${ICON.user}<span class="usr-t">${u ? esc(u) : '¿Quién eres?'}</span>`;
    b.classList.toggle('sin-usuario', !u);
    b.setAttribute('aria-label', u ? `Usuario: ${u}. Cambiar` : 'Elegir tu usuario');
    b.title = u ? `Trabajas como ${u}: lo que formules, registres o envíes queda a tu nombre` : 'Elige tu usuario: lo que formules, registres o envíes queda a tu nombre';
  }
  function abrirUsuario(btn) {
    const u = yo();
    const todos = S.all();
    openPop(btn, {
      kind: 'listbox', align: 'right', label: 'Tu usuario', minWidth: 290,
      items: [{ head: '¿Quién eres?' }]
        .concat(QU().LISTA.map((r) => ({ value: r, title: r, selected: u === r, right: plural(todos.filter((p) => pasaResponsable(p, r)).length, 'proyecto') })))
        .concat([{ sep: true }, { value: '', title: 'Sin usuario', desc: 'Lo que hagas no queda a nombre de nadie', selected: !u }]),
      foot: 'Lo que formules, registres en el Control de Documentos o envíes a otra herramienta queda a tu nombre, y la lista puede mostrar solo tus proyectos. Vale también en el Portal QUEMPIN.',
      onPick: (o) => {
        const nuevo = QU().elegir(o.value);
        if (nuevo !== u) toast(nuevo ? `Trabajas como ${nuevo}: lo que formules o registres queda a tu nombre.` : 'Sin usuario: lo que hagas no queda a nombre de nadie.');
      }
    });
  }

  /* Menús de acciones */
  function openMenu(btn) {
    const key = btn.dataset.menu;
    const id = btn.dataset.id;
    if (key === 'usuario') { abrirUsuario(btn); return; }
    const n = S.all().length;
    let items = [];
    let extra = {};
    if (key === 'list-more') {
      items = [
        { head: 'Cartera' },
        { icon: ICON.sheet, title: 'Exportar cartera a Excel', desc: 'Todos los proyectos con sus KPI en una planilla', act: 'exportar-cartera', disabled: !n },
        { icon: ICON.archive, title: 'Respaldar todos los proyectos', desc: 'Archivo JSON para restaurar o llevar a otro navegador', act: 'respaldar', disabled: !n },
        { icon: ICON.folder, title: 'Respaldar por mes de ingreso', desc: 'Un JSON por mes en la carpeta que elijas, ordenados por año', act: 'respaldar-meses', disabled: !n },
        { icon: ICON.trash, title: `Papelera (${S.trash().length})`, desc: compartiendo() ? 'Proyectos eliminados: restaurar' : 'Proyectos eliminados: restaurar o eliminar definitivamente', act: 'papelera' },
        { sep: true },
        { icon: ICON.sparkle, title: 'Cargar proyecto de ejemplo', desc: 'Mismos datos del Excel original, para comparar resultados', act: 'ejemplo' }
      ].filter(Boolean);
    } else if (key === 'proj' || key === 'editor-more') {
      const enEditor = key === 'editor-more';
      const vo = ofertaActiva() ? QO().vinculo(S.get(id)) : undefined;
      // En el teléfono, deshacer y rehacer viven en este menú: el encabezado deja sitio al contenido (2026-10-14)
      const telefono = enEditor && window.matchMedia && window.matchMedia('(max-width: 600px)').matches;
      items = [
        telefono ? { icon: ICON.deshacer, title: 'Deshacer', desc: hist.undo.length ? 'Vuelve atrás el último cambio' : 'Nada que deshacer todavía', act: 'deshacer', disabled: !hist.undo.length } : null,
        telefono ? { icon: ICON.rehacer, title: 'Rehacer', desc: hist.redo.length ? 'Vuelve a hacer lo deshecho' : 'Nada que rehacer', act: 'rehacer', disabled: !hist.redo.length } : null,
        telefono ? { sep: true } : null,
        enEditor ? { icon: ICON.print, title: 'Imprimir resumen', desc: 'Utilidad, precio y evaluación en una página', act: 'imprimir' } : null,
        enEditor ? { sep: true } : null,
        enEditor ? null : { icon: ICON.open, title: 'Abrir', act: 'abrir', id },
        vo ? { icon: ICON.folder, title: 'Abrir la carpeta en el Explorador', desc: `Formulación de proyectos · ${vo.nombre}`, act: 'oferta-abrir', id } : null,
        vo && QO().copiaEnGestion(vo) ? { icon: ICON.folder, title: 'Abrir la de Gestión de Proyectos', desc: 'Donde sigue la ejecución, con «Formulación» y el acceso a sus facturas', act: 'oferta-abrir-gestion', id } : null,
        vo && QO().escribible(vo) ? { icon: ICON.sheet, title: 'Guardar Excel en la carpeta de la oferta', desc: vo.nombre, act: 'oferta-guardar', id } : null,
        vo && QO().escribible(vo) && !(QO().copiaEnGestion(vo) || {}).copiada && GANADAS.includes((S.get(id) || {}).estado) ? { icon: ICON.folder, title: 'Copiar la carpeta a Gestión de Proyectos', desc: 'Con «Formulación»; el original pasa a 0 OFERTAS ADJUDICADAS', act: 'oferta-trasladar', id } : null,
        vo === null ? { icon: ICON.folder, title: 'Elegir la carpeta de la oferta', desc: 'Para dejar ahí una copia en Excel, al día', act: 'oferta-elegir', id } : null,
        enEditor ? null : { icon: ICON.download, title: 'Exportar a Excel', desc: 'Planilla con fórmulas vivas y ficha de KPI', act: 'exp-xlsx', id },
        { icon: ICON.file, title: 'Exportar a JSON', desc: 'Para respaldar o compartir y volver a importar', act: 'exp-json', id },
        enEditor ? { icon: ICON.sheet, title: 'Exportar a la Planilla de Ingreso', desc: 'Estado, valores y datos del proyecto a su fila del Excel', act: 'exp-planilla', id } : null,
        { icon: ICON.enviar, title: 'Enviar costos al Análisis Financiero', desc: 'Como costos proyectados del proyecto adjudicado', act: 'enviar-af', id },
        { sep: true },
        { icon: ICON.layers, title: 'Duplicar como proyecto nuevo', desc: 'En otra oferta: su carpeta le da el código', act: 'duplicar', id },
        { icon: ICON.version, title: 'Crear nueva versión', desc: 'Mismo código para una revisión de la oferta', act: 'version', id },
        { sep: true },
        { icon: ICON.trash, title: enEditor ? 'Eliminar proyecto' : 'Eliminar', act: 'eliminar', id, danger: true }
      ].filter(Boolean);
    } else if (key === 'herramientas') {
      // Las herramientas del recorrido, en el orden de sus etapas; dentro de un proyecto, el Análisis
      // Financiero abre la ficha de ese proyecto (pedido del usuario, 2026-10-06: herramientas conectadas)
      const p = state.project;
      const web = PLANILLA_WEB;
      const vAF = p ? vinculoAF(p) : null;
      items = [
        { head: 'El recorrido de un proyecto' },
        // Donde nace un requerimiento: el tablero de licitaciones evaluadas (2026-10-13), primera tarjeta del índice
        { icon: ICON.target, title: 'Oportunidades en Mercado Público', desc: 'Etapa 1 · licitaciones del rubro, las más relevantes primero', act: 'abrir-url', url: TABLEROS + 'oportunidades/' },
        web ? { icon: ICON.sheet, title: 'Planilla de Ingreso', desc: 'Etapa 1 · el N° de cada requerimiento (Excel para la web)', act: 'abrir-url', url: web } : null,
        { icon: ICON.layers, title: 'Formulador', desc: p ? `Etapas 2 y 4 · ${p.codigo || 'este proyecto'} v${p.version}` : 'Etapas 2 y 4 · formulación y seguimiento', right: 'Estás aquí', disabled: true, actual: true, cls: 'actual' },
        { icon: ICON.monitor, title: 'Sistema QUEMPIN', desc: 'Etapa 3 · emite la cotización (programa del computador)', act: 'info-sistema' },
        { icon: ICON.chart, title: 'Análisis Financiero', desc: vAF ? `Etapas 5 y 6 · abre la ficha de ${vAF.tag}` : 'Etapas 5 y 6 · ejecución y cierre de cada proyecto', act: 'abrir-url', url: p ? enlaceAF(p) : TABLERO_AF },
        { sep: true },
        { head: 'Otros tableros' },
        { icon: ICON.chart, title: 'Centro de Costos', desc: 'Gasto real por proyecto, categoría y proveedor', act: 'abrir-url', url: TABLEROS + 'centro-de-costos/' },
        { icon: ICON.chart, title: 'Flujo de Caja', desc: 'Lo pagado, lo comprometido y lo por cobrar, mes a mes', act: 'abrir-url', url: TABLEROS + 'flujo-de-caja/' },
        { icon: ICON.chart, title: 'Cotizador Histórico', desc: 'Lo que QUEMPIN pagó antes por cada material', act: 'abrir-url', url: TABLEROS + 'cotizador-historico/' },
        { icon: ICON.open, title: 'Todas las herramientas', desc: 'El índice de las herramientas QUEMPIN', act: 'abrir-url', url: TABLEROS }
      ].filter(Boolean);
      extra = { minWidth: 340, alto: 600 };
    } else if (key === 'fila') {
      const list = btn.dataset.list, uid = btn.dataset.uid;
      if (list === 'partidas') {
        const arr = state.project.partidas;
        const i = arr.findIndex((x) => x.uid === uid);
        const esBase = !!(arr[i] && arr[i].base);
        const hayBase = arr.some((x) => x.base);
        items = [
          { icon: ICON.layers, title: 'Ver o agregar sus costos', desc: `Costos · ${DETALLE[state.costoTab].titulo}, solo de esta partida`, act: 'ver-costos', uid },
          { sep: true }
        ].concat(esBase ? [
          { icon: ICON.restore, title: 'Volver a partida normal', desc: 'Deja de dividirse entre las demás y se cotiza sola', act: 'partida-base', uid },
          { sep: true },
          { icon: ICON.trash, title: 'Eliminar partida base', act: 'del-row', list, uid, danger: true }
        ] : [
          // La partida base va siempre primera: las demás no pasan sobre ella
          { icon: ICON.up, title: 'Subir', act: 'mover', list, uid, dir: '-1', disabled: i <= (hayBase ? 1 : 0) },
          { icon: ICON.down, title: 'Bajar', act: 'mover', list, uid, dir: '1', disabled: i >= arr.length - 1 },
          { sep: true },
          hayBase ? null : { icon: ICON.archive, title: 'Convertir en partida base', desc: 'Su costo se divide en partes iguales entre las demás partidas', act: 'partida-base', uid },
          { icon: ICON.trash, title: 'Eliminar partida', act: 'del-row', list, uid, danger: true }
        ].filter(Boolean));
      } else {
        const it = ENLACE_LISTAS.includes(list) ? findItem(list, uid) : null;
        const url = it ? enlaceValido(it.enlace) : '';
        items = [
          { icon: ICON.copy, title: 'Duplicar fila', desc: 'Copia justo debajo, con la misma partida', act: 'dup-row', list, uid },
          DETALLE[list] ? { icon: ICON.copy, title: 'Copiar para otro proyecto', desc: 'Luego «Pegar» en el otro proyecto', act: 'copiar-fila', list, uid } : null,
          it ? { icon: ICON.enlace, title: url ? 'Cambiar o quitar enlace de la fuente' : 'Agregar enlace de la fuente', desc: 'Dónde se sacó el costo unitario', act: 'enlace-editar', list, uid } : null,
          DETALLE[list] ? { sep: true } : null,
          DETALLE[list] ? { head: 'Mover a otra categoría' } : null
        ].concat(DETALLE[list] ? itemsMover(list, { uid }) : [], [
          { sep: true },
          { icon: ICON.trash, title: 'Eliminar', act: 'del-row', list, uid, danger: true }
        ]).filter(Boolean);
      }
    } else if (key === 'mover-sel') {
      // Barra de selección: mueve todas las filas marcadas a otra categoría
      const list = btn.dataset.list;
      items = [{ head: 'Mover las filas seleccionadas a' }].concat(itemsMover(list, { sel: true }));
    } else if (key === 'alertas') {
      // Alertas de validación: cada una lleva directo a la fila que hay que corregir
      const ws = state.result.warnings.filter((w) => w.level !== 'info');
      items = ws.length ? ws.map((w) => ({
        lead: `<span class="marca-pop ${w.level}" aria-hidden="true"></span>`,
        title: w.msg, desc: w.tab ? `Corregir en ${tabInfo(w.tab).label} →` : '',
        act: 'ir', tab: w.tab, uid: w.uid || ''
      })) : [{ title: 'Sin alertas', desc: 'Todos los costos están asociados a una partida y tienen valores.', disabled: true }];
      extra = { minWidth: 340, foot: '<button type="button" class="link-btn" data-act="tab" data-tab="evaluacion" data-focus="veredicto">Ver la evaluación completa</button>' };
    } else if (key === 'catalogo') {
      const cat = state.project.catalogoOtros || [];
      items = cat.length ? cat.map((c, i) => ({ icon: ICON.plus, title: c.descripcion || 'Sin descripción', right: `${dinero(num(c.costoUnitario))} / ${c.unidad || 'un'}`, catIdx: i }))
        : [{ title: 'El catálogo está vacío', desc: 'Agrega referencias en Datos del proyecto', disabled: true }];
      extra = { foot: '<button type="button" class="link-btn" data-act="tab" data-tab="ficha" data-focus="catalogo">Editar el catálogo en Datos del proyecto</button>', minWidth: 320, search: cat.length > 8 ? 'Buscar en el catálogo' : '' };
    }
    openPop(btn, Object.assign({
      kind: 'menu', align: btn.dataset.align || 'right', label: btn.getAttribute('aria-label') || btn.textContent.trim(), items,
      onPick: (it) => {
        if (it.catIdx !== undefined) addFromCatalog(it.catIdx);
        else if (it.act === 'copiar-fila') copiarCostos(it.list, [it.uid]);
        else if (it.act === 'mover-cat')moverACategoria(it.list, it.sel ? [...state.sel[it.list]] : [it.uid], it.to);
        else if (it.act) doAct(it.act, { id: it.id, tab: it.tab, uid: it.uid, list: it.list, dir: it.dir, url: it.url });
      }
    }, extra));
  }

  /* Selectores de opciones (partida, unidad, estado) */
  function openPicker(btn) {
    const kind = btn.dataset.picker;
    if (kind === 'combo') {
      const input = btn.parentElement.querySelector('input');
      if (input) abrirCombo(input, true);
    } else if (kind === 'partida') {
      const p = state.project;
      const it = findItem(btn.dataset.list, btn.dataset.uid);
      if (!it) return;
      // Un clic en la partida la elige sola; las casillas marcan varias para dividir el costo en partes
      // iguales entre ellas (pedido del usuario, 2026-10-20). La partida base no entra en un reparto.
      const marcadas = partidasDe(it).filter((u) => state.partIdx.has(u));
      const cur = marcadas.length === 1 ? marcadas[0] : '';
      const repartibles = cotizables(p).length > 1;
      const items = p.partidas.map((pt) => ({
        value: pt.uid, selected: cur === pt.uid,
        chk: !repartibles ? undefined : pt.base ? null : marcadas.includes(pt.uid), chkLabel: `${codP(pt.uid)} para dividir el costo`,
        lead: `<span class="pcode${pt.base ? ' base' : ''}">${codP(pt.uid)}</span>`,
        title: pt.descripcion || 'Partida sin descripción',
        desc: pt.base ? 'Partida base: se divide en partes iguales entre las demás' : '',
        right: `${nf(num(pt.cantidad))} ${pt.unidad || ''}`.trim()
      }));
      if (items.length) items.push({ sep: true });
      items.push({ value: '', selected: !marcadas.length, chk: repartibles ? null : undefined, lead: '<span class="pcode none">—</span>', title: 'Sin partida', desc: 'El costo no se suma al proyecto hasta asociarlo' });
      const aplicar = (uids) => {
        closePop(true);
        it.partida = uids[0] || '';
        // La primera queda también en «partida»: una versión anterior del Formulador al menos lo suma
        if (uids.length > 1) it.partidas = uids; else delete it.partidas;
        recalc();
        renderTab(`[data-picker="partida"][data-uid="${it.uid}"]`);
        scheduleSave();
      };
      const conChk = () => P.items.filter((x) => typeof x.chk === 'boolean');
      openPop(btn, {
        kind: 'listbox', align: 'left', label: 'Partida asociada', items, minWidth: 340,
        search: p.partidas.length > 7 ? 'Buscar partida' : '',
        foot: !p.partidas.length ? '<button type="button" class="link-btn" data-act="tab" data-tab="partidas">Crear partidas en la pestaña Partidas</button>'
          : !repartibles ? '' : () => {
            const n = conChk().filter((x) => x.chk).length;
            const todas = n === conChk().length;
            return `<div class="pop-reparto">
              <button type="button" class="link-btn" data-pop="todas">${todas ? 'Quitar todas' : 'Seleccionar todas'}</button>
              <button type="button" class="btn btn-primario btn-sm" data-pop="dividir" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'Marca 2 o más para dividir' : `Dividir entre ${n} partidas`}</button>
            </div>${n >= 2 ? `<span class="pop-reparto-nota">El costo total se divide en partes iguales: 1/${n} a cada una.</span>` : ''}`;
          },
        onFoot: (a) => {
          const cs = conChk();
          if (a === 'todas') {
            const todas = cs.every((x) => x.chk);
            cs.forEach((x) => { x.chk = !todas; });
            marcarPop(P.items.indexOf(cs[0]), !todas);
          } else if (a === 'dividir') {
            const uids = cs.filter((x) => x.chk).map((x) => x.value);
            if (uids.length > 1) aplicar(uids);
          }
        },
        onPick: (o) => aplicar(o.value ? [o.value] : [])
      });
    } else if (kind === 'unidad') {
      const input = btn.parentElement.querySelector('input');
      const cur = input.value.trim();
      const usadas = new Set();
      const p = state.project;
      ['partidas', 'materiales', 'equipos', 'otros'].forEach((k) => p[k].forEach((x) => { if (x.unidad) usadas.add(String(x.unidad).trim()); }));
      (p.catalogoOtros || []).forEach((c) => { if (c.unidad) usadas.add(String(c.unidad).trim()); });
      const extras = Array.from(usadas).filter((u) => u && !S.UNIDADES.includes(u));
      const items = S.UNIDADES.map((u) => ({ value: u, title: u, right: UNIDAD_NOMBRE[u] || '', selected: u === cur }));
      if (extras.length) {
        items.push({ sep: true }, { head: 'Otras usadas en este proyecto' });
        extras.forEach((u) => items.push({ value: u, title: u, selected: u === cur }));
      }
      openPop(btn, {
        kind: 'listbox', align: 'left', label: 'Unidad', items, minWidth: 200,
        onPick: (o) => {
          input.value = o.value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        }
      });
    } else if (kind === 'estado') {
      const p = state.project;
      openPop(btn, {
        kind: 'listbox', align: 'left', label: 'Estado del proyecto', minWidth: 260,
        items: S.ESTADOS.map((e) => ({ value: e, title: e, desc: ESTADO_INFO[e].desc, selected: p.estado === e, lead: `<span class="swatch ${ESTADO_INFO[e].cls}"></span>` })),
        onPick: (o) => {
          const cambio = p.estado !== o.value;
          p.estado = o.value;
          const sel = $('#f-estado');
          if (sel) sel.value = o.value;
          updateHeader();
          scheduleSave();
          if (cambio) alCambiarEstado();
          const b = $('#ed-meta [data-picker="estado"]');
          if (b) b.focus();
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  //  Guardado
  // ---------------------------------------------------------------------------
  let saveTimer = null;
  function setSaveState(text, cls) {
    const el = $('#save-state');
    if (el && (el.textContent !== text || el.className !== 'en-vivo ' + (cls || ''))) { el.textContent = text; el.title = text; el.className = 'en-vivo ' + (cls || ''); }
  }
  // Una revisión trabada no avisa con ningún evento: el indicador se repinta solo para que se note (QC().info().atrasada)
  setInterval(() => { if (compartiendo() && QC().info().atrasada) { showSyncState(); pintarCompartida(); } }, 20000);
  /* campo: el campo de texto que se está escribiendo; mientras se siga en él, es un solo paso para
     Deshacer (ver anotarCambio). */
  function scheduleSave(campo) {
    anotarCambio(campo);
    setSaveState('Guardando…', 'saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 350);
  }
  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!state.project) return;
    anotarCambio(); // lo que se guarda sin pasar por scheduleSave (p. ej., al elegir la carpeta de la oferta)
    // Otro equipo (carpeta compartida) u otra pestaña guardó este proyecto
    // mientras se editaba: preguntar antes de sobrescribir.
    const cur = S.get(state.project.uid);
    if (cur && cur !== state.project) { resolverConflicto(cur); return; }
    const okSave = S.upsert(state.project);
    if (!okSave) setSaveState('No se pudo guardar en este navegador: exporta el proyecto', 'err');
    else { anotarBase(); showSyncState(); }
  }
  /* La base del editor: el proyecto abierto tal como quedó guardado por última vez (o como se cargó). Si
     otra persona (otro equipo, otra pestaña) lo guarda mientras aquí hay cambios sin guardar, los dos
     salieron de esta base y se juntan contra ella (js/fusion.js). */
  function anotarBase() { state.base = state.project ? JSON.stringify(state.project) : null; }
  window.addEventListener('beforeunload', () => { if (saveTimer) saveNow(); });

  /* Hora de una fecha ISO: «14:15» si es de hoy, «22-10 18:04» si no. */
  function horaCorta(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    const h = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return d.toDateString() === new Date().toDateString() ? h
      : `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')} ${h}`;
  }
  /* Texto del indicador de guardado según la sincronización con la carpeta del equipo. Dice también qué
     versión del proyecto hay en la carpeta, de quién, y cuándo se revisó: «guardado en la carpeta» solo
     hablaba de lo que subía este navegador, y el 2026-10-27 un equipo lo mostraba mientras el precio que
     cambió otro nunca le llegó. */
  function textoGuardado() {
    if (!compartiendo()) return ['Guardado en este navegador', ''];
    const i = QC().info();
    if (i.sinPermiso || i.sinCarpeta) return ['Guardado solo en este navegador', 'saving'];
    if (i.error) return ['Guardado en este navegador; no se pudo copiar a la carpeta compartida', 'err'];
    if (i.atrasada) {
      return [`Sin revisar la carpeta del equipo desde ${i.ultima ? 'las ' + horaCorta(i.ultima) : 'que se abrió la página'}: puede que no veas los cambios de otros. Recarga la página (F5).`, 'err'];
    }
    if (i.pendientes > 0) return ['Guardado en este navegador · copiando a la carpeta compartida…', 'saving'];
    const v = state.project && QC().enCarpeta(state.project.uid);
    const version = v ? ` · versión ${v.autor ? 'de ' + v.autor + ', ' : 'de las '}${horaCorta(v.mod)}` : '';
    const revisada = i.ultima ? ` · revisada ${horaCorta(i.ultima)}` : '';
    return [`Guardado en la carpeta del equipo${version}${revisada}`, ''];
  }
  function showSyncState() {
    if (saveTimer || state.conflicto) return;
    const [t, cls] = textoGuardado();
    setSaveState(t, cls);
    pintarEditorCompartida();
  }

  /* Otra persona guardó el proyecto abierto mientras aquí había cambios sin guardar. Edición simultánea
     (2026-11-10): primero se juntan los cambios de los dos contra la base común; si cambiaron datos
     distintos, quedan los dos sin preguntar. Si cambiaron el mismo dato, se elige dato por dato. Sin base
     común, las opciones de siempre. base: la base común que trae la carpeta (si no, la del editor);
     autores: quién hizo los otros cambios. */
  async function resolverConflicto(cur, base, autores) {
    if (state.conflicto) return;
    const mio = state.project;
    const quienCorto = (autores && autores.length ? autores.join(', ') : '')
      || (cur.modificadoPor && cur.modificadoPor !== (S.getUser() || {}).email ? cur.modificadoPor : 'otra persona');
    let baseComun = base || null;
    if (!baseComun && state.base) { try { baseComun = S.normalize(JSON.parse(state.base)); } catch (e) { baseComun = null; } }
    const F = window.QFusion;
    // Mandarlo a la papelera (o sacarlo) no se junta: se decide con las opciones de siempre
    const papelera = baseComun && (!!cur.eliminado !== !!baseComun.eliminado || !!mio.eliminado !== !!baseComun.eliminado);
    if (F && baseComun && !papelera) {
      const f = F.fusionar(baseComun, mio, cur);
      if (!f.choques.length) { guardarJuntado(mio, f.resultado, `Se juntaron tus cambios con los de ${quienCorto}`); return; }
      state.conflicto = true;
      setSaveState('Cambios sin guardar: otra persona modificó este proyecto', 'err');
      const v = await elegirChoques(f, mio, cur, quienCorto);
      state.conflicto = false;
      if (state.project !== mio) return;
      if (v === 'aplicar') { guardarJuntado(mio, f.resultado, `Se juntaron tus cambios con los de ${quienCorto}`); return; }
      if (v === 'copia') {
        const c = copiaDeCambios(mio, ' (mis cambios)');
        toast(`Tus cambios quedaron en ${c.codigo} v${c.version}`);
        goProject(c, state.tab);
        return;
      }
      setSaveState('Cambios sin guardar: otra persona modificó este proyecto. Edita algo para decidir.', 'err');
      return;
    }
    state.conflicto = true;
    setSaveState('Cambios sin guardar: otra persona modificó este proyecto', 'err');
    const quien = cur.modificadoPor && cur.modificadoPor !== (S.getUser() || {}).email ? cur.modificadoPor
      : 'Alguien, en otro equipo o en otra pestaña,';
    const v = await ask({
      title: 'Otra persona modificó este proyecto',
      body: `<p><b>${esc(quien)}</b> guardó cambios en <b>${esc(cur.codigo)} v${esc(cur.version)}</b> (${esc(new Date(cur.modificado).toLocaleString('es-CL'))}) mientras tú lo editabas.</p>
        <p>Elige qué hacer con tus cambios, que aún no se han guardado:</p>
        <ul><li><b>Guardar los míos como copia:</b> tus cambios quedan en un proyecto nuevo y el original conserva los de la otra persona.</li>
        <li><b>Ver su versión:</b> descarta tus cambios y carga la versión guardada.</li>
        <li><b>Sobrescribir:</b> tus cambios reemplazan los de la otra persona.</li></ul>`,
      buttons: [{ label: 'Sobrescribir', value: 'mia', danger: true, left: true }, { label: 'Ver su versión', value: 'suya' }, { label: 'Guardar los míos como copia', value: 'copia', primary: true }]
    });
    state.conflicto = false;
    if (state.project !== mio) return;
    if (v === 'mia') { S.upsert(mio); showSyncState(); toast('Tus cambios reemplazaron la versión guardada'); }
    else if (v === 'suya') { recargarProyecto(S.get(mio.uid)); toast('Se cargó la versión guardada'); }
    else if (v === 'copia') {
      const c = copiaDeCambios(mio, ' (mis cambios)');
      toast(`Tus cambios quedaron en ${c.codigo} v${c.version}`);
      goProject(c, state.tab);
    } else setSaveState('Cambios sin guardar: otra persona modificó este proyecto. Edita algo para decidir.', 'err');
  }

  /* Guarda lo de los dos juntos y lo deja abierto. */
  function guardarJuntado(mio, resultado, msg) {
    if (state.project !== mio) return;
    const p = S.normalize(resultado);
    if (!S.upsert(p)) { setSaveState('No se pudo guardar en este navegador: exporta el proyecto', 'err'); return; }
    recargarProyecto(S.get(p.uid));
    toast(msg);
  }

  // Nombres de los datos de un proyecto, para la lista de choques
  const LISTAS_FUSION = { partidas: 'Partidas', materiales: 'Materiales', equipos: 'Equipos', manoObra: 'Mano de obra', otros: 'Otros', entregables: 'Entregables', tareas: 'Tareas' };
  const CAMPOS_FUSION = {
    titulo: 'Título', cliente: 'Cliente', idLicitacion: 'ID de licitación', ubicacion: 'Ubicación', responsable: 'Responsable', fecha: 'Fecha',
    estado: 'Estado', descripcion: 'Descripción', categoria: 'Categoría', tipoProyecto: 'Tipo de proyecto', nombre: 'Nombre', tipo: 'Tipo', listo: 'Listo',
    unidad: 'Unidad', cantidad: 'Cantidad', costoUnitario: 'Costo unitario', partida: 'Partida', utilidadTipo: 'Tipo de utilidad', utilidadValor: 'Utilidad',
    n1p: 'Nivel 1 · personas', n1d: 'Nivel 1 · días', n2p: 'Nivel 2 · personas', n2d: 'Nivel 2 · días', n3p: 'Nivel 3 · personas', n3d: 'Nivel 3 · días',
    parametros: 'Parámetros', moneda: 'Moneda', iva: 'IVA', gastosGenerales: 'Gastos generales', imprevistos: 'Imprevistos', tarifaN1: 'Tarifa nivel 1',
    tarifaN2: 'Tarifa nivel 2', tarifaN3: 'Tarifa nivel 3', margenObjetivo: 'Margen objetivo', margenMinimo: 'Margen mínimo', metaUtilidadDH: 'Meta de utilidad por día-hombre',
    presupuestoMaximo: 'Presupuesto máximo', presupuestoIncluyeIva: 'Presupuesto incluye IVA', sensibilidad: 'Sensibilidad', catalogoOtros: 'Catálogo de otros',
    vinculos: 'Vínculos', requerimiento: 'N° de requerimiento', eliminado: 'En la papelera'
  };
  /* «Materiales › Flanges de 2'' › Costo unitario» */
  function etiquetaChoque(ch, mio, cur) {
    const partes = [];
    let a = mio, b = cur;
    ch.ruta.forEach((paso) => {
      if (paso && typeof paso === 'object') {
        const x = (Array.isArray(a) && a.find((i) => i && i.uid === paso.uid)) || (Array.isArray(b) && b.find((i) => i && i.uid === paso.uid)) || null;
        partes.push((x && (x.descripcion || x.nombre)) || 'Ítem sin nombre');
        a = Array.isArray(a) ? a.find((i) => i && i.uid === paso.uid) : undefined;
        b = Array.isArray(b) ? b.find((i) => i && i.uid === paso.uid) : undefined;
      } else {
        partes.push(LISTAS_FUSION[paso] || CAMPOS_FUSION[paso] || paso);
        a = a ? a[paso] : undefined;
        b = b ? b[paso] : undefined;
      }
    });
    return partes.join(' › ');
  }
  /* Cómo se ve un valor en la lista de choques. */
  function valorChoque(ch, lado, proyecto) {
    const v = ch[lado];
    if (ch.item) return v === undefined ? '<i>Lo borró</i>' : '<i>Lo cambió</i>';
    if (v === undefined || v === null || v === '') return '<i>vacío</i>';
    const campo = ch.ruta[ch.ruta.length - 1];
    if (campo === 'partida') {
      const pt = (proyecto.partidas || []).find((x) => x.uid === v);
      return esc(pt ? pt.descripcion || 'Partida sin nombre' : '—');
    }
    if (typeof v === 'boolean') return v ? 'Sí' : 'No';
    if (typeof v === 'number') return esc(nf(v));
    if (typeof v === 'object') return '<i>Otros valores</i>';
    return esc(String(v).length > 80 ? String(v).slice(0, 80) + '…' : v);
  }
  /* Los dos cambiaron los mismos datos: se elige uno por uno. Devuelve 'aplicar' (ya aplicado sobre
     f.resultado), 'copia' o null. */
  async function elegirChoques(f, mio, cur, quien) {
    const filas = f.choques.map((ch, i) => `<tr>
        <td>${esc(etiquetaChoque(ch, mio, cur))}</td>
        <td><label class="choque-op"><input type="radio" name="choque-${i}" value="mio" checked> ${valorChoque(ch, 'mio', mio)}</label></td>
        <td><label class="choque-op"><input type="radio" name="choque-${i}" value="suyo"> ${valorChoque(ch, 'suyo', cur)}</label></td></tr>`).join('');
    const v = await ask({
      title: 'Cambiaron lo mismo a la vez',
      wide: true,
      body: `<p><b>${esc(quien)}</b> cambió ${f.choques.length === 1 ? 'un dato' : f.choques.length + ' datos'} que tú también cambiaste. Elige qué dejar en cada uno ${info('El resto de los cambios de los dos ya está junto. Lo que no elijas como tuyo queda como lo dejó la otra persona.')}</p>
        <div class="tabla-contenedor"><table class="tbl choques"><thead><tr><th>Dato</th><th>Tuyo</th><th>De ${esc(quien)}</th></tr></thead><tbody>${filas}</tbody></table></div>`,
      buttons: [{ label: 'Guardar los míos como copia', value: 'copia', left: true }, { label: 'Aplicar', value: 'aplicar', primary: true }]
    });
    if (v !== 'aplicar') return v;
    const dlg = $('#modal');
    f.choques.forEach((ch, i) => {
      const r = dlg.querySelector(`input[name="choque-${i}"]:checked`);
      window.QFusion.aplicarEleccion(f.resultado, ch, r && r.value === 'suyo' ? 'suyo' : 'mio');
    });
    return 'aplicar';
  }

  /* Reemplaza el proyecto abierto por su versión guardada, manteniendo la pestaña y el foco. */
  function recargarProyecto(p) {
    if (!p) return;
    const foco = document.activeElement && app.contains(document.activeElement) ? focusKeyOf(document.activeElement) : null;
    state.project = p;
    anotarBase();
    state.utilUndo = null;
    iniciarHistorial(p); // lo anterior era sobre la versión reemplazada
    recalc();
    renderTab(foco);
    showSyncState();
  }

  // ---------------------------------------------------------------------------
  //  Deshacer y rehacer (Ctrl+Z / Ctrl+Y)
  // ---------------------------------------------------------------------------
  /* Historial del proyecto abierto, en fotos de su contenido (JSON): cada paso guarda cómo estaba
     antes, la vista donde se hizo y el campo editado. Lo que se escribe seguido en un mismo campo es
     un solo paso; cualquier otra acción (agregar o borrar una fila, aplicar la utilidad, elegir de una
     lista) es otro. Quedan fuera la identidad y las marcas de guardado del proyecto, y sus vínculos con
     las otras herramientas (lo enviado al AF o a Sistema QUEMPIN, la carpeta de la oferta), que deshacer
     no puede retirar; sí entra el N° de requerimiento, que se escribe en el paso 1. */
  const HIST_MAX = 100;
  const HIST_FUERA = ['uid', 'schema', 'creado', 'creadoPor', 'modificado', 'modificadoPor', 'eliminado', 'eliminadoEn', 'eliminadoPor', 'vinculos'];
  const hist = { uid: null, actual: '', undo: [], redo: [], grupo: null };
  function fotoProyecto(p) {
    const o = {};
    Object.keys(p).forEach((k) => { if (!HIST_FUERA.includes(k)) o[k] = p[k]; });
    o.$req = (p.vinculos && p.vinculos.requerimiento) || null;
    return JSON.stringify(o);
  }
  /* Deja el contenido del proyecto como en la foto sin cambiar el objeto: saveNow lo compara con el
     de la lista para saber si otra persona lo modificó. */
  function aplicarFoto(p, foto) {
    const o = JSON.parse(foto);
    const req = o.$req;
    delete o.$req;
    Object.keys(p).forEach((k) => { if (!HIST_FUERA.includes(k)) delete p[k]; });
    Object.assign(p, o);
    if (req || (p.vinculos && p.vinculos.requerimiento)) {
      const vin = Object.assign({}, p.vinculos);
      if (req) vin.requerimiento = req; else delete vin.requerimiento;
      p.vinculos = vin;
    }
  }
  function iniciarHistorial(p) {
    Object.assign(hist, { uid: p.uid, actual: fotoProyecto(p), undo: [], redo: [], grupo: null });
    pintarHistorial();
  }
  /* Anota lo que cambió desde la última foto. Con el mismo campo que el paso anterior, sigue siendo
     ese paso; al salir del campo (evento change) el grupo se cierra. */
  function anotarCambio(campo) {
    const p = state.project;
    if (!p || hist.uid !== p.uid) return;
    const foto = fotoProyecto(p);
    if (foto === hist.actual) return;
    if (!campo || campo !== hist.grupo || !hist.undo.length) {
      hist.undo.push({ foto: hist.actual, tab: state.tab, campo: campo || null });
      if (hist.undo.length > HIST_MAX) hist.undo.shift();
    }
    hist.actual = foto;
    hist.redo = [];
    hist.grupo = campo || null;
    pintarHistorial();
  }
  const deshacerCambio = () => moverHistorial('deshacer');
  const rehacerCambio = () => moverHistorial('rehacer');
  /* Saca el paso de una pila y deja la foto actual en la otra; vuelve a la vista donde se hizo y
     muestra el campo o la fila que cambió. */
  function moverHistorial(verbo) {
    const p = state.project;
    if (!p || hist.uid !== p.uid) return;
    if (!(verbo === 'deshacer' ? hist.undo : hist.redo).length) { toast(`No hay cambios que ${verbo}.`); return; }
    // El campo con el foco se suelta antes: si no, al redibujar Chrome dispara su «change» con el
    // valor anterior y lo vuelve a escribir sobre lo deshecho.
    if (app.contains(document.activeElement)) document.activeElement.blur();
    const [desde, hacia] = verbo === 'deshacer' ? [hist.undo, hist.redo] : [hist.redo, hist.undo];
    const paso = desde.pop();
    if (!paso) return;
    hacia.push({ foto: hist.actual, tab: paso.tab, campo: paso.campo });
    const antes = hist.actual;
    const moneda = monedaDe(p);
    aplicarFoto(p, paso.foto);
    hist.actual = paso.foto;
    hist.grupo = null;
    state.utilUndo = null; // el «Deshacer» de la utilidad se refería a otro estado
    recalc();
    const otraVista = paso.tab !== state.tab && TABS.some((t) => t.id === paso.tab);
    if (otraVista) state.tab = paso.tab;
    if (monedaDe(p) !== moneda) renderEditor(); else renderTab();
    mostrarCambio(paso.campo, antes, paso.foto, otraVista);
    scheduleSave();
    pintarHistorial();
    toast(verbo === 'deshacer' ? 'Cambio deshecho · Ctrl+Y lo rehace' : 'Cambio rehecho · Ctrl+Z lo deshace');
  }
  /* Enfoca el campo que se había editado o resalta la fila que cambió. */
  function mostrarCambio(campo, antes, despues, otraVista) {
    const body = $('#tab-body');
    const el = campo && $(campo, body);
    if (el) {
      const d = el.closest('details:not([open])');
      if (d) d.open = true;
      el.focus({ preventScroll: true });
      const tr = el.closest('tr[data-row]');
      if (tr) flashRow(tr.dataset.row, true); else el.scrollIntoView({ block: 'center' });
      return;
    }
    const uid = filaCambiada(antes, despues);
    if (uid && $(`tr[data-row="${uid}"]`, body)) flashRow(uid, true);
    else if (otraVista) window.scrollTo({ top: 0 });
  }
  /* La primera fila que aparece o cambia entre dos fotos, empezando por la lista de la vista abierta. */
  function filaCambiada(antes, despues) {
    const a = JSON.parse(antes), b = JSON.parse(despues);
    const listas = ['partidas'].concat(COSTOS, ['entregables']);
    const orden = listas.includes(state.tab) ? [state.tab].concat(listas.filter((k) => k !== state.tab)) : listas;
    for (const k of orden) {
      const previo = new Map((a[k] || []).map((x) => [x.uid, JSON.stringify(x)]));
      const it = (b[k] || []).find((x) => previo.get(x.uid) !== JSON.stringify(x));
      if (it) return it.uid;
    }
    return null;
  }
  function pintarHistorial() {
    const u = $('#ed-deshacer'), r = $('#ed-rehacer');
    if (!u || !r) return;
    const n = hist.undo.length, m = hist.redo.length;
    u.setAttribute('aria-disabled', n ? 'false' : 'true');
    r.setAttribute('aria-disabled', m ? 'false' : 'true');
    u.dataset.tip = `<b>Deshacer</b>${n ? `Vuelve atrás el último cambio${n > 1 ? ` (hay ${n})` : ''}` : 'Nada que deshacer todavía'}<div class="tt-hint">Ctrl+Z</div>`;
    r.dataset.tip = `<b>Rehacer</b>${m ? `Vuelve a hacer lo deshecho${m > 1 ? ` (hay ${m})` : ''}` : 'Nada que rehacer'}<div class="tt-hint">Ctrl+Y</div>`;
  }
  /* Ctrl+Z deshace y Ctrl+Y (o Ctrl+Shift+Z) rehace en todo el editor, también dentro de un campo del
     proyecto: así el campo y el proyecto no llevan historiales distintos. Los demás campos (buscadores,
     el N° de requerimiento a medio escribir, los diálogos) conservan el deshacer del navegador. */
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || !state.project) return;
    const k = (e.key || '').toLowerCase();
    const rehacer = k === 'y' || (k === 'z' && e.shiftKey);
    if (k !== 'z' && !rehacer) return;
    if ($('#modal').open || (P && pop.contains(e.target))) return;
    const t = e.target;
    const campo = t.closest && t.closest('input, textarea, select, [contenteditable="true"]');
    if (campo && !(app.contains(campo) && (campo.dataset.f || campo.dataset.list || campo.dataset.cat !== undefined))) return;
    e.preventDefault();
    if (rehacer) rehacerCambio(); else deshacerCambio();
  });
  /* Ctrl+C copia las filas seleccionadas y Ctrl+V pega lo copiado (2026-11-26), solo en una tabla de
     costos y fuera de un campo de texto: ahí siguen copiando y pegando texto como siempre. Una casilla
     de selección cuenta como fuera de un campo. */
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing || !state.project || !DETALLE[state.tab]) return;
    const k = (e.key || '').toLowerCase();
    if (k !== 'c' && k !== 'v') return;
    if ($('#modal').open || (P && pop.contains(e.target))) return;
    const t = e.target;
    const campo = t.closest && t.closest('input:not([type="checkbox"]), textarea, select, [contenteditable="true"]');
    if (campo) return;
    if (k === 'c') {
      const sel = state.sel[state.tab];
      if (!sel || !sel.size || String(window.getSelection ? window.getSelection() : '').trim()) return;
      e.preventDefault();
      copiarCostos(state.tab, [...sel]);
    } else {
      if (!leerCopiados()) return;
      e.preventDefault();
      pegarCopiados();
    }
  });

  // ---------------------------------------------------------------------------
  //  Cálculo
  // ---------------------------------------------------------------------------
  function recalc() {
    const r = computeProject(state.project);
    state.result = r;
    state.lineIdx = new Map();
    Object.values(r.lines).forEach((arr) => arr.forEach((l) => state.lineIdx.set(l.uid, l)));
    // Incluye la partida base (PB): los costos se asocian a ella como a cualquier partida
    state.partIdx = new Map((r.base ? [r.base] : []).concat(r.partidas).map((p) => [p.uid, p]));
    return r;
  }
  /* Código de una partida del proyecto abierto: PB la partida base, P1, P2… las demás */
  const codP = (uid) => (state.partIdx.get(uid) || {}).code || '';
  const cotizables = (p) => p.partidas.filter((pt) => !pt.base);
  /* Los gastos generales e imprevistos que se aplican, en palabras ('' si ninguno). Van en el precio de cada partida
     (ggimp de js/calc.js) y no en su utilidad: sin escribirlos, costo + utilidad no daba el precio (observación del
     equipo, 2026-11-02). */
  const nombreGGImp = (par) => [S.pctGG(par) > 0 && 'gastos generales', S.pctImp(par) > 0 && 'imprevistos'].filter(Boolean).join(' e ');
  const lineaGGImp = (uid, par) => (nombreGGImp(par) ? `+ <span data-c="P:${uid}:ggimp" data-fmt="clp"></span> de ${nombreGGImp(par)}` : '');
  function resolve(key) {
    const r = state.result;
    const [t, a, b, c] = key.split(':');
    if (t === 'T') return r.totals[a];
    if (t === 'K') return r.kpis[a];
    if (t === 'P') {
      const p = state.partIdx.get(a);
      if (!p) return null;
      if (b === 'margen') return p.precio ? p.utilidad / p.precio : null;
      return p[b];
    }
    if (t === 'L') { const l = state.lineIdx.get(b); return l ? l[c] : null; }
    // F:<lista>:<campo>: suma de las filas que se ven con el filtro y el buscador de esa tabla
    if (t === 'F') return visibles(a).reduce((s, it) => { const l = state.lineIdx.get(it.uid); return s + (l ? num(l[b]) : 0); }, 0);
    return null;
  }
  function updateCalc() {
    const r = state.result;
    // Solo lo que cambió: escribir una celda igual invalida igual el diseño de toda la tabla
    $$('[data-c]', app).forEach((el) => texto(el, fmt(resolve(el.dataset.c), el.dataset.fmt)));
    const lvl = new Map();
    const msgs = new Map();
    r.warnings.forEach((w) => {
      if (!w.uid) return;
      if (w.level === 'error' || !lvl.has(w.uid)) lvl.set(w.uid, w.level);
      msgs.set(w.uid, (msgs.get(w.uid) ? msgs.get(w.uid) + '\n' : '') + w.msg);
    });
    $$('tr[data-row]', app).forEach((tr) => {
      const l = lvl.get(tr.dataset.row);
      tr.classList.toggle('has-error', l === 'error');
      tr.classList.toggle('has-warn', l === 'warn');
      const m = msgs.get(tr.dataset.row);
      if (m) { if (tr.title !== m) tr.title = m; } else if (tr.hasAttribute('title')) tr.removeAttribute('title');
    });
    // Conteo de ítems por tipo de costo (subpestañas del paso 3)
    $$('[data-count]', app).forEach((el) => {
      const k = el.dataset.count;
      texto(el, String(state.project[k].length));
      el.classList.toggle('err', r.warnings.some((w) => w.tab === k && w.level === 'error'));
    });
    // Ayuda emergente con el cálculo de cada subtotal
    $$('[data-formula]', app).forEach((el) => { const t = formulaLinea(el.dataset.formula); if (el.dataset.tip !== t) el.dataset.tip = t; });
    renderLectura();
    updateTabs();
    updateHeader();
    refreshFicha();
    refreshResumen();
    pintarFalta();
    pintarSigue();
  }

  // ---------------------------------------------------------------------------
  //  Navegación
  // ---------------------------------------------------------------------------
  function route() {
    if (saveTimer) saveNow();
    if (QC()) QC().alAbrir();   // al salir del proyecto se saca la marca de «está editando»
    // Al salir de un presupuesto, su Excel de la carpeta de la oferta se pone al día de inmediato
    if (state.project && ofertaActiva()) QO().guardarPendientes();
    closePop();
    // Un diálogo abierto en otra página se cierra al navegar (Atrás del navegador, un enlace): no queda
    // «Nuevo proyecto» encima de otro proyecto. El que una acción abre justo después de navegar ya
    // tiene la ruta nueva y sigue abierto.
    const dlg = $('#modal');
    if (dlg.open && dlg.dataset.ruta !== location.hash) dlg.close('');
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    let where = 'lista';
    state.buscando = null;
    if (parts[0] !== 'req' && parts[0] !== 'tag' && parts[0] !== 'oportunidad') state.avisoLista = null;
    if (parts[0] === 'oportunidad' && parts[1]) {
      // Desde el tablero «Oportunidades» (js/oportunidad.js). La primera vez trae los datos de la licitación:
      // se guardan en esta pestaña y la dirección queda corta, #/oportunidad/<código>, que es la que el
      // Portal recuerda y la que vuelve con «Atrás»
      const llegada = QOp() && QOp().leer(parts[1]);
      if (llegada) { guardarOportunidad(llegada); location.replace(`#/oportunidad/${encodeURIComponent(llegada.codigo)}`); return; }
      if (rutaOportunidad(parts[1])) return;
    } else if (parts[0] === 'p' && parts[1]) {
      const p = S.get(parts[1]);
      // Un proyecto del equipo que este navegador todavía no tiene (el Seguimiento abierto desde el Portal
      // o el Recorrido por un colega): llega con la primera vuelta de la carpeta compartida. Antes el
      // enlace se perdía en la lista; ahora se espera esa vuelta y se abre (2026-10-25).
      if (!p && esperandoCarpeta()) { renderBuscando(parts[1]); return; }
      if (!p) { toast('No se encontró el proyecto.', true); location.hash = '#/'; return; }
      if (p.eliminado) { toast('Ese proyecto está en la papelera. Restáuralo para editarlo.', true); location.hash = '#/papelera'; return; }
      // La Carta Gantt es una herramienta aparte desde el 2026-10-20 (gantt/): los enlaces antiguos llevan ahí
      if (parts[2] === 'gantt') { location.replace(`gantt/#/proyecto/${encodeURIComponent(p.uid)}`); return; }
      where = 'proyecto';
      openProject(p, parts[2]);
    } else if (parts[0] === 'guia') {
      where = 'guia';
      state.project = null;
      renderGuide();
    } else if ((parts[0] === 'req' || parts[0] === 'tag') && parts[1]) {
      // Enlace desde otra herramienta (Sistema QUEMPIN, tablero de Análisis Financiero): abre el proyecto
      // de ese N° de requerimiento o TAG donde está lo que sigue; si no está aquí, la lista lo busca
      const tipo = parts[0], clave = decodeURIComponent(parts[1]);
      const ps = proyectosPor(tipo, clave);
      const codigos = new Set(ps.map((x) => x.codigo));
      if (ps.length && codigos.size === 1) { location.replace(`#/p/${ps[0].uid}/${destinoDe(ps[0])}`); return; }
      state.project = null;
      state.list.q = clave;
      state.avisoLista = { tipo, clave, n: ps.length };
      renderList();
      // «Formular» desde el Portal (#/req/N/crear): sin proyecto de ese N°, abre directo el diálogo de nuevo proyecto
      if (tipo === 'req' && parts[2] === 'crear' && !ps.length && /^\d{1,6}$/.test(clave)) {
        history.replaceState(null, '', `#/req/${encodeURIComponent(clave)}`);
        (async () => {
          // Recién abierto el Formulador, la carpeta del equipo puede no estar conectada todavía: se espera un momento
          // antes de pedirla (si no, «Formular →» mostraba «Conecta la biblioteca del equipo» a quien ya la tenía)
          for (let i = 0; i < 20 && QI(); i++) {
            const e = await QI().estado().catch(() => ({}));
            if (e.conectada) break;
            await new Promise((r) => setTimeout(r, 250));
          }
          if (await exigirCarpeta()) await crearProyectoLocal({ numero: clave });
        })();
      }
    } else if (parts[0] === 'papelera') {
      state.project = null;
      renderPapelera();
    } else {
      state.project = null;
      renderList();
    }
    renderModnav(where);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ¿La primera vuelta de la carpeta compartida todavía no termina? Mientras tanto un proyecto del equipo
     puede no estar aquí. Sin carpeta, sin permiso o con error no hay nada que esperar. */
  function esperandoCarpeta() {
    if (!compartiendo()) return false;
    const i = QC().info();
    return !i.ultima && !i.sinCarpeta && !i.sinPermiso && !i.error;
  }
  function renderBuscando(uid) {
    state.project = null;
    state.buscando = uid;
    document.title = 'Buscando el proyecto — Formulación QUEMPIN';
    app.innerHTML = `<div class="viz-container page">
      <div class="panel buscando" role="status" aria-live="polite">
        <span class="buscando-punto" aria-hidden="true"></span>
        <div>
          <strong>Buscando el proyecto en la carpeta del equipo…</strong>
          <p class="muted">Todavía no está en este navegador: llega con la sincronización, en unos segundos.</p>
          <a class="back" href="#/">← Ver la lista de proyectos</a>
        </div>
      </div>
    </div>`;
    renderModnav('lista');
  }

  function renderModnav(where) {
    const p = state.project;
    $('#modnav').innerHTML = `
      <a class="viz-modnav-tab ${where === 'lista' ? 'is-active' : ''}" href="#/" ${where === 'lista' ? 'aria-current="page"' : ''}>Proyectos</a>
      ${p ? `<a class="viz-modnav-tab is-active" id="modnav-proj" href="#/p/${p.uid}/${state.tab}" aria-current="page"><span></span></a>` : ''}
      <a class="viz-modnav-tab ${where === 'guia' ? 'is-active' : ''}" href="#/guia" ${where === 'guia' ? 'aria-current="page"' : ''}>Guía de uso</a>`;
    const sub = $('#hdr-sub');
    if (where === 'guia' || where === 'lista') sub.textContent = SUBTITULO;
    if (p) updateHeader();
  }

  function goProject(p, tab) { location.hash = `#/p/${p.uid}/${tab || 'ficha'}`; }
  // Sin subtítulo bajo el nombre de la herramienta (2026-11-05: interfaz limpia)
  const SUBTITULO = '';

  // ---------------------------------------------------------------------------
  //  LISTADO DE PROYECTOS
  // ---------------------------------------------------------------------------
  /* «Mis proyectos» en la lista (2026-10-16): elegido, se recuerda en este navegador */
  function misProyectosGuardado() { try { return localStorage.getItem('quempin_fp_mis_proyectos') === '1'; } catch (e) { return false; } }
  function guardarMisProyectos(si) { try { localStorage.setItem('quempin_fp_mis_proyectos', si ? '1' : '0'); } catch (e) { /* solo esta vez */ } }
  const respDe = (p) => String((p && p.responsable) || '').trim();
  /* ¿Pasa el filtro de responsable? '@yo' = el usuario, '@sin' = sin responsable, o unas iniciales */
  function pasaResponsable(p, f) {
    if (!f) return true;
    if (f === '@sin') return !respDe(p);
    const quien = f === '@yo' ? yo() : f;
    return QU() ? QU().mismo(respDe(p), quien) : respDe(p) === quien;
  }
  const nombreFiltroResp = (f) => (f === '@yo' ? `Mis proyectos (${yo()})` : f === '@sin' ? 'Sin responsable' : f);

  /* El selector de responsable de la lista: todos, «Mis proyectos», el equipo y los de antes, con
     cuántos proyectos tiene cada uno */
  function opcionesResponsable(all, L) {
    const u = yo();
    const equipo = QU() ? QU().LISTA : [];
    const deAntes = Array.from(new Set(all.map(respDe).filter((r) => r && !equipo.includes(r.toUpperCase())))).sort((a, b) => a.localeCompare(b, 'es'));
    const n = (f) => all.filter((p) => pasaResponsable(p, f)).length;
    if (L.resp === '@yo' && !u) L.resp = '';
    if (L.resp && L.resp !== '@yo' && L.resp !== '@sin' && !equipo.includes(L.resp) && !deAntes.includes(L.resp)) L.resp = '';
    const op = (v, t) => `<option value="${esc(v)}" ${L.resp === v ? 'selected' : ''}>${esc(t)}</option>`;
    const sin = n('@sin');
    return op('', 'Todos los responsables') + (u ? op('@yo', `Mis proyectos (${u}) · ${n('@yo')}`) : '') +
      equipo.filter((r) => r !== u).map((r) => op(r, `${r} · ${n(r)}`)).join('') +
      deAntes.map((r) => op(r, `${r} · ${n(r)}`)).join('') + (sin ? op('@sin', `Sin responsable · ${sin}`) : '');
  }

  function renderList() {
    const todos = S.all();
    const all = todos.length ? delAnio() : todos;
    document.title = 'Proyectos — Formulación QUEMPIN';
    const L = state.list;
    const opcionesResp = opcionesResponsable(all, L);
    const meses = Array.from(new Set(all.map(mesIngreso).filter(Boolean))).sort().reverse();
    if (L.mes && !meses.includes(L.mes)) L.mes = '';
    app.innerHTML = `<div class="viz-container page">
      <div class="page-head">
        <div>
          <h2>Proyectos${todos.length ? ' ' + info('Ábrelo para seguir donde quedó: bajo su estado dice qué sigue.') : ''}</h2>
          ${todos.length ? '' : '<p>Aquí se crean los proyectos de QUEMPIN y se siguen de la formulación a la ejecución.</p>'}
          <p class="compartida-linea" id="compartida-linea" hidden></p>
        </div>
        ${todos.length ? `<div class="actions">
          <button class="btn btn-primario" data-act="nuevo">${ICON.plus}Nuevo proyecto</button>
          <button class="btn" data-act="importar">${ICON.upload}Importar</button>
          <button class="btn" data-menu="list-more" aria-haspopup="menu" aria-expanded="false" aria-label="Más acciones">${ICON.more}Más${ICON.caret}</button>
        </div>` : ''}
      </div>
      ${avisoEnlace()}
      <div id="compartida"></div>
      <div id="pendientes">${pend.html}</div>
      ${todos.length ? `
        <div class="kpis" id="list-kpis"></div>
        <div class="viz-filterbar">
          <div class="viz-filtergrid">
            <div class="viz-field span-4"><label for="list-search">Buscar</label>
              <input type="search" id="list-search" class="${L.q ? 'is-set' : ''}" placeholder="Código, título, cliente, categoría, tipo, ubicación o responsable" value="${esc(L.q)}" autocomplete="off"></div>
            <div class="viz-field span-2"><label for="list-tipo">Tipo</label>
              <select id="list-tipo" class="${L.tipo ? 'is-set' : ''}">
                <option value="">Todos los tipos</option>
                ${S.TIPOS_PROYECTO.concat('—').map((x) => `<option value="${esc(x)}" ${L.tipo === x ? 'selected' : ''}>${x === '—' ? 'Sin definir' : esc(x)}</option>`).join('')}
              </select></div>
            <div class="viz-field span-3"><label for="list-mes">Ingresados en</label>
              <select id="list-mes" class="${L.mes ? 'is-set' : ''}">
                <option value="">Todos los meses</option>
                ${meses.map((m) => `<option value="${m}" ${L.mes === m ? 'selected' : ''}>${esc(nombreMes(m))}</option>`).join('')}
              </select></div>
            <div class="viz-field span-3"><label for="list-resp">Responsable</label>
              <select id="list-resp" class="${L.resp ? 'is-set' : ''}">${opcionesResp}</select></div>
          </div>
          <div class="filtro-estados" id="list-cartera" role="group" aria-label="Filtrar por estado"></div>
          <div class="viz-filterfoot" id="list-foot"></div>
        </div>
        <div class="tabla-contenedor">
          <table class="tbl tbl-apilable tbl-lista" id="list-table">
            <thead id="list-head"></thead>
            <tbody id="list-body"></tbody>
          </table>
        </div>` : emptyHub()}
    </div>`;
    if (todos.length) refreshList();
    pintarCompartida();
    pintarPendientes();
  }

  function emptyHub() {
    const card = (icon, titulo, desc, btn) => `<article class="hub-card">
      <div class="hub-card-cabecera"><div class="icon" aria-hidden="true">${icon}</div><h3>${titulo}</h3></div>
      <p class="desc">${desc}</p>${btn}</article>`;
    return `<div class="hub-grid">
      ${card(ICON.plus, 'Nuevo proyecto', 'Parte de cero con los parámetros habituales de QUEMPIN (IVA, tarifas y metas).', `<button class="btn btn-primario" data-act="nuevo">Crear proyecto →</button>`)}
      ${card(ICON.sparkle, 'Proyecto de ejemplo', 'Tres partidas de medidores de gas natural con los datos del Excel original, para ver cómo funciona.', `<button class="btn" data-act="ejemplo">Cargar ejemplo</button>`)}
      ${card(ICON.upload, 'Importar archivo', 'Un proyecto exportado desde aquí (.xlsx o .json) o un Excel de formulación antiguo (.xlsm).', `<button class="btn" data-act="importar">Importar archivo</button>`)}
    </div>
    ${QF() ? `<section class="section">
      <div class="section-head"><h3 class="seccion-titulo">Cómo avanza un proyecto</h3><a href="#/guia">Guía de uso</a></div>
      <p class="pasos-mini-intro">Seis etapas, cada una en su herramienta. El Formulador te acompaña en todas: al abrir un proyecto, la línea «Recorrido de la oferta» dice en qué etapa va; al desplegarla se ven las seis y qué sigue.</p>
      <ol class="pasos-mini seis">${QF().ETAPAS.map((e) => `<li class="${e.id === 'formulacion' || e.id === 'oferta' ? 'aqui' : ''}"><b>${esc(e.titulo)}</b><span class="pm-donde">${esc(e.donde)}</span><span>${esc(e.id === 'formulacion' ? 'Costos, precio y evaluación en 5 pasos: datos, partidas, costos, utilidad y precio, y evaluación.' : e.hace)}</span></li>`).join('')}</ol>
    </section>` : ''}`;
  }

  function listFiltered() {
    const L = state.list;
    const q = norm(L.q.trim());
    return delAnio()
      .filter((p) => !L.estado || p.estado === L.estado)
      .filter((p) => pasaResponsable(p, L.resp))
      .filter((p) => !L.mes || mesIngreso(p) === L.mes)
      .filter((p) => !L.tipo || (S.tipoProyectoDe(p) || '—') === L.tipo)
      .filter((p) => !q || norm([p.codigo, p.titulo, p.cliente, p.idLicitacion, S.categoriaDe(p), S.tipoProyectoDe(p), p.responsable, p.ubicacion, QH() ? QH().reqDe(p) : '', (vinculoAF(p) || {}).tag].join(' ')).includes(q));
  }
  /* Proyectos de un N° de requerimiento o de un TAG del Análisis Financiero, del más nuevo al más viejo
     (versión más alta y, a igual versión, el último modificado). */
  function proyectosPor(tipo, clave) {
    const k = String(clave || '').trim();
    return S.all().filter((p) => (tipo === 'req' ? (QH() && QH().reqDe(p)) === k : ((vinculoAF(p) || {}).tag || '') === k.toUpperCase()))
      .sort((a, b) => (parseInt(b.version, 10) || 0) - (parseInt(a.version, 10) || 0) || String(b.modificado || '').localeCompare(String(a.modificado || '')));
  }
  /* Aviso de la lista cuando se llegó desde otra herramienta: cuántos proyectos hay con esa clave, o
     cómo crear el de ese requerimiento si no hay ninguno. */
  function avisoEnlace() {
    const a = state.avisoLista;
    if (!a) return '';
    if (a.tipo === 'oportunidad') return avisoOportunidad(a);
    const que = a.tipo === 'req' ? `el N° de requerimiento <b>${esc(a.clave)}</b>` : `el proyecto <b>${esc(a.clave)}</b> del Análisis Financiero`;
    if (a.n > 1) return `<div class="nota" role="status"><span>Llegaste desde otra herramienta: hay ${a.n} proyectos con ${que}. Elige cuál abrir.</span><span class="actions"><button type="button" class="btn btn-ghost btn-sm" data-act="limpiar-filtros">Ver todos</button></span></div>`;
    const crear = a.tipo === 'req' ? `<button type="button" class="btn btn-primario btn-sm" data-act="nuevo" data-buscar="${esc(a.clave)}">${ICON.plus}Crear el proyecto del N° ${esc(a.clave)}</button>` : '';
    return `<div class="nota" role="status"><span>Llegaste desde otra herramienta, pero en este navegador todavía no hay un proyecto con ${que}.${compartiendo() ? ' Si lo formuló un colega, aparece cuando llegue de la carpeta del equipo.' : ''}</span><span class="actions">${crear}<button type="button" class="btn btn-ghost btn-sm" data-act="limpiar-filtros">Ver todos</button></span></div>`;
  }

  /* Con el botón del mouse apretado sobre la tabla, la lista no se redibuja: si la fila cambia entre
     apretar y soltar, el navegador no da el clic y abrir un proyecto pedía dos clics (2026-11-13).
     Lo que llegue en ese momento (cambios de la carpeta del equipo) se pinta justo después del clic. */
  let listaApretada = false, listaPendiente = false;
  document.addEventListener('pointerdown', (e) => {
    listaApretada = e.button === 0 && !!(e.target.closest && e.target.closest('#list-body'));
  }, true);
  const soltarLista = () => {
    if (!listaApretada) return;
    setTimeout(() => {   // después del clic, que ya pudo abrir el proyecto
      listaApretada = false;
      if (!listaPendiente) return;
      listaPendiente = false;
      if (!state.project && $('#list-body')) refreshList();
    }, 0);
  };
  // El Portal cambió el año: la lista se vuelve a dibujar (los meses y los responsables también son los de ese año)
  QAn.alCambiar(() => { if (!state.project && $('#list-body')) renderList(); });
  document.addEventListener('pointerup', soltarLista, true);
  document.addEventListener('pointercancel', soltarLista, true);
  window.addEventListener('blur', soltarLista);   // soltado fuera de la ventana

  function refreshList() {
    if (listaApretada) { listaPendiente = true; return; }
    QAn.nota(QAn.filtrar(S.all(), anioDe).fuera, 'proyecto', 'proyectos', $('#list-kpis'));
    const list = listFiltered();
    const rs = new Map(list.map((p) => [p.uid, computeProject(p)]));
    renderListKpis(list, rs);
    renderCartera(list, rs);
    renderListFoot(list.length);
    renderListHead();
    renderListBody(list, rs);
  }

  const kpiTop = (label, value, sub, cls, tipText) => `<div class="kpi-card ${cls || ''}">
    <div class="kpi-label">${label}${tipText ? info(tipText) : ''}</div>
    <div class="kpi-value">${value}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;

  function renderListKpis(list, rs) {
    const el = $('#list-kpis');
    if (!el) return;
    const par = S.getConfig().parametros;
    const mObj = num(par.margenObjetivo) / 100, mMin = num(par.margenMinimo) / 100;
    const precio = (p) => rs.get(p.uid).totals.precioNeto;
    const enCurso = list.filter((p) => EN_CURSO.includes(p.estado));
    const adj = list.filter((p) => GANADAS.includes(p.estado));
    const perd = list.filter((p) => p.estado === 'Perdida');
    // El margen ponderado suma montos: con proyectos en varias monedas se calcula con los en pesos
    const todosVivos = list.filter((p) => p.estado !== 'Perdida' && p.estado !== 'Descartada');
    const variasMonedas = new Set(todosVivos.map(monedaDe)).size > 1;
    const vivos = variasMonedas ? todosVivos.filter((p) => monedaDe(p) === 'CLP') : todosVivos;
    const pn = vivos.reduce((a, p) => a + precio(p), 0);
    const ut = vivos.reduce((a, p) => a + rs.get(p.uid).totals.utilidad, 0);
    const margen = pn > 0 ? ut / pn : null;
    const semM = margen === null ? '' : margen >= mObj ? 'sem-ok' : margen >= mMin ? 'sem-warn' : 'sem-bad';
    const conErr = list.filter((p) => rs.get(p.uid).warnings.some((w) => w.level === 'error')).length;
    const resueltas = adj.length + perd.length;
    const enviadas = enCurso.filter((p) => p.estado === 'Enviada').length;
    el.innerHTML = [
      kpiTop('Ofertas en curso', sumaPorMoneda(enCurso, precio, true), enCurso.length ? `${enCurso.length - enviadas} en formulación · ${plural(enviadas, 'enviada')} · precio neto` : 'Ninguna oferta sin cerrar', 'accent', 'Suma del precio de venta neto (sin IVA) de los proyectos de este Formulador en Borrador o En revisión (en formulación) y Enviada (esperando respuesta). Lo que espera en la Planilla está en «Pendientes del equipo».'),
      kpiTop('Adjudicado', sumaPorMoneda(adj, precio, true), resueltas ? `Tasa de adjudicación ${pct(adj.length / resueltas)} (${adj.length} de ${resueltas} resueltas)` : 'Sin ofertas resueltas aún', '', 'Precio neto de los proyectos adjudicados, en ejecución o ya cerrados. La tasa compara adjudicadas (y cerradas) contra adjudicadas + perdidas.'),
      kpiTop('Margen ponderado', pct(margen), `Objetivo ${pct(mObj)} · mínimo ${pct(mMin)}`, semM, `Utilidad total ÷ precio neto total, sin contar proyectos perdidos ni descartados${variasMonedas ? '; como hay proyectos en otras monedas, solo cuentan los en pesos chilenos' : ''}. Las metas son las predeterminadas de Configuración.`),
      kpiTop('Con errores', String(conErr), conErr ? 'Revísalos antes de exportar' : 'Todos pasan la validación', conErr ? 'sem-bad' : 'sem-ok')
    ].join('');
  }

  /* Filtro por estado: cada estado con su cantidad y su precio neto */
  function renderCartera(list, rs) {
    const el = $('#list-cartera');
    if (!el) return;
    const L = state.list;
    el.innerHTML = `<span class="fe-l">Estado</span>` + S.ESTADOS.map((e) => {
      const ps = list.filter((p) => p.estado === e);
      const v = ps.some((p) => rs.get(p.uid).totals.precioNeto > 0) ? sumaPorMoneda(ps, (p) => Math.max(0, rs.get(p.uid).totals.precioNeto)) : '';
      const on = L.estado === e;
      return `<button type="button" class="viz-chip chip-estado ${on ? 'on' : ''}" data-act="filtro-estado" data-e="${esc(e)}" aria-pressed="${on}" ${ps.length || on ? '' : 'disabled'} title="${esc(ESTADO_INFO[e].desc)}">
          <span class="swatch ${ESTADO_INFO[e].cls}" aria-hidden="true"></span><span class="v">${esc(e)}</span><span class="k">${ps.length}${v ? ` · ${esc(v)}` : ''}</span></button>`;
    }).join('');
  }

  function renderListFoot(n) {
    const el = $('#list-foot');
    if (!el) return;
    const L = state.list;
    const total = delAnio().length;
    const chips = [];
    if (L.q) chips.push(['q', 'Búsqueda', L.q]);
    if (L.estado) chips.push(['estado', 'Estado', L.estado]);
    if (L.resp) chips.push(['resp', 'Responsable', nombreFiltroResp(L.resp)]);
    if (L.mes) chips.push(['mes', 'Ingresados en', nombreMes(L.mes)]);
    if (L.tipo) chips.push(['tipo', 'Tipo', L.tipo === '—' ? 'Sin definir' : L.tipo]);
    el.innerHTML = `<span class="viz-resultcount"><strong>${n}</strong> de ${plural(total, 'proyecto')}${chips.length ? '' : ' · sin filtros'}</span>
      <span class="viz-chips">${chips.map(([k, l, v]) => `<button type="button" class="viz-chip" data-act="quitar-filtro" data-k="${k}" aria-label="Quitar filtro ${esc(l)}"><span class="k">${esc(l)}:</span><span class="v">${esc(v)}</span><span class="x" aria-hidden="true">×</span></button>`).join('')}</span>
      ${chips.length ? '<button type="button" class="viz-clearbtn" data-act="limpiar-filtros">Limpiar filtros</button>' : ''}`;
  }

  /* Sin desplazamiento lateral: en ventanas angostas las columnas con cls se ocultan y su dato
     pasa a una línea de otra celda (.en-linea; ver «Lista de proyectos» en styles.css) */
  const LIST_COLS = [
    { k: 'codigo', l: 'Código' }, { k: 'titulo', l: 'Proyecto' }, { k: null, l: 'Responsable', cls: 'col-resp' },
    { k: 'fecha', l: 'Fecha', cls: 'col-fecha' }, { k: 'estado', l: 'Estado' }, { k: 'precio', l: 'Precio neto', num: true },
    { k: 'margen', l: 'Margen', num: true }, { k: 'rentDH', l: 'Utilidad<span class="th-sub">por día-hombre</span>', num: true, cls: 'col-dh' },
    { k: null, l: 'Alertas', num: true, cls: 'col-alertas' }, { k: null, l: '<span class="visualmente-oculto">Acciones</span>' }
  ];
  function renderListHead() {
    const s = state.list.sort;
    $('#list-head').innerHTML = `<tr>${LIST_COLS.map((c) => c.k
      ? `<th class="ordenable ${c.num ? 'num' : ''} ${c.cls || ''} ${s.k === c.k ? 'es-orden' : ''}" data-sort="${c.k}" tabindex="0" aria-sort="${s.k === c.k ? (s.dir > 0 ? 'ascending' : 'descending') : 'none'}">${c.l}<span class="orden">${s.k === c.k ? (s.dir > 0 ? '▲' : '▼') : '↕'}</span></th>`
      : `<th class="${c.num ? 'num' : ''} ${c.cls || ''}">${c.l}</th>`).join('')}</tr>`;
  }

  function renderListBody(list, rs) {
    const body = $('#list-body');
    if (!body) return;
    const s = state.list.sort;
    const val = (p) => {
      const r = rs.get(p.uid);
      switch (s.k) {
        case 'codigo': return `${p.codigo || ''} ${String(p.version).padStart(3, '0')}`;
        case 'titulo': return p.titulo || '';
        case 'fecha': return p.fecha || '';
        case 'estado': return S.ESTADOS.indexOf(p.estado);
        case 'precio': return r.totals.precioNeto;
        case 'margen': return ok(r.kpis.margen) ? r.kpis.margen : -Infinity;
        case 'rentDH': return ok(r.kpis.rentDH) ? r.kpis.rentDH : -Infinity;
        default: return String(p.modificado || '');
      }
    };
    const sorted = list.slice().sort((a, b) => {
      const va = val(a), vb = val(b);
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es', { numeric: true });
      return c * s.dir;
    });
    if (!sorted.length) { body.innerHTML = `<tr class="empty-row"><td colspan="${LIST_COLS.length}">No hay proyectos que coincidan con los filtros. <button type="button" class="link-btn" data-act="limpiar-filtros">Limpiar filtros</button></td></tr>`; return; }
    const aqui = soloAqui(sorted);
    body.innerHTML = sorted.map((p) => {
      const r = rs.get(p.uid);
      const nAlert = r.warnings.filter((w) => w.level !== 'info').length;
      const nErr = r.warnings.filter((w) => w.level === 'error').length;
      const s = (recorridoDe(p, r) || {}).siguiente;
      const chipAlertas = nAlert ? `<span class="chip ${nErr ? 'bad' : 'warn'}" title="${plural(nAlert, 'alerta')}">${nErr ? '✖' : '▲'} ${nAlert}</span>` : '';
      return `<tr class="clickable" data-open="${p.uid}" data-destino="${destinoDe(p, r)}" tabindex="0" title="Ctrl+clic: abrir en otra pestaña" aria-label="Abrir ${esc(p.codigo)} ${esc(p.titulo || 'Sin título')}${s ? `. ${esc(s.corto)}` : ''}">
        <td class="nowrap code"><span class="code-badge" title="${esc(p.codigo || '')}">${esc(p.codigo || '—')}</span><span class="ver">v${esc(p.version)}</span>${chipAlertas ? `<div class="en-linea l2">${chipAlertas}</div>` : ''}</td>
        <td class="col-titulo"><div class="proj-title">${esc(p.titulo || 'Sin título')}</div><div class="proj-sub">${esc([S.tipoProyectoDe(p), S.categoriaDe(p), p.cliente, p.ubicacion].filter(Boolean).join(' · ') || '—')}</div>
          <div class="proj-sub en-linea l1">${esc(p.responsable ? `Responsable: ${p.responsable}` : 'Sin responsable')}<span class="en-linea l2"> · ${esc(fechaCorta(p.fecha))}</span></div>${carpetaCorta(p)}${aqui.has(p.uid) ? '<span class="chip warn solo-aqui" title="No está en la carpeta del equipo">Solo en este navegador</span>' : ''}</td>
        <td class="col-resp" data-label="Responsable">${esc(p.responsable || '—')}</td>
        <td class="nowrap col-fecha" data-label="Fecha">${esc(fechaCorta(p.fecha))}</td>
        <td data-label="Estado"><span class="estado" data-e="${esc(p.estado)}">${esc(p.estado)}</span>${s ? `<span class="sigue-corto ${s.espera ? 'espera' : s.fin ? 'fin' : ''}" title="${esc(s.texto)}">${s.espera || s.fin ? '' : '→ '}${esc(s.corto)}</span>` : ''}${chipPlazo(p)}</td>
        <td class="num" data-label="Precio neto"><b>${dinero(r.totals.precioNeto, monedaDe(p))}</b></td>
        <td class="num" data-label="Margen"><span class="dot ${r.status.margen}" aria-hidden="true"></span>${pct(r.kpis.margen)}${ok(r.kpis.rentDH) ? `<div class="sub-celda en-linea l1" title="Utilidad por día-hombre">${dinero(r.kpis.rentDH, monedaDe(p))} por día-hombre</div>` : ''}</td>
        <td class="num col-dh" data-label="Utilidad por día-hombre">${dinero(r.kpis.rentDH, monedaDe(p))}</td>
        <td class="num col-alertas" data-label="Alertas">${chipAlertas || '<span class="muted">0</span>'}</td>
        <td class="cell-actions"><button type="button" class="icon-btn" data-menu="proj" data-id="${p.uid}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${esc(p.codigo)}">${ICON.more}</button></td>
      </tr>`;
    }).join('');
  }

  // ---------------------------------------------------------------------------
  //  EDITOR
  // ---------------------------------------------------------------------------
  function openProject(p, tab) {
    const valid = TABS.some((t) => t.id === tab);
    if (!state.project || state.project.uid !== p.uid) {
      state.filtro = { materiales: '', equipos: '', manoObra: '', otros: '' };
      state.buscar = { materiales: '', equipos: '', manoObra: '', otros: '' };
      state.orden = { materiales: '', equipos: '', manoObra: '', otros: '' };
      state.sel = { materiales: new Set(), equipos: new Set(), manoObra: new Set(), otros: new Set() };
      state.selAncla = null;
      state.apuOpen = new Set();
      state.utilUndo = null;
    }
    // La base para juntar cambios simultáneos: el proyecto como llega (guardado). Al cambiar solo de
    // pestaña es el mismo objeto, quizás con cambios sin guardar, y la base no se toca.
    const otro = state.project !== p;
    state.project = p;
    if (otro || !state.base) anotarBase();
    state.tab = valid ? tab : 'ficha';
    if (QC()) QC().alAbrir();   // la marca de «está editando» se pone al día
    // Al volver al mismo proyecto sin cambios de otros, el historial sigue
    if (hist.uid !== p.uid || fotoProyecto(p) !== hist.actual) iniciarHistorial(p);
    recalc();
    renderEditor();
  }

  function renderEditor() {
    const p = state.project;
    app.innerHTML = `<div class="viz-container">
        <div class="editor-head">
          <div class="editor-title">
            <h2 id="ed-title"></h2>
            <div class="meta" id="ed-meta"></div>
            <!-- En el bloque del título (2026-10-16): era una franja propia de 38 px más sus márgenes -->
            <div id="ed-recorrido"></div>
          </div>
          <div class="editor-actions">
            <div class="actions">
              <button type="button" class="btn" id="ed-deshacer" data-act="deshacer" aria-label="Deshacer (Ctrl+Z)" aria-keyshortcuts="Control+Z">${ICON.deshacer}</button>
              <button type="button" class="btn" id="ed-rehacer" data-act="rehacer" aria-label="Rehacer (Ctrl+Y)" aria-keyshortcuts="Control+Y">${ICON.rehacer}</button>
              <button class="btn" id="ed-excel" data-act="exp-xlsx" data-id="${p.uid}" aria-label="Exportar Excel">${ICON.download}<span class="bt-t">Exportar Excel</span></button>
              <button class="btn" data-menu="editor-more" data-id="${p.uid}" aria-haspopup="menu" aria-expanded="false" aria-label="Más acciones del proyecto">${ICON.more}</button>
            </div>
            <span class="en-vivo ${textoGuardado()[1]}" id="save-state" title="${esc(textoGuardado()[0])}">${esc(textoGuardado()[0])}</span>
          </div>
        </div>
        <div id="ed-estado"></div>
        <div id="ed-compartida"></div>
        <div id="ed-oferta"></div>
      </div>
      <div class="barra-pestanas">
        <div class="viz-container barra-pestanas-interior">
          <nav class="pasos-bar" aria-label="Pasos para formular el proyecto" id="tabs"></nav>
          <div class="lectura" id="lectura"></div>
        </div>
      </div>
      <div class="viz-container page" id="tab-body"></div>`;
    renderTab();
    pintarEditorCompartida();
    pintarEditorOferta();
    pintarHistorial();
    if (!pend.t) pintarPendientes();   // la fecha de cierre de la Planilla, para el aviso del encabezado
  }

  /* Carpeta de la oferta donde queda el Excel, con el estado de la copia */
  function metaCarpeta(p, sep) {
    const v = ofertaActiva() ? QO().vinculo(p) : null;
    if (!v) return '';
    const i = QO().info(p);
    const dot = { guardado: 'ok', guardando: 'warn', pendiente: 'warn', error: 'bad', trasladando: 'warn' }[i.estado] || '';
    const tip = textoEstadoOferta(i);
    return `${sep}<button type="button" class="meta-carpeta" data-act="oferta-info" title="${esc(tip)}" aria-label="Carpeta de la oferta: ${esc(v.nombre)}. ${esc(tip)}">${ICON.folder}<span>${esc(v.nombre)}</span>${dot ? `<span class="dot ${dot}" aria-hidden="true"></span>` : ''}</button>`;
  }

  /* Escribe el HTML de un elemento solo si cambió. Lo usan las barras que se repintan en cada tecla
     (updateCalc) y casi nunca cambian: cada escritura obliga al navegador a recalcular el diseño de
     toda la página, y con 1.500 materiales eso era ~0,5 s por tecla (medido el 2026-10-08). */
  function pintar(el, html) {
    if (!el || el._pintado === html) return false;
    el._pintado = html;
    el.innerHTML = html;
    return true;
  }
  function texto(el, valor) {
    if (el && el.textContent !== valor) el.textContent = valor;
  }

  function updateHeader() {
    const p = state.project;
    const t = $('#ed-title');
    if (!p || !t) return;
    texto(t, p.titulo || 'Proyecto sin título');
    t.classList.toggle('sin-titulo', !p.titulo);
    const sep = '<span class="sep" aria-hidden="true">·</span>';
    pintar($('#ed-meta'), `<span class="code-badge" title="${esc(p.codigo || '')}">${esc(p.codigo || 'SIN CÓDIGO')}</span><span>versión ${esc(p.version)}</span>
      <button type="button" class="estado" data-e="${esc(p.estado)}" data-picker="estado" aria-haspopup="listbox" aria-expanded="false" aria-label="Estado: ${esc(p.estado)}. Cambiar el estado">${esc(p.estado)}${svg('<path d="M6 9l6 6 6-6"/>')}</button>${chipPlazo(p)}
      ${S.categoriaDe(p) ? `<span class="m-opc">${sep}<span>${esc(S.categoriaDe(p))}</span></span>` : ''}${p.cliente ? `<span class="m-opc">${sep}<span>${esc(p.cliente)}</span></span>` : ''}${p.responsable ? `<span class="m-opc">${sep}<span>${esc(p.responsable)}</span></span>` : ''}${p.fecha ? `<span class="m-opc">${sep}<span>${esc(fechaCorta(p.fecha))}</span></span>` : ''}${metaCarpeta(p, sep)}`);
    const titulo = `${p.codigo || ''} ${p.titulo || 'Proyecto'} — Formulación QUEMPIN`;
    if (document.title !== titulo) document.title = titulo;
    texto($('#hdr-sub'), SUBTITULO);
    const mn = $('#modnav-proj');
    if (mn) {
      const href = `#/p/${p.uid}/${state.tab}`;
      if (mn.getAttribute('href') !== href) mn.href = href;
      texto(mn.firstElementChild, `${p.codigo || 'Sin código'} v${p.version}`);
    }
  }

  /* Lectura fija junto a los pasos: precio neto y bruto, margen y alertas (el botón de alertas abre la
     lista y cada alerta lleva a la fila que hay que corregir). El bruto, con IVA, desde el 2026-10-27:
     pedido del usuario, para verlo siempre sin ir al paso 4. */
  function renderLectura() {
    const el = $('#lectura');
    if (!el) return;
    const r = state.result;
    const nErr = r.warnings.filter((w) => w.level === 'error').length;
    const nWarn = r.warnings.filter((w) => w.level === 'warn').length;
    const txt = nErr || nWarn ? [nErr ? plural(nErr, 'error', 'errores') : '', nWarn ? plural(nWarn, 'aviso') : ''].filter(Boolean).join(' y ') : 'sin alertas';
    const t = r.totals;
    const par = state.project.parametros;
    const tasa = (v) => `${nf(num(v))} %`;
    const fila = (l, v, cls = '') => `<div class="ld-fila ${cls}"><span>${l}</span><span>${v}</span></div>`;
    // Al pasar el mouse (o con foco) sobre el neto o la utilidad: el desglose completo hasta el bruto
    // (pedido del usuario, 2026-11-10: la barra muestra neto, utilidad y alertas; el resto, en el detalle)
    const detalle = `<div class="lectura-detalle" role="tooltip" id="lectura-detalle">
        ${fila('Materiales', dinero(t.mat))}${fila('Equipos', dinero(t.eq))}${fila('Mano de obra', dinero(t.mo))}${fila('Otros', dinero(t.otros))}
        ${fila('Costo directo', dinero(t.cd), 'sub')}
        ${fila(`Gastos generales${par.aplicaGG === false ? '' : ' ' + tasa(par.gastosGenerales)}`, dinero(t.gg))}
        ${fila(`Imprevistos${par.aplicaImp === false ? '' : ' ' + tasa(par.imprevistos)}`, dinero(t.imp))}
        ${fila('Costo total', dinero(t.costoTotal), 'sub')}
        ${fila('Utilidad', dinero(t.utilidad))}
        ${fila('Precio neto', dinero(t.precioNeto), 'sub')}
        ${fila(`IVA ${tasa(par.iva)}`, dinero(t.iva))}
        ${fila('Precio bruto', dinero(t.precioBruto), 'sub')}
        ${fila(`<span class="dot ${r.status.margen}" aria-hidden="true" style="margin:0 6px 0 0"></span>Margen (utilidad / neto)`, pct(r.kpis.margen), 'ld-ind ld-sep')}
        ${fila('Markup (utilidad / costo)', pct(r.kpis.markup), 'ld-ind')}
      </div>`;
    pintar(el, `
      <div class="lectura-item con-detalle" tabindex="0" aria-describedby="lectura-detalle"><span class="l">Precio neto</span><span class="v">${dinero(t.precioNeto)}</span></div>
      <div class="lectura-item con-detalle" tabindex="0" aria-describedby="lectura-detalle"><span class="l">Utilidad</span><span class="v"><span class="dot ${r.status.margen}" aria-hidden="true" style="margin:0"></span>${dinero(t.utilidad)}</span></div>
      <div class="lectura-item"><span class="l">Alertas</span><button type="button" class="v" data-menu="alertas" aria-haspopup="menu" aria-expanded="false" aria-label="Alertas: ${txt}. Ver y corregir">${nErr ? `<span class="chip bad">✖ ${nErr}</span>` : ''}${nWarn ? `<span class="chip warn">▲ ${nWarn}</span>` : ''}${!nErr && !nWarn ? '<span class="chip ok">✔ 0</span>' : ''}</button></div>${detalle}`);
  }

  /* Estado de cada paso: 'ok' (completo), 'err', 'warn' o 'pend', y qué falta para completarlo.
     Sin argumentos, del proyecto abierto; la lista lo pide para cada proyecto con su cálculo. */
  function estadoPasos(p, r) {
    p = p || state.project;
    r = r || state.result;
    const ws = r.warnings;
    const cuenta = (lvl, tabs) => ws.filter((w) => w.level === lvl && tabs.includes(w.tab)).length;
    const nCostos = COSTOS.reduce((a, k) => a + p[k].length, 0);
    const errTot = ws.filter((w) => w.level === 'error').length;
    return PASOS.map((ps) => {
      let est = 'pend', cant = null, falta = '';
      if (ps.n === 1) {
        est = String(p.titulo || '').trim() ? 'ok' : 'pend';
        if (est !== 'ok') falta = 'Falta el título del proyecto.';
      } else if (ps.n === 2) {
        cant = p.partidas.filter((pt) => !pt.base).length; // la partida base no cuenta: no se cotiza sola
        const e = cuenta('error', ['partidas']);
        est = e ? 'err' : cant ? 'ok' : 'pend';
        falta = !cant ? 'Agrega al menos una partida.' : e ? `${plural(e, 'partida')} con cantidad cero.` : '';
      } else if (ps.n === 3) {
        cant = nCostos;
        const e = cuenta('error', COSTOS);
        est = e ? 'err' : r.totals.cd > 0 ? 'ok' : 'pend';
        falta = e ? `${plural(e, 'costo')} sin partida: no se ${e === 1 ? 'suma' : 'suman'} al precio.` : r.totals.cd > 0 ? '' : 'Agrega los costos de cada partida.';
      } else if (ps.n === 4) {
        const w = cuenta('warn', ['resumen']);
        est = !(r.totals.cd > 0) ? 'pend' : w ? 'warn' : 'ok';
        falta = !(r.totals.cd > 0) ? 'Primero ingresa los costos.' : w ? `${plural(w, 'partida')} sin utilidad o con utilidad negativa.` : '';
      } else {
        est = errTot ? 'err' : r.totals.precioNeto > 0 ? 'ok' : 'pend';
        falta = errTot ? `Corrige ${plural(errTot, 'error', 'errores')} antes de enviar la oferta.` : '';
      }
      return Object.assign({}, ps, { est, cant, falta });
    });
  }

  function updateTabs() {
    const el = $('#tabs');
    if (!el) return;
    const paso = tabInfo(state.tab).paso;
    const EST = { ok: 'completo', err: 'con errores', warn: 'con avisos', pend: 'pendiente' };
    const html = estadoPasos().map((ps) => {
      const on = ps.n === paso;
      const destino = ps.n === 3 ? (COSTOS.includes(state.tab) ? state.tab : state.costoTab) : ps.tabs[0];
      const marca = ps.est === 'ok' ? '✓' : ps.est === 'err' || ps.est === 'warn' ? '!' : ps.n;
      return `<button type="button" class="paso-tab est-${ps.est} ${on ? 'active' : ''}" data-act="tab" data-tab="${destino}" ${on ? 'aria-current="step"' : ''}
          aria-label="Paso ${ps.n}: ${esc(ps.label)}${ps.n === 2 ? ` (${plural(ps.cant, 'partida')})` : ps.n === 3 ? ` (${plural(ps.cant, 'costo')})` : ''}, ${EST[ps.est]}">
          <span class="paso-marca" aria-hidden="true">${marca}</span><span class="paso-l">${esc(ps.label)}</span>${ps.n === 2 || ps.n === 3 ? `<span class="count" aria-hidden="true">${ps.cant}</span>` : ''}
        </button>`;
    }).join('<span class="paso-sep" aria-hidden="true"></span>') + pestanaSeguimiento();
    // Al escribir casi nunca cambia: sin cambios no se toca el DOM ni se mide (medir fuerza el diseño)
    if (!pintar(el, html)) return;
    // En pantallas angostas la barra se desplaza: mantener visible el paso activo
    const act = $('.paso-tab.active', el);
    if (act && el.scrollWidth > el.clientWidth) {
      const l = act.offsetLeft - el.offsetLeft, r = l + act.offsetWidth;
      if (l < el.scrollLeft) el.scrollLeft = l - 12;
      else if (r > el.scrollLeft + el.clientWidth) el.scrollLeft = r - el.clientWidth + 28;
    }
  }

  /* La Carta Gantt dejó el Formulador el 2026-10-20 (pedido del usuario): es una herramienta aparte
     (gantt/index.html), con su propia ventana en el Portal QUEMPIN y sus propios datos. p.gantt, donde se
     guardaba antes, se conserva tal cual (js/store.js) para que ella lo traspase. */

  /* Pestaña «Seguimiento», después de los 5 pasos: lo que sigue con la oferta en las demás herramientas.
     Se marca cuando hay algo que hacer ahí. */
  function pestanaSeguimiento() {
    const on = state.tab === 'seguimiento';
    const rec = recorridoDe(state.project);
    const s = rec && rec.siguiente;
    const e = rec && rec.etapas[rec.actual];
    const atencion = !!s && !!s.accion && s.accion !== 'ir-paso' && s.accion !== 'ir-req';
    return `<span class="paso-sep paso-sep-seg" aria-hidden="true"></span><button type="button" class="paso-tab paso-seg ${on ? 'active' : ''} ${atencion ? 'atencion' : ''}" data-act="tab" data-tab="seguimiento" ${on ? 'aria-current="page"' : ''}
        aria-label="Seguimiento después de formular${e ? `: etapa ${e.n} de 6, ${esc(e.titulo)}` : ''}${atencion ? ', con algo que hacer' : ''}">
        <span class="paso-marca" aria-hidden="true">${ICON.arrow}</span><span class="paso-l">Seguimiento</span>${atencion ? '<span class="paso-aviso" aria-hidden="true"></span>' : ''}
      </button>`;
  }

  /* Encabezado de cada paso: número, título, para qué sirve (una frase) y ayuda desplegable */
  function pasoHead(tab, ayuda, rotulo) {
    const t = tabInfo(tab);
    const titulo = t.paso === 3 ? 'Costos' : tab === 'seguimiento' ? 'Seguimiento del proyecto' : t.label;
    const rotuloPaso = tab === 'seguimiento' ? 'Después de formular' : `Paso ${t.paso} de ${PASOS.length}`;
    const k = 'ayuda-' + tab;
    return `<div class="paso-head">
        <div class="paso-head-txt">
          <h3 class="paso-titulo"><span class="paso-num visualmente-oculto">${rotuloPaso}: </span>${esc(titulo)} ${info(PROPOSITO[tab])}</h3>
        </div>
        ${ayuda ? `<details class="ayuda no-print" data-open-key="${k}" ${state.abiertos.has(k) ? 'open' : ''}>
          <summary>${ICON.help}<span>${rotulo || '¿Cómo se calcula?'}</span></summary>
          <div class="ayuda-body">${ayuda}</div></details>` : ''}
      </div>`;
  }

  /* Pie de cada paso: anterior, lo que falta y siguiente */
  function pasoNav(tab) {
    const i = ORDEN.indexOf(tab);
    const prev = ORDEN[i - 1], next = ORDEN[i + 1];
    const nombre = (id) => (COSTOS.includes(id) ? (COSTOS.includes(tab) ? DETALLE[id].titulo : `Costos · ${DETALLE[id].titulo}`) : tabInfo(id).label);
    // En partidas y costos la acción principal es «Agregar»; en los demás pasos, avanzar
    const principal = !(tab === 'partidas' || COSTOS.includes(tab));
    // Al final del paso 5 la formulación termina: el botón principal es lo que sigue con la oferta
    // (cotizar, enviarla, pasarla a ejecución…) o el seguimiento; en el seguimiento, lo que sigue (pieSigue).
    const sig = tab === 'evaluacion' || tab === 'seguimiento'
      ? `<span class="paso-pie-fin" id="pie-sigue">${pieSigue(siguienteAccion())}</span>`
      : `<button type="button" class="btn ${principal ? 'btn-primario' : 'btn-sig'}" data-act="tab" data-tab="${next}">Siguiente: ${esc(nombre(next))}${ICON.arrow}</button>`;
    return `<nav class="paso-pie no-print" aria-label="Pasos">
        ${prev ? `<button type="button" class="btn btn-ghost" data-act="tab" data-tab="${prev}">← ${esc(nombre(prev))}</button>` : '<span></span>'}
        <span class="paso-falta" id="paso-falta" role="status"></span>
        ${sig}
      </nav>`;
  }
  function pintarFalta() {
    const el = $('#paso-falta');
    if (!el) return;
    const tab = state.tab;
    const ps = estadoPasos()[tabInfo(tab).paso - 1];
    let falta = ps ? ps.falta : '';
    if (COSTOS.includes(tab)) {
      const e = state.result.warnings.filter((w) => w.tab === tab && w.level === 'error').length;
      falta = e ? `${plural(e, 'costo')} sin partida: no se ${e === 1 ? 'suma' : 'suman'} al precio.` : '';
    }
    pintar(el, falta ? `<span class="marca-pop warn" aria-hidden="true"></span>${esc(falta)}` : '');
  }

  /* Subpestañas del paso 3: un tipo de costo a la vez, con su total */
  function costosSubnav() {
    return `<div class="subtabs" role="tablist" aria-label="Tipo de costo">${COSTOS.map((k) => {
      const on = state.tab === k;
      return `<button type="button" role="tab" aria-selected="${on}" class="subtab ${on ? 'active' : ''}" data-act="tab" data-tab="${k}">
          <span class="swatch ${DETALLE[k].cat}" aria-hidden="true"></span><span class="st-t">${DETALLE[k].titulo}</span>
          <span class="count" data-count="${k}"></span><span class="st-v" data-c="T:${DETALLE[k].total}" data-fmt="clp"></span>
        </button>`;
    }).join('')}</div>`;
  }

  function renderTab(focusKey) {
    const body = $('#tab-body');
    if (!body) return;
    closePop();
    const tab = state.tab;
    if (COSTOS.includes(tab)) state.costoTab = tab;
    let html;
    if (state.imprimir) html = viewResumen() + viewEvaluacion();
    else if (tab === 'ficha') html = viewFicha();
    else if (tab === 'partidas') html = viewPartidas();
    else if (tab === 'manoObra') html = viewManoObra();
    else if (DETALLE[tab]) html = viewDetalle(tab);
    else if (tab === 'resumen') html = viewResumen();
    else if (tab === 'seguimiento') html = viewSeguimiento();
    else html = viewEvaluacion();
    body.innerHTML = html + (state.imprimir ? '' : pasoNav(tab));
    history.replaceState(null, '', `#/p/${state.project.uid}/${tab}`);
    updateCalc();
    if (tab === 'ficha') { updateCodigoHint(); pintarRequerimiento(); }
    pintarAvisoEstado();
    if (tab === 'evaluacion' && !state.imprimir) pintarSesgo();
    if (tab === 'seguimiento') { pintarRecorrido(recorridoDe(state.project)); actualizarEstadoAF(state.project, false); pintarHerramientas(); }
    if (focusKey) {
      const el = $(focusKey, body);
      if (el) { el.focus(); if (el.select && el.type !== 'number' && el.tagName === 'INPUT') el.select(); }
    }
  }

  // ---- Controles reutilizables -------------------------------------------------
  const fInput = (path, label, opts) => {
    const o = opts || {};
    const v = getPath(state.project, path);
    const type = o.type || 'text';
    const attrs = type === 'num' ? 'type="number" step="any" inputmode="decimal" data-t="num"' : (type === 'date' ? 'type="date"' : 'type="text"');
    const input = `<input class="input" id="f-${path}" ${attrs} data-f="${path}" value="${esc(v === null || v === undefined ? '' : v)}" ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''}>`;
    const wrapped = o.suffix ? `<div class="input-affix">${input}<span class="affix">${o.suffix}</span></div>`
      : o.prefix ? `<div class="input-affix pre">${input}<span class="affix">${o.prefix}</span></div>` : input;
    // o.hintIcono: la nota va en un «i» junto a la etiqueta (necesita o.hintId)
    const icono = o.hint && o.hintIcono && o.hintId;
    return `<div class="campo ${o.cls || ''}"><label for="f-${path}">${label}${o.opcional ? ' <span class="opc">(opcional)</span>' : ''}${icono ? ' ' + infoDe(o.hintId) : ''}</label>${wrapped}${o.hint ? `<span class="hint${icono ? ' en-icono' : ''}" ${o.hintId ? `id="${o.hintId}"` : ''}>${o.hint}</span>` : ''}</div>`;
  };
  /* Responsable del proyecto (2026-10-16): una de las iniciales del equipo (js/usuario.js). Un texto
     de antes que no está en la lista se conserva como una opción más. */
  function campoResponsable(p) {
    const actual = respDe(p);
    const equipo = QU() ? QU().LISTA : [];
    const elegida = equipo.find((r) => r === actual.toUpperCase()) || actual;
    const opciones = [''].concat(equipo, elegida && !equipo.includes(elegida) ? [elegida] : []);
    const u = yo();
    return `<div class="campo"><label for="f-responsable">Responsable ${infoDe('resp-hint')}</label>
      <select class="input" id="f-responsable" data-f="responsable" aria-describedby="resp-hint">${opciones.map((v) =>
        `<option value="${esc(v)}" ${v === elegida ? 'selected' : ''}>${v ? esc(v) + (v === u ? ' (tú)' : '') : 'Sin responsable'}</option>`).join('')}</select>
      <span class="hint en-icono" id="resp-hint">Parte con el Evaluador de la Planilla o con tu usuario.</span></div>`;
  }
  const rowInput = (list, it, k, label, cls, isNum, extra) =>
    `<input class="ci ${cls || ''} ${isNum ? 'num' : ''}" ${isNum ? 'type="number" step="any" inputmode="decimal" data-t="num"' : 'type="text"'} data-list="${list}" data-uid="${it.uid}" data-k="${k}" value="${esc(it[k] === null || it[k] === undefined ? '' : it[k])}" aria-label="${esc(label)}" ${extra || ''}>`;
  const unitCombo = (inputHtml, label) => `<div class="combo">${inputHtml}<button type="button" class="combo-btn" data-picker="unidad" tabindex="-1" aria-haspopup="listbox" aria-expanded="false" aria-label="Elegir ${esc(label)}">${svg('<path d="M6 9l6 6 6-6"/>')}</button></div>`;
  const rowUnit = (list, it, label) => unitCombo(rowInput(list, it, 'unidad', label, 'w-xs', false, 'autocomplete="off"'), label);
  const btnFila = (list, uid, code) => `<button type="button" class="icon-btn" data-menu="fila" data-list="${list}" data-uid="${uid}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${esc(code)}" title="Acciones de ${esc(code)}">${ICON.more}</button>`;
  const seg = (name, opts, attrs, cls) => `<div class="segmentado ${cls || ''}" role="radiogroup" ${attrs.label ? `aria-label="${esc(attrs.label)}"` : ''}>${opts.map((o) =>
    `<label ${o.tip ? `data-tip="${esc(o.tip)}"` : ''}><input type="radio" name="${name}" value="${esc(o.v)}" ${o.checked ? 'checked' : ''} ${attrs.data || ''}><span>${o.l}</span></label>`).join('')}</div>`;
  /* Sección plegable con el resumen de sus valores en la línea de título */
  const plegable = (key, titulo, resumen, cuerpo, cls) => `<details class="panel plegable ${cls || ''}" id="${key}" data-open-key="${key}" ${state.abiertos.has(key) || state.imprimir ? 'open' : ''}>
      <summary><span class="pl-t"><span class="seccion-titulo">${titulo}</span><span class="pl-res" id="res-${key}">${resumen}</span></span><span class="pl-accion" aria-hidden="true"></span></summary>
      <div class="pl-cuerpo">${cuerpo}</div></details>`;

  // ---- Paso 1: datos del proyecto ------------------------------------------------
  const resumenPrecio = (par) => `IVA ${nf(num(par.iva))} % · gastos generales ${S.aplicaGG(par) ? nf(num(par.gastosGenerales)) + ' %' : 'no se aplican'} · imprevistos ${S.aplicaImp(par) ? nf(num(par.imprevistos)) + ' %' : 'no se aplican'} · día-hombre ${dinero(num(par.tarifaN1))} / ${dinero(num(par.tarifaN2))} / ${dinero(num(par.tarifaN3))}`;
  const resumenMetas = (par) => `Margen objetivo ${nf(num(par.margenObjetivo))} % · mínimo ${nf(num(par.margenMinimo))} % · ${num(par.metaUtilidadDH) > 0 ? `meta ${dinero(num(par.metaUtilidadDH))} por día-hombre` : 'sin meta por día-hombre'}`;
  const resumenCatalogo = (p) => `${plural((p.catalogoOtros || []).length, 'referencia')} para agregar rápido en Costos · Otros`;

  /* Categoría del proyecto (2026-10-27): dice si lleva ID de licitación y presupuesto del mandante
     (store.js CATEGORIAS). Sin elegirla, la deduce el ID de Mercado Público. */
  function campoCategoria(p) {
    const actual = S.categoriaDe(p);
    const c = S.infoCategoria(p);
    const hint = c ? c.desc + (p.categoria !== actual ? ' Según su ID.' : '') : 'Cómo se postula: dice si lleva ID de licitación y presupuesto del mandante.';
    return `<div class="campo"><label for="f-categoria">Categoría ${infoDe('categoria-hint')}</label>
      <select class="input" id="f-categoria" data-f="categoria" aria-describedby="categoria-hint">
        <option value="" ${actual ? '' : 'selected'}>Sin definir</option>${S.CATEGORIAS.map((x) => `<option value="${esc(x.nombre)}" ${x.nombre === actual ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
      <span class="hint en-icono" id="categoria-hint">${esc(hint)}</span></div>`;
  }
  /* Tipo de proyecto (2026-11-05): mantenimiento, montaje, I+D+i… para el análisis de proyectos por tipo */
  function campoTipoProyecto(p) {
    const actual = S.tipoProyectoDe(p);
    return `<div class="campo"><label for="f-tipoProyecto">Tipo de proyecto ${infoDe('tipo-hint')}</label>
      <select class="input" id="f-tipoProyecto" data-f="tipoProyecto" aria-describedby="tipo-hint">
        <option value="" ${actual ? '' : 'selected'}>Sin definir</option>${S.TIPOS_PROYECTO.map((x) => `<option ${x === actual ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <span class="hint en-icono" id="tipo-hint">Qué clase de trabajo es: agrupa el análisis de proyectos por tipo.</span></div>`;
  }
  /* Entregables para postular (2026-10-27): lo que piden las bases, opcional, plegado en una línea con su avance */
  function resumenEntregables(p) {
    const l = p.entregables || [];
    if (!l.length) return 'Sin entregables';
    const listos = l.filter((e) => e.listo).length;
    const porTipo = S.TIPOS_ENTREGABLE.map((t) => [t, l.filter((e) => e.tipo === t).length]).filter(([, n]) => n).map(([t, n]) => plural(n, t.toLowerCase()));
    return `${listos === l.length ? 'Todos listos' : `${listos} de ${l.length} listos`} · ${porTipo.join(' · ')}`;
  }
  function cuerpoEntregables(p) {
    const l = p.entregables || [];
    const equipo = QU() ? QU().LISTA : [];
    const filas = l.map((e, i) => {
      const n = `entregable ${i + 1}`;
      const resp = [''].concat(equipo, e.responsable && !equipo.includes(e.responsable) ? [e.responsable] : []);
      return `<tr data-row="${e.uid}" class="${e.listo ? 'listo' : ''}">
        <td class="col-listo" data-label="Listo"><input type="checkbox" data-list="entregables" data-uid="${e.uid}" data-k="listo" data-t="bool" ${e.listo ? 'checked' : ''} aria-label="Listo: ${esc(e.nombre || n)}"></td>
        <td class="col-ent" data-label="Entregable">${rowInput('entregables', e, 'nombre', `Nombre del ${n}`, 'desc', false, 'placeholder="Ej.: Anexo N° 2, declaración jurada"')}</td>
        <td data-label="Tipo"><select class="ci" data-list="entregables" data-uid="${e.uid}" data-k="tipo" aria-label="Tipo del ${n}">${S.TIPOS_ENTREGABLE.map((t) => `<option ${t === e.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
        <td data-label="Responsable"><select class="ci" data-list="entregables" data-uid="${e.uid}" data-k="responsable" aria-label="Responsable del ${n}">${resp.map((v) => `<option value="${esc(v)}" ${v === (e.responsable || '') ? 'selected' : ''}>${v ? esc(v) : '—'}</option>`).join('')}</select></td>
        <td class="cell-actions"><button type="button" class="icon-btn del" data-act="del-row" data-list="entregables" data-uid="${e.uid}" aria-label="Eliminar el ${n}" title="Eliminar">${ICON.trash}</button></td>
      </tr>`;
    }).join('');
    return `<p class="panel-sub">Lo que piden las bases para postular: anexos administrativos, técnicos, la oferta económica… Márcalos a medida que estén listos: al marcar la oferta como Enviada se avisa si falta alguno.</p>
      ${l.length ? `<div class="tabla-contenedor"><table class="tbl tbl-apilable tbl-entregables">
        <thead><tr><th class="col-listo">Listo</th><th>Entregable</th><th>Tipo</th><th>Responsable</th><th><span class="visualmente-oculto">Acciones</span></th></tr></thead>
        <tbody>${filas}</tbody></table></div>` : ''}
      <div class="acciones-ent"><button type="button" class="btn btn-sm" data-act="add-row" data-list="entregables">${ICON.plus}Agregar entregable</button>
        <button type="button" class="btn btn-sm" data-act="pegar-entregables" data-tip="<b>Pegar una lista</b>La lista de anexos copiada de las bases, un entregable por línea, o filas de un Excel.">${ICON.sheet}Pegar una lista…</button></div>`;
  }

  function viewFicha() {
    const p = state.project;
    const par = p.parametros;
    const cat = S.infoCategoria(p);
    const cuerpoPrecio = `<div class="fila-campos tres">
          ${fInput('parametros.iva', 'IVA', { type: 'num', suffix: '%' })}
          ${fInput('parametros.gastosGenerales', 'Gastos generales', { type: 'num', suffix: '%', hint: '% del costo directo' })}
          ${fInput('parametros.imprevistos', 'Imprevistos', { type: 'num', suffix: '%', hint: '% del costo directo' })}
        </div>
        <div class="bloque" id="tarifas">
          <h4 class="sub-t">Tarifa por día-hombre <span class="tn">(costo de una persona por un día de trabajo)</span></h4>
          <div class="fila-campos tres">
            ${fInput('parametros.tarifaN1', 'Nivel 1', { type: 'num', prefix: simbolo() })}
            ${fInput('parametros.tarifaN2', 'Nivel 2', { type: 'num', prefix: simbolo() })}
            ${fInput('parametros.tarifaN3', 'Nivel 3', { type: 'num', prefix: simbolo() })}
          </div>
        </div>`;
    const cuerpoMetas = `<p class="panel-sub">Definen los semáforos de la evaluación (paso 5).</p>
        <div class="fila-campos">
          ${fInput('parametros.margenObjetivo', 'Margen objetivo', { type: 'num', suffix: '%' })}
          ${fInput('parametros.margenMinimo', 'Margen mínimo aceptable', { type: 'num', suffix: '%' })}
          ${fInput('parametros.metaUtilidadDH', 'Meta de utilidad por día-hombre', { type: 'num', prefix: simbolo(), hint: '0 = sin meta' })}
          ${S.conPresupuesto(p) ? fInput('parametros.umbralAjustado', 'Oferta «ajustada» desde', { type: 'num', suffix: '%', hint: '% del presupuesto del mandante' }) : ''}
        </div>`;
    const ppto = num(par.presupuestoMaximo);
    const panelPresupuesto = S.conPresupuesto(p) ? `<section class="panel">
          <h4 class="seccion-titulo">Presupuesto del mandante <span class="tn">(opcional)</span> ${info('Si lo conoces, la evaluación indica si la oferta cabe en él.')}</h4>
          <div class="fila-campos">
            ${fInput('parametros.presupuestoMaximo', 'Presupuesto máximo', { type: 'num', prefix: simbolo(), placeholder: 'Sin informar' })}
            <div class="campo"><span class="label" id="lbl-iva-ppto">Se informa</span>
              ${seg('f-ppto-iva', [{ v: '0', l: 'Neto', checked: !par.presupuestoIncluyeIva }, { v: '1', l: 'Con IVA', checked: !!par.presupuestoIncluyeIva }], { label: 'El presupuesto se informa', data: 'data-f="parametros.presupuestoIncluyeIva" data-t="bool01"' })}</div>
          </div>
        </section>`
      // Sin presupuesto con que competir: lo que estaba escrito no se borra, solo no se usa
      : `<section class="panel panel-sin-ppto" id="sin-presupuesto">
          <h4 class="seccion-titulo">Presupuesto del mandante</h4>
          <p class="panel-sub">${esc(cat.nombre)}: no hay un presupuesto con que competir, así que la evaluación no compara la oferta con uno.${ppto > 0 ? ` El que estaba escrito (${dinero(ppto)}) queda guardado y vuelve si cambias la categoría.` : ''}</p>
        </section>`;
    const cuerpoCatalogo = `<div class="tabla-contenedor">
          <table class="tbl tbl-catalogo">
            <thead><tr><th>Descripción</th><th>Unidad</th><th class="num">Costo unitario</th><th><span class="visualmente-oculto">Acciones</span></th></tr></thead>
            <tbody>${(p.catalogoOtros || []).map((c, i) => `<tr>
              <td data-label="Descripción"><input class="ci" style="min-width:180px" data-cat="${i}" data-k="descripcion" value="${esc(c.descripcion)}" aria-label="Descripción de la referencia ${i + 1}"></td>
              <td data-label="Unidad">${unitCombo(`<input class="ci w-xs" data-cat="${i}" data-k="unidad" value="${esc(c.unidad)}" aria-label="Unidad de la referencia ${i + 1}" autocomplete="off">`, 'unidad')}</td>
              <td data-label="Costo unitario"><input class="ci num w-sm" type="number" step="any" data-t="num" data-cat="${i}" data-k="costoUnitario" value="${esc(c.costoUnitario)}" aria-label="Costo unitario de la referencia ${i + 1}"></td>
              <td class="cell-actions"><button type="button" class="icon-btn del" data-act="del-cat" data-i="${i}" aria-label="Eliminar referencia ${i + 1}" title="Eliminar">${ICON.trash}</button></td>
            </tr>`).join('') || '<tr class="empty-row"><td colspan="4">Sin referencias.</td></tr>'}</tbody>
          </table>
        </div>
        <div style="margin-top:12px"><button type="button" class="btn btn-sm" data-act="add-cat">${ICON.plus}Agregar referencia</button></div>`;
    const ayuda = `<p>Los parámetros se guardan con este proyecto: cambiarlos aquí no afecta a los demás.
      Con gastos generales e imprevistos en 0 % el cálculo es idéntico al Excel original.</p>
      <p>Para cambiar los valores con que parten los proyectos nuevos, usa <b>Configuración</b> (arriba a la derecha).</p>`;
    return `${pasoHead('ficha', ayuda, 'Ayuda')}
    <div class="grid-2">
      <div class="col">
        <section class="panel">
          <h4 class="seccion-titulo">Identificación</h4>
          <div class="fila-campos">
            ${campoRequerimiento(p)}
            ${fInput('titulo', 'Título del proyecto', { cls: 'ancho', placeholder: 'Ej.: Instalación de medidores de gas natural' })}
            ${fInput('cliente', 'Cliente / mandante')}
            ${campoCategoria(p)}
            ${campoTipoProyecto(p)}
            ${S.conId(p) ? fInput('idLicitacion', (cat && cat.id) || 'ID de licitación', { opcional: true, placeholder: `Ej.: ${(cat && cat.ej) || '1234-56-LE26'}` }) : ''}
            ${fInput('ubicacion', 'Ubicación')}
            ${campoResponsable(p)}
            ${fInput('fecha', 'Fecha de formulación', { type: 'date' })}
            <div class="campo"><label for="f-parametros.moneda">Moneda ${infoDe('moneda-hint')}</label>
              <select class="input" id="f-parametros.moneda" data-f="parametros.moneda" aria-describedby="moneda-hint">${Object.keys(MONEDAS).map((m) => `<option value="${m}" ${monedaDe(p) === m ? 'selected' : ''}>${esc(MONEDAS[m].nombre)}</option>`).join('')}</select>
              <span class="hint en-icono" id="moneda-hint">Todos los montos van en ella. Cambiarla no los convierte.</span></div>
            ${fInput('codigo', 'Código', { hint: ' ', hintId: 'codigo-hint', hintIcono: true })}
            ${fInput('version', 'Versión', { type: 'num' })}
            <div class="campo ancho"><label for="f-descripcion">Descripción / alcance <span class="opc">(opcional)</span></label>
              <textarea class="textarea" id="f-descripcion" data-f="descripcion" rows="3">${esc(p.descripcion)}</textarea></div>
          </div>
        </section>
      </div>
      <div class="col">
        ${panelPresupuesto}
        <div class="grupo-plegable">
          <p class="grupo-plegable-t">Parámetros de este proyecto ${info('Ya vienen con los valores habituales de QUEMPIN: cambia aquí solo lo de este proyecto.')}</p>
          ${plegable('f-precio', 'Estructura de precio y tarifas', resumenPrecio(par), cuerpoPrecio)}
          ${plegable('f-metas', 'Metas de evaluación', resumenMetas(par), cuerpoMetas)}
          ${plegable('f-catalogo', 'Catálogo de otros costos', resumenCatalogo(p), cuerpoCatalogo)}
          <p class="pie-param">¿Son los habituales de QUEMPIN? <button type="button" class="link-btn" data-act="save-defaults">Usarlos en los proyectos nuevos</button></p>
        </div>
      </div>
    </div>
    ${plegable('f-entregables', 'Entregables para postular <span class="tn">(opcional)</span>', resumenEntregables(p), cuerpoEntregables(p), 'entregables')}`;
  }
  function refreshFicha() {
    const p = state.project;
    const a = $('#res-f-precio'), b = $('#res-f-metas'), c = $('#res-f-catalogo'), e = $('#res-f-entregables');
    if (a) a.textContent = resumenPrecio(p.parametros);
    if (b) b.textContent = resumenMetas(p.parametros);
    if (c) c.textContent = resumenCatalogo(p);
    if (e) {
      texto(e, resumenEntregables(p));
      $$('.tbl-entregables tr[data-row]', app).forEach((tr) => {
        const it = (p.entregables || []).find((x) => x.uid === tr.dataset.row);
        tr.classList.toggle('listo', !!(it && it.listo));
      });
    }
  }

  function updateCodigoHint() {
    const el = $('#codigo-hint');
    if (!el) return;
    const p = state.project;
    const dup = S.all().find((x) => x.uid !== p.uid && x.codigo === p.codigo && String(x.version) === String(p.version));
    const v = QO() && QO().vinculo(p);
    const propuesto = codigoPropuesto(p);
    el.textContent = dup ? `⚠ Ya existe otro proyecto ${p.codigo} v${p.version} («${String(dup.titulo || '').slice(0, 40)}»).`
      : !codigoAutomatico(p.codigo, p) ? 'Escrito a mano: no cambia al elegir la carpeta ni al completar desde la planilla.'
          : v && p.codigo === v.nombre ? 'El nombre de la carpeta de la oferta; puedes editarlo.'
            : propuesto && p.codigo === propuesto ? 'N° y nombre, como la carpeta de la oferta; puedes editarlo.'
              : `Al elegir la carpeta o completar desde la planilla queda «${propuesto || 'N°. Nombre'}»; puedes editarlo.`;
    el.style.color = dup ? 'var(--status-bad)' : '';
    el.classList.toggle('err', !!dup);
  }

  // ---- Paso 2: partidas -----------------------------------------------------------
  function viewPartidas() {
    const p = state.project;
    const nCot = cotizables(p).length;
    const hayBase = nCot < p.partidas.length;
    const ggimp = nombreGGImp(p.parametros);
    const rows = p.partidas.map((it) => {
      const code = codP(it.uid);
      if (it.base) {
        // La partida base no tiene utilidad ni precio propios: su costo se reparte entre las demás
        const reparto = nCot
          ? `Se divide en partes iguales entre ${nCot === 1 ? 'la otra partida' : `las ${nCot} partidas`}: <b data-c="P:${it.uid}:cuota" data-fmt="clp"></b> a cada una, sumados a su costo directo.`
          : 'Agrega las partidas que se cotizan: el costo de la partida base se divide en partes iguales entre ellas.';
        return `<tr data-row="${it.uid}" class="fila-base">
        <td class="code"><span class="pcode base">${code}</span></td>
        <td data-label="Partida base">${rowInput('partidas', it, 'descripcion', 'Descripción de la partida base', 'desc', false, 'placeholder="Ej.: Instalación de faenas y traslados"')}</td>
        <td data-label="Cantidad">${rowInput('partidas', it, 'cantidad', `Cantidad de ${code}`, 'w-sm', true)}</td>
        <td data-label="Unidad">${rowUnit('partidas', it, `unidad de ${code}`)}</td>
        <td class="num calc" data-label="Costo directo" data-c="P:${it.uid}:cd" data-fmt="clp"></td>
        <td class="reparto-base" colspan="3"><span class="etq-base">Partida base</span> ${reparto}</td>
        <td class="cell-actions">${btnFila('partidas', it.uid, code)}</td>
      </tr>`;
      }
      const uLabel = it.utilidadTipo === 'monto' ? 'monto fijo' : it.utilidadTipo === 'final' ? 'según el valor final' : `recargo ${nf(num(it.utilidadValor))} %`;
      return `<tr data-row="${it.uid}">
        <td class="code">${code}</td>
        <td data-label="Descripción">${rowInput('partidas', it, 'descripcion', `Descripción de ${code}`, 'desc', false, 'placeholder="Ej.: Instalación de medidor de 2&quot;"')}</td>
        <td data-label="Cantidad">${rowInput('partidas', it, 'cantidad', `Cantidad de ${code}`, 'w-sm', true)}</td>
        <td data-label="Unidad">${rowUnit('partidas', it, `unidad de ${code}`)}</td>
        <td class="num calc" data-label="Costo directo"><span data-c="P:${it.uid}:cd" data-fmt="clp"></span>${hayBase ? `<div class="small muted">incluye <span data-c="P:${it.uid}:cuotaBase" data-fmt="clp"></span> de PB</div>` : ''}${ggimp ? `<div class="small muted">${lineaGGImp(it.uid, p.parametros)}</div>` : ''}</td>
        <td class="num calc" data-label="Utilidad"><span data-c="P:${it.uid}:utilidad" data-fmt="clp"></span><div class="small muted">${esc(uLabel)}</div></td>
        <td class="num calc strong" data-label="Precio neto" data-c="P:${it.uid}:precio" data-fmt="clp"></td>
        <td class="num calc" data-label="Precio unitario" data-c="P:${it.uid}:pu" data-fmt="clp"></td>
        <td class="cell-actions">${btnFila('partidas', it.uid, code)}</td>
      </tr>`;
    }).join('');
    const ayuda = `<p>La <b>cantidad</b> es cuántas unidades tiene la partida (3 medidores, 120 m de cañería…). En el paso 3 cada costo se ingresa para <b>una</b> unidad y se multiplica por esta cantidad.</p>
      <p>Las columnas sombreadas se calculan solas. <b>Precio neto</b> = costo directo + gastos generales e imprevistos (si se aplican) + utilidad (la utilidad se define en el paso 4). <b>Precio unitario</b> = precio neto ÷ cantidad.</p>
      <p>La <b>partida base</b> (PB) junta los costos comunes a todo el trabajo, como la instalación de faenas o los traslados. No va sola en la cotización: su costo directo se divide en partes iguales entre las demás partidas y se suma al de cada una antes de su utilidad. Sus costos se asocian a PB en el paso 3, como en cualquier partida.</p>`;
    return `${pasoHead('partidas', ayuda)}
      <div class="tbl-toolbar">
        <div class="left"><button type="button" class="btn btn-primario btn-sm" data-act="add-row" data-list="partidas">${ICON.plus}Agregar partida</button>
          ${hayBase ? '' : `<button type="button" class="btn btn-sm" data-act="add-base" data-tip="<b>Partida base</b>Costos comunes a todo el trabajo (instalación de faenas, traslados…). Su costo se divide en partes iguales entre las demás partidas.">${ICON.plus}Agregar partida base</button>`}</div>
      </div>
      <div class="tabla-contenedor">
        <table class="tbl tbl-apilable" style="min-width:900px">
          <thead><tr>
            <th>ID</th><th>Descripción</th><th class="num">Cantidad</th><th>Unidad</th>
            <th class="num">Costo directo</th><th class="num">Utilidad</th><th class="num">Precio neto</th><th class="num">Precio unitario</th><th><span class="visualmente-oculto">Acciones</span></th>
          </tr></thead>
          <tbody>${rows || `<tr class="empty-row"><td colspan="9">Aún no hay partidas. <button type="button" class="link-btn" data-act="add-row" data-list="partidas">Agregar la primera</button></td></tr>`}</tbody>
          <tfoot><tr>
            <td></td><td colspan="3">Total (${plural(nCot, 'partida')}${hayBase ? ', con la partida base repartida' : ''})</td>
            <td class="num" data-label="Costo directo" data-c="T:cd" data-fmt="clp"></td>
            <td class="num" data-label="Utilidad" data-c="T:utilidad" data-fmt="clp"></td>
            <td class="num" data-label="Precio neto" data-c="T:precioNeto" data-fmt="clp"></td>
            <td></td><td></td>
          </tr></tfoot>
        </table>
      </div>`;
  }

  // ---- Paso 3: costos (materiales, equipos, otros) ----------------------------------
  function partidaPicker(list, it) {
    const l = state.lineIdx.get(it.uid);
    if (l && l.reparto) {
      // Costo repartido: ÷N y los códigos; la descripción de cada partida, en la ayuda
      const pts = l.reparto.map((u) => state.partIdx.get(u));
      const todas = pts.length === cotizables(state.project).length;
      const full = `Dividido en partes iguales entre ${pts.map((x) => `${x.code} · ${x.descripcion || 'Sin descripción'}`).join(', ')}`;
      return `<button type="button" class="picker" data-picker="partida" data-list="${list}" data-uid="${it.uid}" aria-haspopup="listbox" aria-expanded="false" aria-label="Partida asociada: ${esc(full)}" title="${esc(full)}">
      <span class="pcode reparto">÷${pts.length}</span><span class="txt">${todas ? 'Todas las partidas' : esc(pts.map((x) => x.code).join(' + '))}</span>${ICON.chev}</button>`;
    }
    const pt = state.partIdx.get(it.partida);
    const tieneDatos = String(it.descripcion || '').trim() || num(it.costoUnitario) > 0 || num(it.n1p) + num(it.n2p) + num(it.n3p) > 0;
    const full = pt ? `${pt.code} · ${pt.descripcion || 'Sin descripción'}` : 'Sin partida';
    return `<button type="button" class="picker ${!pt && tieneDatos ? 'error' : ''}" data-picker="partida" data-list="${list}" data-uid="${it.uid}" aria-haspopup="listbox" aria-expanded="false" aria-label="Partida asociada: ${esc(full)}" title="${esc(full)}">
      ${pt ? `<span class="pcode${pt.base ? ' base' : ''}">${pt.code}</span><span class="txt">${esc(pt.descripcion || 'Sin descripción')}</span>` : `<span class="pcode none">—</span><span class="txt muted">${tieneDatos ? 'Elegir partida' : 'Sin partida'}</span>`}${ICON.chev}</button>`;
  }
  function filtroBar(key) {
    const p = state.project;
    const cfg = DETALLE[key];
    const f = state.filtro[key];
    const q = state.buscar[key] || '';
    const o = state.orden[key] || '';
    return `<div class="tbl-toolbar">
      <div class="left">
        <button type="button" class="btn btn-primario btn-sm" data-act="add-row" data-list="${key}">${ICON.plus}Agregar ${cfg.singular}</button>
        ${key === 'otros' ? `<button type="button" class="btn btn-sm" data-menu="catalogo" data-align="left" aria-haspopup="menu" aria-expanded="false">Agregar desde catálogo${ICON.caret}</button>` : ''}
        ${key !== 'manoObra' && window.QPegar ? `<button type="button" class="btn btn-sm" data-act="pegar-filas" data-list="${key}" data-tip="<b>Pegar desde Excel</b>Filas copiadas de una planilla de formulación, de cualquier Excel o de la cotización del Cotizador Histórico: descripción, unidad, cantidad y costo unitario.">${ICON.sheet}Pegar desde Excel</button>` : ''}
        <span id="pegar-copiados" class="pegar-copiados">${botonPegarCopiados()}</span>
      </div>
      <div class="right">
        <div class="buscar-costos">${ICON.search}<input type="search" id="buscar-${key}" data-buscar="${key}" class="${q ? 'is-set' : ''}" placeholder="Buscar" aria-label="Buscar ${cfg.titulo.toLowerCase()} por descripción o ID" value="${esc(q)}" autocomplete="off"></div>
        <div class="filtro"><label for="orden-${key}">Ordenar</label>
          <select id="orden-${key}" data-orden="${key}" class="${o ? 'is-set' : ''}">
            ${ORDENES.map(([v, t]) => `<option value="${v}" ${o === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div>
        ${p.partidas.length > 1 ? `<div class="filtro"><label for="filtro-${key}">Mostrar</label>
          <select id="filtro-${key}" data-filtro="${key}" class="${f ? 'is-set' : ''}">
            <option value="">Todas las partidas</option>
            ${p.partidas.map((pt) => `<option value="${pt.uid}" ${f === pt.uid ? 'selected' : ''}>${codP(pt.uid)} · ${esc(pt.descripcion || 'Sin descripción')}${pt.base ? ' (partida base)' : ''}</option>`).join('')}
            <option value="__none__" ${f === '__none__' ? 'selected' : ''}>Sin partida asociada</option>
          </select></div>` : ''}
      </div>
    </div>`;
  }
  const ORDENES = [['', 'Como se ingresaron'], ['mayor', 'Mayor a menor costo'], ['menor', 'Menor a mayor costo'], ['az', 'Alfabético (A → Z)']];
  function filtered(key) {
    const f = state.filtro[key];
    return state.project[key].filter((it) => !f || (f === '__none__' ? !partidasDe(it).some((u) => state.partIdx.has(u)) : partidasDe(it).includes(f)));
  }
  /* Filas que muestra la tabla (2026-11-10): las de la partida elegida, que calzan con el buscador
     (descripción o ID, sin importar tildes ni mayúsculas), en el orden elegido. El ID (M1, E3…) no cambia
     al ordenar. Con filtro o búsqueda, el total de abajo suma solo estas filas. */
  const hayFiltro = (key) => !!(state.filtro[key] || String(state.buscar[key] || '').trim());
  function visibles(key) {
    const q = norm(String(state.buscar[key] || '').trim());
    const sub = (it) => num((state.lineIdx.get(it.uid) || {}).subtotal);
    let items = filtered(key);
    if (q) items = items.filter((it) => norm(`${(state.lineIdx.get(it.uid) || {}).code || ''} ${it.descripcion || ''}`).includes(q));
    const o = state.orden[key];
    if (o === 'mayor') items = items.slice().sort((a, b) => sub(b) - sub(a));
    else if (o === 'menor') items = items.slice().sort((a, b) => sub(a) - sub(b));
    else if (o === 'az') {
      // Las filas sin descripción van al final
      const d = (it) => String(it.descripcion || '').trim();
      items = items.slice().sort((a, b) => (!d(a) - !d(b)) || d(a).localeCompare(d(b), 'es', { sensitivity: 'base', numeric: true }));
    }
    return items;
  }
  /* Selección de varias filas (2026-11-12): una casilla en la columna ID de cada fila, «todas» en el
     encabezado (marca las filas que se ven) y Mayús + clic marca el tramo desde la última casilla.
     Solo cuentan las filas visibles: al filtrar o buscar, las ocultas salen de la selección. */
  function selVisible(key, items) {
    const set = state.sel[key];
    const vis = new Set(items.map((it) => it.uid));
    set.forEach((u) => { if (!vis.has(u)) set.delete(u); });
    return set;
  }
  const casillaFila = (key, uid, code) => `<input type="checkbox" class="sel-casilla" data-sel="${key}" data-uid="${uid}" ${state.sel[key].has(uid) ? 'checked' : ''} aria-label="Seleccionar ${esc(code)}">`;
  function thSeleccion(key, items) {
    const n = state.sel[key].size;
    return `<th class="th-id"><input type="checkbox" class="sel-casilla" data-sel-todo="${key}" ${items.length && n === items.length ? 'checked' : ''} ${items.length ? '' : 'disabled'} aria-label="Seleccionar todas las filas que se ven">ID</th>`;
  }
  function barraSeleccion(key) {
    const n = state.sel[key].size;
    return `<div class="sel-barra" id="sel-barra" ${n ? '' : 'hidden'} role="status">
      <span class="sel-n">${n === 1 ? '1 fila seleccionada' : `${n} filas seleccionadas`}</span>
      <button type="button" class="btn btn-sm" data-act="copiar-sel" data-list="${key}" data-tip="<b>Copiar</b>Para pegarlas en otro proyecto (o en este). Ctrl+C también.">${ICON.copy}Copiar</button>
      <button type="button" class="btn btn-sm" data-menu="mover-sel" data-list="${key}" data-align="left" aria-haspopup="menu" aria-label="Mover a otra categoría">${ICON.enviar}Mover a…</button>
      <button type="button" class="btn btn-sm btn-danger" data-act="del-sel" data-list="${key}">${ICON.trash}Eliminar</button>
      <button type="button" class="btn btn-sm" data-act="sel-quitar" data-list="${key}">Quitar selección</button>
    </div>`;
  }
  /* Pinta la selección sin volver a dibujar la tabla (no pierde el scroll ni el foco) */
  function pintarSeleccion(key) {
    const set = state.sel[key];
    const casillas = $$(`#tab-body input[data-sel="${key}"]`);
    casillas.forEach((c) => { c.checked = set.has(c.dataset.uid); const tr = c.closest('tr'); if (tr) tr.classList.toggle('sel', c.checked); });
    const todo = $(`#tab-body input[data-sel-todo="${key}"]`);
    if (todo) { todo.checked = !!casillas.length && set.size === casillas.length; todo.indeterminate = set.size > 0 && set.size < casillas.length; }
    const b = $('#sel-barra');
    if (b) {
      b.hidden = !set.size;
      b.querySelector('.sel-n').textContent = set.size === 1 ? '1 fila seleccionada' : `${set.size} filas seleccionadas`;
    }
  }
  function marcarSeleccion(c, mayus) {
    const key = c.dataset.selTodo || c.dataset.sel;
    const set = state.sel[key];
    if (!set) return;
    const uids = $$(`#tab-body input[data-sel="${key}"]`).map((x) => x.dataset.uid);
    if (c.dataset.selTodo) {
      if (c.checked) uids.forEach((u) => set.add(u)); else set.clear();
      state.selAncla = null;
    } else {
      const uid = c.dataset.uid;
      const a = state.selAncla && state.selAncla.key === key ? uids.indexOf(state.selAncla.uid) : -1;
      const b = uids.indexOf(uid);
      // Mayús + clic: el tramo desde la última casilla queda como esta (marcado o no)
      const tramo = mayus && a >= 0 && b >= 0 ? uids.slice(Math.min(a, b), Math.max(a, b) + 1) : [uid];
      tramo.forEach((u) => { if (c.checked) set.add(u); else set.delete(u); });
      state.selAncla = { key, uid };
    }
    pintarSeleccion(key);
  }
  /* Etiqueta del total de una tabla de costos: con filtro dice cuántas filas suma */
  function etiquetaTotal(key, nombre) {
    if (!hayFiltro(key)) return `Total ${nombre} del proyecto`;
    return `Total ${nombre} filtrado <span class="muted">· ${visibles(key).length} de ${state.project[key].length}</span>`;
  }
  function sinPartidasNote() {
    return state.project.partidas.length ? '' :
      `<div class="nota"><span>Primero crea las partidas: cada costo se asocia a una partida para sumarse al precio.</span><button type="button" class="btn btn-sm" data-act="tab" data-tab="partidas">Ir a Partidas →</button></div>`;
  }
  function ayudaCostos(key) {
    const ej = key === 'otros'
      ? 'si la partida son 3 medidores y cada uno requiere 2 almuerzos de $10.000, ingresa 2: el subtotal es 2 × $10.000 × 3 = $60.000.'
      : 'si la partida son 3 medidores y cada uno lleva 2 flanges de $14.580, ingresa 2: el subtotal es 2 × $14.580 × 3 = $87.480.';
    return `<p><b>Subtotal</b> = cantidad por unidad × costo unitario × cantidad de la partida.</p>
      <p>Ejemplo: ${ej}</p>
      <p><b>Costo común a varias partidas:</b> al elegir la partida, marca sus casillas (o «Seleccionar todas») y pulsa «Dividir». Su total, cantidad × costo unitario, no se multiplica por la cantidad de ninguna partida: se divide en partes iguales entre las marcadas.</p>
      <p>Pasa el cursor sobre un subtotal para ver su cálculo. Un costo sin partida no se suma al precio.${key === 'otros' ? ' El catálogo se edita en el paso 1, Datos del proyecto.' : ''}</p>`;
  }
  /* Cálculo de una línea de costo, para la ayuda emergente de su subtotal */
  function formulaLinea(ref) {
    const [list, uid] = ref.split(':');
    const it = findItem(list, uid);
    const l = state.lineIdx.get(uid);
    if (!it || !l) return '';
    if (!l.partidaUid) return '<b>Sin partida</b>Elige la partida para que este costo se sume al precio.';
    // Repartido: el total no se multiplica por la cantidad de ninguna partida; se divide entre ellas
    const fin = l.reparto ? `, dividido en partes iguales: ${dinero(l.subtotal / l.reparto.length)} a cada una (${esc(l.partidaCode.split('+').join(', '))})`
      : ` × ${nf(l.qtyPartida)} unidades de la partida`;
    if (list === 'manoObra') {
      const par = state.project.parametros;
      const niv = [1, 2, 3].filter((n) => num(it[`n${n}p`]) * num(it[`n${n}d`]) > 0)
        .map((n) => `${nf(num(it[`n${n}p`]))} × ${nf(num(it[`n${n}d`]))} × ${dinero(num(par['tarifaN' + n]))}`);
      return `<b>${esc(l.code)} · ${dinero(l.subtotal)}</b>(${niv.join(' + ') || '0'})${fin}`;
    }
    return `<b>${esc(l.code)} · ${dinero(l.subtotal)}</b>${nf(num(it.cantidad))} ${esc(it.unidad || '')} × ${dinero(num(it.costoUnitario))}${fin}`;
  }

  /* Con muchas filas, la tabla usa diseño fijo (anchos de columna explícitos): con el automático, cada
     cambio de una celda hace que el navegador vuelva a medir todas las filas para decidir los anchos.
     Con 1.500 materiales eso dejaba ~0,5 s por tecla; con diseño fijo, ~0,1 s (medido el 2026-10-08).
     Las tablas normales siguen con el automático, que reparte mejor el ancho. */
  const FILAS_TABLA_LARGA = 300;
  const colgroup = (anchos) => `<colgroup>${anchos.map((w) => `<col${w ? ` style="width:${w}px"` : ''}>`).join('')}</colgroup>`;

  function viewDetalle(key) {
    const cfg = DETALLE[key];
    const items = visibles(key);
    const sel = selVisible(key, items);
    const larga = items.length > FILAS_TABLA_LARGA;
    const rows = items.map((it) => {
      const ln = state.lineIdx.get(it.uid);
      const code = ln ? ln.code : '';
      return `<tr data-row="${it.uid}"${sel.has(it.uid) ? ' class="sel"' : ''}>
        <td class="code">${casillaFila(key, it.uid, code)}${code}</td>
        <td data-label="Descripción">${rowInput(key, it, 'descripcion', `Descripción de ${code}`, 'desc', false, `placeholder="Descripción del ${cfg.singular}"`)}</td>
        <td data-label="Partida">${partidaPicker(key, it)}</td>
        <td class="tercio" data-label="Cantidad">${rowInput(key, it, 'cantidad', `Cantidad por unidad de partida de ${code}`, 'w-sm', true)}</td>
        <td class="tercio" data-label="Unidad">${rowUnit(key, it, `unidad de ${code}`)}</td>
        <td class="tercio" data-label="Costo unitario"><div class="costo-ref">${rowInput(key, it, 'costoUnitario', `Costo unitario de ${code}`, 'w-md', true)}${botonPrecioRef(key, it, code)}${botonEnlace(key, it, code)}</div></td>
        <td class="num calc veces tercio" data-label="× Partida"><span>× <span data-c="L:${key}:${it.uid}:qtyPartida" data-fmt="num"></span></span></td>
        <td class="num calc strong dos-tercios" data-label="Subtotal" data-formula="${key}:${it.uid}" data-c="L:${key}:${it.uid}:subtotal" data-fmt="clp"></td>
        <td class="cell-actions">${btnFila(key, it.uid, code)}</td>
      </tr>`;
    }).join('');
    return `${pasoHead(key, ayudaCostos(key))}${costosSubnav()}${sinPartidasNote()}
      ${filtroBar(key)}${barraSeleccion(key)}
      <div class="tabla-contenedor">
        <table class="tbl tbl-apilable tbl-costos${larga ? ' tbl-larga' : ''}">
          ${larga ? colgroup([88, 0, 170, 96, 96, 170, 80, 120, 48]) : ''}
          <thead><tr>
            ${thSeleccion(key, items)}<th>Descripción</th><th>Partida</th>
            <th class="num">Cantidad<span class="th-sub">por unidad de partida</span></th><th>Unidad</th><th class="num">Costo unitario</th>
            <th class="num">× Partida<span class="th-sub">su cantidad</span></th><th class="num">Subtotal</th><th><span class="visualmente-oculto">Acciones</span></th>
          </tr></thead>
          <tbody>${rows || `<tr class="empty-row"><td colspan="9">${hayFiltro(key) ? 'No hay ítems con este filtro.' : `Sin ${cfg.titulo.toLowerCase()} todavía. <button type="button" class="link-btn" data-act="add-row" data-list="${key}">Agregar el primero</button>`}</td></tr>`}</tbody>
          <tfoot><tr><td></td><td colspan="6"><span class="swatch ${cfg.cat}" style="vertical-align:-1px;margin-right:8px"></span>${etiquetaTotal(key, cfg.titulo.toLowerCase())}</td><td class="num" data-label="Total" data-c="${hayFiltro(key) ? `F:${key}:subtotal` : `T:${cfg.total}`}" data-fmt="clp"></td><td></td></tr></tfoot>
        </table>
      </div>`;
  }

  // ---- Paso 3: mano de obra ------------------------------------------------------
  function viewManoObra() {
    const key = 'manoObra';
    const par = state.project.parametros;
    const items = visibles(key);
    const sel = selVisible(key, items);
    const larga = items.length > FILAS_TABLA_LARGA;
    const rows = items.map((it) => {
      const ln = state.lineIdx.get(it.uid);
      const code = ln ? ln.code : '';
      const lv = (n) => `<td class="lvl" data-label="Nivel ${n} · personas × días"><div class="pxd">${rowInput(key, it, `n${n}p`, `Personas del nivel ${n} en ${code}`, 'w-xxs', true)}<span class="por" aria-hidden="true">×</span>${rowInput(key, it, `n${n}d`, `Días del nivel ${n} en ${code}`, 'w-xxs', true)}</div></td>`;
      return `<tr data-row="${it.uid}"${sel.has(it.uid) ? ' class="sel"' : ''}>
        <td class="code">${casillaFila(key, it.uid, code)}${code}</td>
        <td data-label="Tarea">${rowInput(key, it, 'descripcion', `Tarea ${code}`, 'desc', false, 'placeholder="Descripción de la tarea"')}</td>
        <td data-label="Partida">${partidaPicker(key, it)}</td>
        ${lv(1)}${lv(2)}${lv(3)}
        <td class="num calc" data-label="Días-hombre"><span data-c="L:${key}:${it.uid}:dh" data-fmt="num"></span><div class="small muted"><span data-c="L:${key}:${it.uid}:dhPorUnidadPartida" data-fmt="num"></span> por unidad</div></td>
        <td class="num calc strong" data-label="Subtotal" data-formula="${key}:${it.uid}" data-c="L:${key}:${it.uid}:subtotal" data-fmt="clp"></td>
        <td class="cell-actions">${btnFila(key, it.uid, code)}</td>
      </tr>`;
    }).join('');
    const nivel = (n, t) => `<th class="lvl-th">Nivel ${n}<span class="th-sub">${dinero(num(t))} por día</span><span class="th-sub">personas × días</span></th>`;
    const ayuda = `<p><b>Días-hombre</b> = personas × días de cada nivel, sumados, × cantidad de la partida. Es el esfuerzo total, no el plazo.</p>
      <p><b>Subtotal</b> = personas × días × tarifa del nivel, sumando los tres niveles, × cantidad de la partida.</p>
      <p>Tarifas por día-hombre: nivel 1 ${dinero(num(par.tarifaN1))} · nivel 2 ${dinero(num(par.tarifaN2))} · nivel 3 ${dinero(num(par.tarifaN3))}.
        <button type="button" class="link-btn" data-act="tab" data-tab="ficha" data-focus="tarifas">Cambiar las tarifas</button></p>`;
    return `${pasoHead(key, ayuda)}${costosSubnav()}${sinPartidasNote()}
      ${filtroBar(key)}${barraSeleccion(key)}
      <div class="tabla-contenedor">
        <table class="tbl mo tbl-apilable tbl-costos${larga ? ' tbl-larga' : ''}">
          ${larga ? colgroup([88, 0, 160, 116, 116, 116, 100, 120, 48]) : ''}
          <thead><tr>${thSeleccion(key, items)}<th>Tarea</th><th>Partida</th>${nivel(1, par.tarifaN1)}${nivel(2, par.tarifaN2)}${nivel(3, par.tarifaN3)}
            <th class="num">Días-hombre</th><th class="num">Subtotal</th><th><span class="visualmente-oculto">Acciones</span></th></tr></thead>
          <tbody>${rows || `<tr class="empty-row"><td colspan="9">${hayFiltro(key) ? 'No hay tareas con este filtro.' : 'Sin tareas de mano de obra todavía. <button type="button" class="link-btn" data-act="add-row" data-list="manoObra">Agregar la primera</button>'}</td></tr>`}</tbody>
          <tfoot><tr><td></td><td colspan="5"><span class="swatch cat-mo" style="vertical-align:-1px;margin-right:8px"></span>${hayFiltro(key) ? etiquetaTotal(key, 'mano de obra')
            : 'Total mano de obra · costo promedio por día-hombre: <span data-c="K:costoMODH" data-fmt="clp"></span>'}</td>
            <td class="num" data-label="Días-hombre" data-c="${hayFiltro(key) ? 'F:manoObra:dh' : 'T:dh'}" data-fmt="num"></td><td class="num" data-label="Total" data-c="${hayFiltro(key) ? 'F:manoObra:subtotal' : 'T:mo'}" data-fmt="clp"></td><td></td></tr></tfoot>
        </table>
      </div>`;
  }

  // ---- Semáforos compartidos --------------------------------------------------------
  const CHIP_TXT = {
    margen: { ok: 'Sobre objetivo', warn: 'Bajo objetivo', bad: 'Bajo el mínimo' },
    markup: { ok: 'Sobre objetivo', warn: 'Bajo objetivo', bad: 'Bajo el mínimo' },
    rentDH: { ok: 'Cumple la meta', warn: 'Cerca de la meta', bad: 'Bajo la meta', info: 'Sin meta' },
    competitividad: { ok: 'Con holgura', warn: 'Ajustada', bad: 'Excede presupuesto', na: 'Sin presupuesto' },
    sensibilidad: { ok: 'Resiste', warn: 'Margen bajo el mínimo', bad: 'Genera pérdida' }
  };
  const ICO = { ok: '✔', warn: '▲', bad: '✖', info: '•', na: '•' };
  function chip(status, key) {
    const t = (CHIP_TXT[key] && CHIP_TXT[key][status]) || (status === 'na' ? 'Sin datos' : 'Referencial');
    return `<span class="chip ${status}">${ICO[status] || '•'} ${t}</span>`;
  }

  function medidor(o) {
    const max = o.max > 0 ? o.max : 1;
    const w = Math.max(0, Math.min(1, (o.v || 0) / max)) * 100;
    const ticks = (o.ticks || []).filter((t) => t.at > 0 && t.at <= max);
    return `<div class="medidor" role="img" aria-label="${esc(o.label || '')}">
        <div class="fill ${o.fill || ''}" style="width:${w}%"></div>
        ${ticks.map((t) => `<span class="tick ${t.dash ? 'dash' : ''}" style="left:${(t.at / max) * 100}%" data-tip="${esc(t.tip || '')}"></span>`).join('')}
      </div>
      <div class="medidor-escala"><span style="left:0">${esc(o.fmt(0))}</span>${ticks.filter((t) => t.show).map((t) => `<span style="left:${(t.at / max) * 100}%">${esc(o.fmt(t.at))}</span>`).join('')}<span class="end" style="left:100%">${esc(o.fmt(max))}</span></div>`;
  }

  // ---- Paso 4: utilidad y precio --------------------------------------------------
  function viewResumen() {
    const p = state.project;
    const mObj = num(p.parametros.margenObjetivo);
    // La partida base no lleva utilidad propia: su costo ya está en el costo directo de cada partida
    const pb = p.partidas.find((it) => it.base);
    const nCot = cotizables(p).length;
    const ggimp = nombreGGImp(p.parametros);
    const utilRows = cotizables(p).map((it) => {
      const code = codP(it.uid);
      const tipo = it.utilidadTipo === 'monto' || it.utilidadTipo === 'final' ? it.utilidadTipo : 'pct';
      const mon = MONEDAS[monedaDe(p)].corto;
      const lblValor = { pct: `Utilidad de ${code} en % de recargo`, monto: `Utilidad de ${code} en ${mon}`, final: `Valor final de ${code} en ${mon} (precio neto de la partida)` }[tipo];
      return `<tr data-row="${it.uid}">
        <td><div class="pnom"><span class="pcode">${code}</span><div style="min-width:0"><div class="t">${esc(it.descripcion || 'Partida sin descripción')}</div>
          <div class="s">${esc(nf(num(it.cantidad)))} ${esc(it.unidad || '')} · costo directo <span data-c="P:${it.uid}:cd" data-fmt="clp"></span>${pb ? ` (incluye <span data-c="P:${it.uid}:cuotaBase" data-fmt="clp"></span> de PB)` : ''}${ggimp ? ` ${lineaGGImp(it.uid, p.parametros)}` : ''}</div></div></div></td>
        <td data-label="Utilidad"><div class="util-edit">
          ${seg(`ut-${it.uid}`, [
            { v: 'pct', l: '%', checked: tipo === 'pct', tip: '<b>% de recargo</b>Sobre el costo de la partida.' },
            { v: 'monto', l: simbolo(), checked: tipo === 'monto', tip: `<b>Monto de utilidad</b>En ${mon}, se suma al costo de la partida.` },
            { v: 'final', l: 'Final', checked: tipo === 'final', tip: '<b>Valor final</b>El precio neto de la partida, sin IVA. La utilidad se calcula: es lo que queda sobre su costo.' }
          ], { label: `Tipo de utilidad de ${code}`, data: `data-list="partidas" data-uid="${it.uid}" data-k="utilidadTipo" data-rerender` }, 'sm')}
          ${rowInput('partidas', it, 'utilidadValor', lblValor, 'num', true, `placeholder="${tipo === 'pct' ? '%' : simbolo()}"`)}
        </div></td>
        <td class="num calc" data-label="Utilidad en ${simbolo()}" data-c="P:${it.uid}:utilidad" data-fmt="clp"></td>
        <td class="num calc" data-label="Margen"><span class="dot na" data-sem-p="${it.uid}" aria-hidden="true"></span><span data-c="P:${it.uid}:margen" data-fmt="pct"></span></td>
      </tr>`;
    }).join('');
    const ayuda = `<p>La utilidad de cada partida es un <b>% de recargo sobre su costo</b> o un <b>monto fijo en ${simbolo()}</b>. Un recargo de 100 % equivale a un margen de 50 % sobre la venta.
        Con <b>Final</b> se escribe el valor final de la partida (su precio neto, sin IVA) y la utilidad se calcula: es lo que queda sobre su costo.
        Al cambiar entre %, ${simbolo()} y Final se conserva el monto.</p>
      <p><b>Llevar al margen objetivo</b> calcula el recargo que deja el margen justo en la meta del proyecto; <b>Deshacer</b> vuelve a los valores que ingresaste a mano.</p>
      <p>Los valores por partida se redondean ${MONEDAS[monedaDe(p)].decimales ? 'al centavo' : 'al peso'} (precio unitario × cantidad) para que la cotización cuadre.</p>`;
    return `
      <div class="print-only print-head">
        <img src="assets/logo-quempin.png" alt="QUEMPIN Soluciones Energéticas">
        <div style="text-align:right"><b>${esc(p.codigo)} · v${esc(p.version)}</b><br>${esc(p.titulo)}<br>${esc([p.cliente, p.responsable, fechaCorta(p.fecha)].filter(Boolean).join(' · '))}</div>
      </div>
      ${state.imprimir ? '' : pasoHead('resumen', ayuda)}
      <div id="res-aviso"></div>
      <div class="eq" id="res-top" aria-label="Cómo se forma el precio"></div>

      <section class="section" id="utilidad">
        <div class="calc-layout">
          <div class="calc-entradas">
            <div class="tabla-contenedor">
              <div class="util-quick no-print">
                <span class="lbl">Recargo para todas</span>
                <div class="input-affix"><input class="input" id="util-all" type="number" step="any" placeholder="100" aria-label="Recargo en % a aplicar a todas las partidas"><span class="affix">%</span></div>
                <button type="button" class="btn btn-sm" data-act="apply-util" ${nCot ? '' : 'disabled'}>Aplicar</button>
                <span class="grupo-btn">
                  <button type="button" class="btn btn-sm" data-act="util-objetivo" ${nCot ? '' : 'disabled'} data-tip="Calcula el recargo que deja el margen sobre venta justo en el objetivo del proyecto y lo aplica a todas las partidas.">${ICON.target}Llevar al margen objetivo (${esc(nf(mObj))} %)</button>
                  <button type="button" class="btn btn-sm" id="util-undo" data-act="util-deshacer" aria-disabled="true">${ICON.restore}Deshacer</button>
                </span>
              </div>
              <div class="util-gg" role="group" aria-label="Gastos generales e imprevistos que se aplican">
                ${[['aplicaGG', 'gastosGenerales', 'Aplicar gastos generales', S.aplicaGG(p.parametros)], ['aplicaImp', 'imprevistos', 'Aplicar imprevistos', S.aplicaImp(p.parametros)]].map(([k, campo, txt, on]) =>
                  `<label class="check-l"><input type="checkbox" data-f="parametros.${k}" data-t="bool" ${on ? 'checked' : ''}> ${txt} <span class="muted">(${nf(num(p.parametros[campo]))} % del costo directo)</span></label>`).join('')}
                ${info('Desmarcada, el % queda guardado en Datos del proyecto pero no se suma al costo.')}
              </div>
              <table class="tbl util-tbl tbl-apilable">
                <thead><tr><th>Partida</th><th>Utilidad<span class="th-sub">% de recargo, ${simbolo()} fijo o valor final</span></th><th class="num">Utilidad en&nbsp;${simbolo()}</th><th class="num">Margen</th></tr></thead>
                <tbody>${utilRows || '<tr class="empty-row"><td colspan="4">Aún no hay partidas. <button type="button" class="link-btn" data-act="tab" data-tab="partidas">Crear la primera partida</button></td></tr>'}</tbody>
                <tfoot><tr><td>Total</td><td class="small muted" style="font-weight:400">Recargo promedio <span data-c="K:markup" data-fmt="pct"></span></td>
                  <td class="num" data-label="Utilidad en ${simbolo()}" data-c="T:utilidad" data-fmt="clp"></td>
                  <td class="num" data-label="Margen"><span class="dot na" data-sem-total aria-hidden="true"></span><span data-c="K:margen" data-fmt="pct"></span><div class="meta-margen" id="meta-margen"></div></td></tr></tfoot>
              </table>
            </div>
            ${pb ? `<p class="hint-linea"><span class="pcode base">PB</span> La partida base «${esc(pb.descripcion || 'Partida base')}» (<span data-c="P:${pb.uid}:cd" data-fmt="clp"></span>) no va sola en la cotización: ${nCot ? `se divide en partes iguales entre ${nCot === 1 ? 'la partida' : `las ${nCot} partidas`} y cada una aplica su utilidad sobre ese costo` : 'se dividirá entre las partidas que agregues'}.</p>` : ''}
            <div class="eval" id="res-eval"></div>
          </div>
          <aside class="calc-resultados" id="res-precio" aria-label="Valores por partida para la cotización"></aside>
        </div>
      </section>`;
  }

  // ---- Paso 5: evaluación ------------------------------------------------------------
  function viewEvaluacion() {
    const p = state.project;
    const s = p.parametros.sensibilidad;
    const sensRow = (k, label, cls) => `<div class="sens-row">
        <label for="sens-${k}"><span class="swatch ${cls}"></span>${label}</label>
        <input type="range" min="-20" max="50" step="1" data-f="parametros.sensibilidad.${k}" data-t="num" data-sync="sens-${k}" value="${esc(num(s[k]))}" aria-label="Variación de ${label}">
        <div class="input-affix"><input class="input" id="sens-${k}" type="number" step="any" data-f="parametros.sensibilidad.${k}" data-t="num" data-sync="sens-${k}" value="${esc(num(s[k]))}"><span class="affix">%</span></div>
      </div>`;
    const ayuda = `<p>Cada respuesta del veredicto se basa en los indicadores de abajo y en las metas del proyecto (paso 1 → Metas de evaluación).
        Abre «Qué mide y cómo aporta» en cada indicador, o revisa la <a href="#/guia">Guía de uso</a>.</p>
      <p>Verde, ámbar y rojo indican el estado de cada indicador frente a su meta; gris, que es referencial.</p>`;
    const kApu = 'apu-sec';
    return `${state.imprimir ? '<div class="print-salto"></div>' : pasoHead('evaluacion', ayuda, 'Cómo leerla')}
      <section class="section section-first" id="veredicto"><div id="res-veredicto"></div></section>

      <section class="section" id="indicadores">
        <div class="section-head"><h4 class="seccion-titulo">Rentabilidad y presupuesto</h4></div>
        <div id="res-kpis" class="kpi-grid"></div>
      </section>

      <section class="section" id="sensibilidad">
        <div class="section-head"><h4 class="seccion-titulo">Riesgo: ¿cuánto sobrecosto resiste la oferta? ${info('Simula alzas de costo manteniendo el precio ofertado.')}</h4></div>
        <div id="res-kpis-riesgo" class="kpi-grid"></div>
        <div class="calc-layout parejo" style="margin-top:12px">
          <div class="panel">
            ${sensRow('mat', 'Materiales', 'cat-mat')}${sensRow('eq', 'Equipos', 'cat-eq')}${sensRow('mo', 'Mano de obra', 'cat-mo')}${sensRow('otros', 'Otros', 'cat-otros')}
            <button type="button" class="btn btn-sm no-print" data-act="sens-reset">Restablecer (mano de obra +10 %)</button>
            <div class="sens-sesgo no-print" id="sens-sesgo"></div>
          </div>
          <div id="res-sens"></div>
        </div>
      </section>

      <section class="section" id="detalle">
        <details class="plegable-sec" data-open-key="${kApu}" ${state.abiertos.has(kApu) || state.imprimir ? 'open' : ''}>
          <summary><span class="seccion-titulo">Composición del precio y detalle por partida</span><span class="pl-res">con el análisis de precio unitario</span></summary>
          <div class="grid-2 iguales" style="margin-top:12px">
            <div class="panel"><h5 class="panel-t">Proyecto completo</h5><div id="res-comp"></div></div>
            <div class="panel"><h5 class="panel-t">Por partida</h5><div id="res-pbar"></div></div>
          </div>
          <div id="res-partidas" style="margin-top:12px"></div>
        </details>
      </section>`;
  }

  // ---- Seguimiento: lo que sigue después de formular ------------------------------------------
  function viewSeguimiento() {
    const ayuda = `<p>Un proyecto recorre seis etapas, las mismas de la guía del equipo: requerimiento, formulación, cotización, oferta y adjudicación, ejecución y cierre.
        Cada una se hace en una herramienta; aquí se ve en qué va cada una y el botón con lo que sigue.</p>
      <p>Las herramientas se pasan los datos por la carpeta del equipo, sin copiar a mano: la cotización llega a Sistema QUEMPIN, el estado a la Planilla de Ingreso y los costos y la venta al Análisis Financiero.</p>`;
    return `${pasoHead('seguimiento', ayuda, 'Cómo funciona')}
      <section class="section section-first no-print" id="que-sigue">
        <div class="recorrido" id="recorrido"></div>
      </section>`;
  }

  /* Valores para la cotización: precio unitario redondeado al peso (o al centavo en soles,
     dólares y euros) y total de la línea = cantidad × precio unitario, para que la
     cotización cuadre.
     El IVA se calcula sobre la suma de las líneas, como en una factura. */
  function cotizacion() {
    const r = state.result;
    const ivaPct = num(state.project.parametros.iva) / 100;
    const m = monedaDe(state.project);
    const rd = (v) => redondear(v, m);
    const lineas = r.partidas.map((pt) => {
      const pu = pt.cantidad > 0 && ok(pt.pu) ? rd(pt.pu) : null;
      const total = pu !== null ? rd(pu * pt.cantidad) : rd(pt.precio);
      return { pt, pu, total };
    });
    const neto = rd(lineas.reduce((a, l) => a + l.total, 0));
    const iva = rd(neto * ivaPct);
    return { lineas, neto, iva, bruto: rd(neto + iva), dif: rd(neto - r.totals.precioNeto) };
  }

  /* Tabla separada por tabulaciones: al pegarla en Excel o Word queda en columnas */
  function tablaCotizacion() {
    const c = cotizacion();
    const limpio = (x) => String(x || '').replace(/[\t\r\n]+/g, ' ').trim();
    const filas = [['Ítem', 'Partida', 'Cantidad', 'Unidad', 'Precio unitario neto', 'Total neto']];
    const n = (v) => String(v).replace('.', ',');
    c.lineas.forEach(({ pt, pu, total }) => filas.push([pt.code, limpio(pt.descripcion), n(pt.cantidad), limpio(pt.unidad), pu === null ? '' : n(pu), n(total)]));
    filas.push(['', '', '', '', 'Total neto', n(c.neto)]);
    filas.push(['', '', '', '', `IVA ${nf(num(state.project.parametros.iva))} %`, n(c.iva)]);
    filas.push(['', '', '', '', 'Total con IVA', n(c.bruto)]);
    return filas.map((f) => f.join('\t')).join('\r\n');
  }

  const btnCopiar = (v, lbl) => {
    const x = String(redondear(v || 0, monedaDe(state.project))).replace('.', ',');
    return `<button type="button" class="icon-btn copiar no-print" data-act="copiar" data-v="${x}" data-lbl="${esc(lbl)}" aria-label="Copiar ${esc(lbl)}" data-tip="<b>Copiar ${esc(lbl)}</b>Se copia como número sin formato: ${x}">${ICON.copy}</button>`;
  };

  // ---- Deshacer la utilidad aplicada a todas las partidas ------------------------
  const fmtUtil = (x) => (x.utilidadTipo === 'monto' ? dinero(num(x.utilidadValor))
    : x.utilidadTipo === 'final' ? `valor final ${dinero(num(x.utilidadValor))}` : `${nf(num(x.utilidadValor))} %`);
  function undoVigente() {
    const u = state.utilUndo;
    return u && state.project && u.puid === state.project.uid && u.antes.size ? u : null;
  }
  /* Guarda la utilidad ingresada a mano antes de una acción masiva. Si ya había un
     respaldo (dos acciones seguidas), se conserva: lo manual es lo de antes de la primera. */
  function guardarUndo(accion) {
    const p = state.project;
    let u = undoVigente();
    if (!u) { u = { puid: p.uid, antes: new Map() }; state.utilUndo = u; }
    cotizables(p).forEach((pt) => { if (!u.antes.has(pt.uid)) u.antes.set(pt.uid, { utilidadTipo: pt.utilidadTipo, utilidadValor: pt.utilidadValor }); });
    u.accion = accion;
  }
  function pintarDeshacer() {
    const b = $('#util-undo');
    if (!b) return;
    const u = undoVigente();
    b.setAttribute('aria-disabled', u ? 'false' : 'true');
    if (!u) { b.dataset.tip = '<b>Nada que deshacer</b>Se activa después de usar «Aplicar» o «Llevar al margen objetivo».'; return; }
    const lista = state.project.partidas.map((pt) => (u.antes.has(pt.uid) ? `${codP(pt.uid)}: ${fmtUtil(u.antes.get(pt.uid))}` : null)).filter(Boolean);
    const txt = lista.slice(0, 6).join(' · ') + (lista.length > 6 ? ` y ${lista.length - 6} más` : '');
    b.dataset.tip = `<b>Volver a la utilidad ingresada a mano</b>Deshace «${esc(u.accion)}»: ${esc(txt)}`;
  }

  /* Pinta los resultados de los pasos 4 y 5: solo los contenedores que existen en la vista */
  function refreshResumen() {
    if (!$('#res-top') && !$('#res-kpis')) return;
    const r = state.result;
    const t = r.totals, k = r.kpis, st = r.status;
    const par = state.project.parametros;
    const hasGG = t.gg > 0 || t.imp > 0 || S.pctGG(par) > 0 || S.pctImp(par) > 0;
    const mObj = num(par.margenObjetivo) / 100, mMin = num(par.margenMinimo) / 100;
    const meta = num(par.metaUtilidadDH);
    const pctShort = (x) => pct(x).replace(',0 ', ' ');
    const semMargen = (m) => (!ok(m) ? 'na' : m >= mObj ? 'ok' : m >= mMin ? 'warn' : 'bad');
    const ws = r.warnings;
    const nErr = ws.filter((w) => w.level === 'error').length;
    const nWarn = ws.filter((w) => w.level === 'warn').length;
    const put = (id, html) => { const el = $('#' + id); if (el) el.innerHTML = html; return !!el; };
    const medMargen = () => medidor({ v: Math.max(0, k.margen), max: Math.max(0.6, Math.ceil((k.margen + 0.05) * 10) / 10), fill: st.margen, fmt: pctShort, label: 'Margen frente a las metas',
      ticks: [{ at: mMin, dash: true, show: true, tip: `Mínimo ${pct(mMin)}` }, { at: mObj, show: true, tip: `Objetivo ${pct(mObj)}` }] });
    const um = num(par.umbralAjustado || 95) / 100;
    const medComp = () => medidor({ v: k.competitividad, max: Math.max(1.2, Math.ceil(k.competitividad * 10) / 10), fill: st.competitividad, fmt: pctShort, label: 'Competitividad frente al presupuesto',
      ticks: [{ at: um, dash: true, tip: `Ajustada desde ${pct(um)}` }, { at: 1, show: true, tip: '100 % del presupuesto' }] });
    const linkDatos = (txt) => `<button type="button" class="link-btn" data-act="tab" data-tab="ficha">${txt}</button>`;
    // Trato directo o formulación general: no hay un presupuesto con que competir (2026-10-27)
    const sinPpto = S.conPresupuesto(state.project) ? '' : S.categoriaDe(state.project);

    // Aviso arriba cuando hay alertas
    put('res-aviso', nErr || nWarn ? `<div class="aviso ${nErr ? 'bad' : 'warn'} no-print">
        <span class="ico" aria-hidden="true">${nErr ? '✖' : '▲'}</span>
        <span class="motivo">${nErr
          ? `<b>${plural(nErr, 'error', 'errores')}:</b> hay costos que no se están sumando al precio${nWarn ? ` (y ${plural(nWarn, 'aviso')})` : ''}.`
          : `<b>${plural(nWarn, 'aviso')}</b> por revisar.`} Revísalos antes de copiar los valores a la cotización.</span>
        <button type="button" class="ir" data-menu="alertas" aria-haspopup="menu" aria-expanded="false">Ver y corregir →</button>
      </div>` : '');

    // Precio de la oferta: costo + utilidad = precio neto (el IVA está en los valores por partida)
    const eqCard = (cls, label, value, sub, tipText) => `<div class="eq-card ${cls}">
        <div class="l">${label}${tipText ? info(tipText) : ''}</div><div class="v">${value}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
    const op = (c) => `<span class="eq-op" aria-hidden="true">${c}</span>`;
    put('res-top', [
      eqCard('', 'Costo directo', dinero(t.cd), 'Materiales, equipos, mano de obra y otros', KP.byKey.cd.queMide),
      hasGG ? op('+') + eqCard('', 'Gastos generales e imprevistos', dinero(t.gg + t.imp), `${nf(S.pctGG(par))} % + ${nf(S.pctImp(par))} % del costo directo`, KP.byKey.costoTotal.queMide) : '',
      op('+'), eqCard('util', 'Utilidad', dinero(t.utilidad), `Recargo de ${pct(k.markup)} sobre el costo${hasGG ? ' total' : ''}`, KP.byKey.utilidad.queMide),
      op('='), eqCard('hero', 'Precio de venta neto', dinero(t.precioNeto), 'Sin IVA: el monto a ofertar', KP.byKey.precioNeto.queMide)
    ].join(''));

    // Semáforo de margen por partida (contra las metas del proyecto)
    $$('[data-sem-p]', app).forEach((el) => {
      const pt = state.partIdx.get(el.dataset.semP);
      el.className = 'dot ' + semMargen(pt && pt.precio ? pt.utilidad / pt.precio : null);
    });
    pintarDeshacer();

    // Efecto inmediato de la utilidad: semáforo del margen total y, si hay presupuesto, competitividad
    $$('[data-sem-total]', app).forEach((el) => { el.className = 'dot ' + st.margen; });
    // En trozos que no se cortan: la línea se parte entre ellos y no ensancha la columna
    put('meta-margen', [CHIP_TXT.margen[st.margen] || 'Sin datos', `objetivo ${pctShort(mObj)}`, `mínimo ${pctShort(mMin)}`].map((x) => `<span>${esc(x)}</span>`).join(' · '));
    put('res-eval', sinPpto ? `<p class="hint-linea">${esc(sinPpto)}: no hay un presupuesto del mandante con que comparar la oferta.</p>`
      : k.competitividad === null
      ? `<p class="hint-linea">Sin presupuesto del mandante · ${linkDatos('Agregarlo')} ${info('Con el presupuesto del mandante, la evaluación dice si la oferta cabe.')}</p>`
      : `<div class="eval-item s-${st.competitividad}"><div class="eval-top"><span class="eval-n">Frente al presupuesto del mandante</span>${chip(st.competitividad, 'competitividad')}</div>
          <div class="eval-v">${pct(k.competitividad)}<span class="eval-sub">de ${dinero(k.presupuesto)}${par.presupuestoIncluyeIva ? ' (con IVA)' : ''}</span></div>${medComp()}</div>`);

    // Valores por partida, antes de IVA, con botón para copiar cada monto
    if ($('#res-precio')) {
      const cot = cotizacion();
      const filasCot = cot.lineas.map(({ pt, pu, total }) => `<li>
          <span class="pcode">${pt.code}</span>
          <div class="cotiz-nom"><div class="t ${pt.descripcion ? '' : 'muted'}">${esc(pt.descripcion || 'Partida sin descripción')}</div>
            <div class="s">${esc(nf(pt.cantidad))} ${esc(pt.unidad)}${pu !== null && pt.cantidad !== 1
              ? ` × <button type="button" class="copiar-txt" data-act="copiar" data-v="${pu}" data-lbl="${pt.code} · precio unitario" aria-label="Copiar precio unitario de ${pt.code}" data-tip="<b>Copiar precio unitario de ${pt.code}</b>Se copia como número sin formato: ${pu}">${dinero(pu)}</button> cada una` : ''}</div></div>
          <div class="cotiz-v">${dinero(total)}</div>
          ${btnCopiar(total, `${pt.code} · total neto`)}
        </li>`).join('');
      put('res-precio', `<div class="panel cotiz">
          <div class="cotiz-head">
            <div><h4 class="seccion-titulo">Valores para la cotización</h4><p class="cotiz-sub">Por partida, netos (antes de IVA)</p></div>
            <button type="button" class="btn btn-sm no-print" data-act="copiar-tabla" ${cot.lineas.length ? '' : 'disabled'} data-tip="<b>Copiar la tabla completa</b>Partidas, cantidades, precios unitarios y totales, lista para pegar en Excel o Word.">${ICON.copy}Copiar tabla</button>
          </div>
          ${cot.lineas.length ? `<ul class="cotiz-list">${filasCot}</ul>` : '<p class="small muted" style="margin:10px 0">Aún no hay partidas.</p>'}
          <div class="cotiz-tot">
            <div class="fila principal"><span>Total neto</span><span class="v">${dinero(cot.neto)}</span>${btnCopiar(cot.neto, 'total neto')}</div>
            <div class="fila"><span>IVA ${nf(num(par.iva))} %</span><span class="v">${dinero(cot.iva)}</span>${btnCopiar(cot.iva, 'IVA')}</div>
            <div class="fila"><span>Total con IVA <span class="tn">(lo que paga el cliente)</span></span><span class="v">${dinero(cot.bruto)}</span>${btnCopiar(cot.bruto, 'total con IVA')}</div>
          </div>
          ${cot.dif ? `<p class="cotiz-nota">Montos redondeados a pesos por partida (cantidad × precio unitario), por eso difieren en ${dinero(Math.abs(cot.dif))} del precio calculado.</p>` : ''}
        </div>`);
    }

    if (!$('#res-kpis')) return;

    // ---- Evaluación: veredicto en cuatro preguntas ----
    const sv = par.sensibilidad || {};
    const SENS_N = { mat: 'materiales', eq: 'equipos', mo: 'mano de obra', otros: 'otros' };
    const escenario = Object.keys(SENS_N).filter((x) => num(sv[x]) !== 0).map((x) => `${SENS_N[x]} ${num(sv[x]) > 0 ? '+' : ''}${nf(num(sv[x]))} %`);
    const errPrimero = ws.find((w) => w.level === 'error') || ws.find((w) => w.level === 'warn');
    const estNum = nErr ? 'bad' : nWarn ? 'warn' : ok(k.margen) ? 'ok' : 'na';
    const preguntas = [
      { q: '¿Es rentable?', s: st.margen, to: 'indicadores',
        a: { ok: 'Sí: el margen supera el objetivo del proyecto.', warn: 'A medias: el margen está entre el mínimo y el objetivo.', bad: 'No: el margen está bajo el mínimo aceptable. Revisa la utilidad (paso 4).', na: 'Aún no hay precio: completa los costos y la utilidad.' }[st.margen] },
      { q: '¿Resiste sobrecostos?', s: escenario.length ? st.sensibilidad : 'na', to: 'sensibilidad',
        a: !escenario.length ? 'No hay alzas de costo simuladas.' : { ok: `Sí: con ${escenario.join(', ')} el margen se mantiene sobre el mínimo.`, warn: `Con ${escenario.join(', ')} el margen cae bajo el mínimo.`, bad: `No: con ${escenario.join(', ')} el proyecto pierde dinero.`, na: 'Aún no hay precio para simular.' }[st.sensibilidad] },
      // Sin presupuesto con que competir la pregunta no aplica: el veredicto queda en tres
      sinPpto ? null : { q: '¿Cabe en el presupuesto del mandante?', s: st.competitividad, to: 'indicadores',
        a: k.competitividad === null ? `Sin presupuesto informado. ${linkDatos('Agrégalo en Datos del proyecto')}.` : { ok: 'Sí, con holgura.', warn: 'Sí, pero ajustada: está cerca del máximo.', bad: 'No: la oferta excede el presupuesto.' }[st.competitividad] },
      { q: '¿Los números están completos?', s: estNum, to: 'alertas',
        a: nErr ? `No: ${nErr === 1 ? 'un costo no se suma' : `${nErr} costos no se suman`} al precio.${nWarn ? ` Además, ${plural(nWarn, 'aviso')}.` : ''}` : nWarn ? `${plural(nWarn, 'aviso')} por revisar.` : estNum === 'ok' ? 'Sí: todos los costos se suman y cada partida tiene utilidad.' : 'Aún no hay costos.' }
    ].filter(Boolean);
    const peor = preguntas.some((x) => x.s === 'bad') ? 'bad' : preguntas.some((x) => x.s === 'warn') ? 'warn' : preguntas.every((x) => x.s === 'ok' || x.s === 'na') && ok(k.margen) ? 'ok' : 'na';
    const titular = { ok: 'La oferta está lista para enviarse.', warn: 'La oferta se puede enviar, pero revisa los puntos en ámbar.', bad: 'Revisa los puntos en rojo antes de enviar la oferta.', na: 'Completa los costos y la utilidad para evaluar la oferta.' }[peor];
    const EST_T = { ok: 'Bien', warn: 'Revisar', bad: 'Problema', na: 'Sin datos', info: 'Referencial' };
    put('res-veredicto', `<div class="veredicto s-${peor}">
        <div class="ver-titular"><span class="ver-ico" aria-hidden="true">${ICO[peor]}</span>${titular}</div>
        <ul class="ver-lista">${preguntas.map((x) => `<li class="s-${x.s}">
            <span class="chip ${x.s}">${ICO[x.s] || '•'} ${EST_T[x.s]}</span>
            <span class="ver-q">${x.q}</span>
            <span class="ver-a">${x.a}${x.to === 'alertas' ? '' : ` <button type="button" class="ir no-print" data-act="scroll" data-to="${x.to}">Ver detalle</button>`}</span></li>`).join('')}</ul>
        ${ws.length ? `<ul class="lista-atencion en-veredicto" id="alertas">${ws.map((w) => `
          <li><span class="marca ${w.level}" aria-hidden="true"></span><span class="motivo"><span class="visualmente-oculto">${w.level === 'error' ? 'Error: ' : 'Aviso: '}</span>${esc(w.msg)}</span>
          ${w.tab ? `<button type="button" class="ir no-print" data-act="ir" data-tab="${w.tab}" data-uid="${w.uid || ''}">Corregir en ${esc(tabInfo(w.tab).label)} →</button>` : ''}</li>`).join('')}</ul>` : ''}
      </div>`);

    // Indicadores, agrupados por la pregunta que responden
    const kpiCard = (key, value, unit, statusKey, reading, extra) => {
      const d = KP.byKey[key];
      const s = st[statusKey || key] || 'info';
      return `<article class="kpi s-${s}">
        <div class="kpi-top"><div class="kpi-name">${d.nombre}${info(`${d.queMide} Fórmula: ${d.formula}.${d.lectura ? ' ' + d.lectura : ''}`)}</div>${chip(s, statusKey || key)}</div>
        <div class="kpi-value">${value}${unit ? `<span class="unit">${unit}</span>` : ''}</div>
        ${extra || ''}
        <div class="kpi-read">${reading}</div>
      </article>`;
    };
    const compRead = sinPpto ? `${esc(sinPpto)}: no hay un presupuesto con que competir.`
      : k.competitividad === null
      ? `Sin presupuesto · ${linkDatos('Agregarlo')}`
      : `Oferta ${par.presupuestoIncluyeIva ? 'con IVA' : 'neta'} ${dinero(k.precioComparable)} de ${dinero(k.presupuesto)}`;
    put('res-kpis', [
      kpiCard('margen', pct(k.margen), '', 'margen',
        ok(k.margen) ? `Recargo de ${pct(k.markup)} sobre el costo` : 'Sin ventas aún.',
        ok(k.margen) ? medMargen() : ''),
      kpiCard('rentDH', dinero(k.rentDH), 'por día-hombre', 'rentDH',
        ok(k.rentDH) ? `${nf(k.dh)} días-hombre · venta ${dinero(k.ventaDH)} por día-hombre${meta > 0 ? ` · meta ${dinero(meta)}` : ` · ${linkDatos('Definir meta')}`}` : 'No hay días-hombre registrados.',
        ok(k.rentDH) && meta > 0 ? medidor({ v: k.rentDH, max: Math.max(meta * 1.5, k.rentDH * 1.1), fill: st.rentDH, fmt: (x) => dinero(x), label: 'Utilidad por día-hombre frente a la meta',
          ticks: [{ at: meta * 0.8, dash: true, tip: `80 % de la meta: ${dinero(meta * 0.8)}` }, { at: meta, show: true, tip: `Meta ${dinero(meta)}` }] }) : ''),
      kpiCard('competitividad', k.competitividad === null ? '—' : pct(k.competitividad), k.competitividad === null ? '' : 'del presupuesto', 'competitividad', compRead,
        k.competitividad === null ? '' : medComp())
    ].join(''));
    put('res-kpis-riesgo', [
      kpiCard('holguraMO', pct(k.holguraMO), '', 'holguraMO',
        ok(k.holguraMO) ? 'Alza de la mano de obra que resiste sin perder dinero' : 'No hay costo de mano de obra.'),
      kpiCard('incidenciaMO', pct(k.incidenciaMO), 'del precio', 'incidenciaMO',
        ok(k.incidenciaMO) ? `${pct(t.cd ? t.mo / t.cd : null)} del costo directo` : '—',
        ok(k.incidenciaMO) ? `<div class="stack barra-kpi" role="img" aria-label="Peso de la mano de obra en el precio">${k.incidenciaMO > 0 ? `<div class="seg cat-mo" style="flex:${k.incidenciaMO} 1 0"></div>` : ''}<div class="seg resto" style="flex:${Math.max(0, 1 - k.incidenciaMO)} 1 0"></div></div>` : '')
    ].join(''));

    // Sensibilidad: oferta actual frente al escenario simulado (el precio se mantiene)
    const sd = KP.byKey.sensibilidad;
    const signo = (v, f) => (!ok(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v))}`);
    const dMargen = ok(k.sensMargen) && ok(k.margen) ? Math.round((k.sensMargen - k.margen) * 1000) / 10 : null;
    put('res-sens', `<div class="panel">
        <table class="comp-tbl">
          <thead><tr><th></th><th class="num">Oferta actual</th><th class="num">Con el escenario</th><th class="num">Diferencia</th></tr></thead>
          <tbody>
            <tr><td>Costo total</td><td class="num">${dinero(t.costoTotal)}</td><td class="num">${dinero(t.costoTotal + k.sensDeltaCosto)}</td><td class="num">${signo(k.sensDeltaCosto, dinero)}</td></tr>
            <tr><td>Utilidad</td><td class="num">${dinero(t.utilidad)}</td><td class="num">${dinero(k.sensUtilidad)}</td><td class="num">${signo(k.sensVarUtilidad, pct)}</td></tr>
            <tr class="clave"><td>Margen sobre venta</td><td class="num">${pct(k.margen)}</td><td class="num tone-${st.sensibilidad}">${pct(k.sensMargen)}</td><td class="num">${dMargen === null ? '—' : signo(dMargen, (x) => `${nf(x)} puntos`)}</td></tr>
          </tbody>
        </table>
        <p class="sens-lectura"><span class="sens-chip" tabindex="0" data-tip="${esc(sd.lectura)}" aria-label="${esc(sd.lectura)}">${chip(st.sensibilidad, 'sensibilidad')}</span>
          <span>${escenario.length && ok(k.sensVarUtilidad) ? `La utilidad cae ${pct(Math.abs(k.sensVarUtilidad))}.` : 'Mueve los controles para simular un alza.'}</span></p>
      </div>`);

    // Composición del precio: proyecto completo
    const segs = [
      { ...CATS[0], v: t.mat }, { ...CATS[1], v: t.eq }, { ...CATS[2], v: t.mo }, { ...CATS[3], v: t.otros },
      { ...CATS[4], v: t.gg + t.imp }, { ...CATS[5], v: t.utilidad }
    ].filter((sg) => sg.k !== 'gg' || hasGG);
    const base = segs.reduce((a, sg) => a + Math.max(0, sg.v), 0);
    const bar = base > 0 ? `<div class="stack lg" role="img" aria-label="Composición del precio neto">${segs.filter((sg) => sg.v > 0).map((sg) =>
      `<div class="seg ${sg.cls}" style="flex:${sg.v} 1 0" data-tip="<b>${esc(sg.n)}</b>${esc(dinero(sg.v))} · ${esc(pct(t.precioNeto ? sg.v / t.precioNeto : null))} del precio neto"></div>`).join('')}</div>` : '';
    put('res-comp', base > 0 ? `${bar}
      <ul class="leyenda-comp">${segs.filter((sg) => sg.v).map((sg) => `<li><span class="swatch ${sg.cls}" aria-hidden="true"></span><span class="n">${sg.n}</span><span class="v">${dinero(sg.v)}</span><span class="p">${pct(t.precioNeto ? sg.v / t.precioNeto : null)}</span></li>`).join('')}</ul>
      ${t.utilidad < 0 ? '<p class="small tone-bad" style="margin:8px 0 0;font-weight:700">La utilidad es negativa: el precio no cubre los costos.</p>' : ''}`
      : '<p class="small muted" style="margin:0">Agrega partidas y costos para ver la composición del precio.</p>');

    // Composición del precio: por partida, con la misma paleta
    const maxP = r.partidas.reduce((a, pt) => Math.max(a, pt.precio), 0);
    put('res-pbar', r.partidas.length && maxP > 0 ? r.partidas.map((pt) => {
      const vals = [
        { ...CATS[0], v: pt.mat }, { ...CATS[1], v: pt.eq }, { ...CATS[2], v: pt.mo }, { ...CATS[3], v: pt.otros },
        { ...CATS[4], v: pt.ggimp }, { ...CATS[5], v: pt.utilidad }
      ].filter((x) => x.v > 0);
      const tot = vals.reduce((a, x) => a + x.v, 0);
      return `<div class="pbar">
        <div class="nom" title="${esc(pt.descripcion)}"><span class="pcode">${pt.code}</span><span>${esc(pt.descripcion || 'Sin descripción')}</span></div>
        <div class="pista"><div class="stack" style="width:${tot > 0 ? Math.max(2, (tot / maxP) * 100) : 0}%">${vals.map((x) =>
          `<div class="seg ${x.cls}" style="flex:${x.v} 1 0" data-tip="<b>${esc(pt.code)} · ${esc(x.n)}</b>${esc(dinero(x.v))} · ${esc(pct(pt.precio ? x.v / pt.precio : null))} de la partida"></div>`).join('')}</div></div>
        <div class="val">${dinero(pt.precio)}</div>
      </div>`;
    }).join('') : '<p class="small muted" style="margin:0">Agrega partidas con costos para comparar su precio.</p>');

    // Detalle por partida (con análisis de precio unitario). Con gastos generales o imprevistos, su columna: sin ella,
    // costo directo + utilidad no daba el precio neto. La utilidad por día-hombre de cada partida (observación del
    // equipo, 2026-11-04), con el semáforo de la meta del proyecto; «—» en una partida sin mano de obra.
    const nomGG = nombreGGImp(par);
    const nCols = 14 + (nomGG ? 1 : 0);
    const semDH = (v) => (!ok(v) ? 'na' : !(meta > 0) ? 'info' : v >= meta ? 'ok' : v >= meta * 0.8 ? 'warn' : 'bad');
    const celdaDH = (v) => `<td class="num">${ok(v) ? `<span class="dot ${semDH(v)}" aria-hidden="true"></span>${dinero(v)}` : '—'}</td>`;
    const rowsP = r.partidas.map((pt) => {
      const open = state.apuOpen.has(pt.uid) || state.imprimir;
      const apu = open ? `<tr class="apu-row"><td colspan="${nCols}"><div class="apu-panel">${apuTable(pt)}</div></td></tr>` : '';
      return `<tr>
        <td><button type="button" class="apu-toggle" data-act="apu" data-uid="${pt.uid}" aria-expanded="${open}" aria-label="Ver el análisis de precio unitario de ${pt.code}">${ICON.chevR}</button></td>
        <td class="code">${pt.code}</td><td>${esc(pt.descripcion || '—')}</td><td class="num">${nf(pt.cantidad)} ${esc(pt.unidad)}</td>
        <td class="num">${dinero(pt.mat)}</td><td class="num">${dinero(pt.eq)}</td><td class="num">${dinero(pt.mo)}</td><td class="num">${dinero(pt.otros)}</td>
        <td class="num"><b>${dinero(pt.cd)}</b></td>${nomGG ? `<td class="num">${dinero(pt.ggimp)}</td>` : ''}<td class="num">${dinero(pt.utilidad)}</td>${celdaDH(pt.dh > 0 ? pt.utilidad / pt.dh : null)}<td class="num"><b>${dinero(pt.precio)}</b></td>
        <td class="num">${dinero(pt.pu)}</td><td class="num">${pct(pt.pctPrecio)}</td>
      </tr>${apu}`;
    }).join('');
    // El cuadro de color va pegado a la primera palabra: el encabezado se parte en las demás
    const th = (c, l) => { const [w, ...rest] = l.split(' '); return `<th class="num"><span class="nw"><span class="swatch ${c}" style="width:9px;height:9px;margin-right:5px;vertical-align:0"></span>${w}</span>${rest.length ? ' ' + rest.join(' ') : ''}</th>`; };
    const thGG = !nomGG ? '' : th('cat-gg', nomGG === 'gastos generales e imprevistos' ? 'Gastos generales<span class="th-sub">e imprevistos</span>' : nomGG.charAt(0).toUpperCase() + nomGG.slice(1));
    put('res-partidas', `<div class="tabla-contenedor"><table class="tbl tbl-desglose" style="min-width:1060px">
      <thead><tr><th><span class="visualmente-oculto">Desplegar</span></th><th>ID</th><th>Partida</th><th class="num">Cantidad</th>${th('cat-mat', 'Materiales')}${th('cat-eq', 'Equipos')}${th('cat-mo', 'Mano de obra')}${th('cat-otros', 'Otros')}
        <th class="num">Costo directo</th>${thGG}${th('cat-util', 'Utilidad')}<th class="num">Utilidad<span class="th-sub">por día-hombre</span></th><th class="num">Precio neto</th><th class="num">Precio unitario</th><th class="num">% del precio</th></tr></thead>
      <tbody>${rowsP || `<tr class="empty-row"><td colspan="${nCols}">Sin partidas.</td></tr>`}</tbody>
      <tfoot><tr><td></td><td></td><td colspan="2">Total</td><td class="num">${dinero(t.mat)}</td><td class="num">${dinero(t.eq)}</td><td class="num">${dinero(t.mo)}</td><td class="num">${dinero(t.otros)}</td>
        <td class="num">${dinero(t.cd)}</td>${nomGG ? `<td class="num">${dinero(t.gg + t.imp)}</td>` : ''}<td class="num">${dinero(t.utilidad)}</td>${celdaDH(k.rentDH)}<td class="num">${dinero(t.precioNeto)}</td><td></td><td class="num">${t.precioNeto ? '100,0 %' : '—'}</td></tr></tfoot>
    </table></div>${r.base && r.base.partes ? `<p class="hint-linea">Los costos de cada partida incluyen su parte de la partida base PB «${esc(r.base.descripcion || 'Partida base')}»: ${dinero(r.base.cd)} ÷ ${r.base.partes} = ${dinero(r.base.cuota)} por partida.</p>` : ''}`);

  }

  function apuTable(pt) {
    const cats = [['materiales', 'Materiales', 'cat-mat'], ['equipos', 'Equipos', 'cat-eq'], ['manoObra', 'Mano de obra', 'cat-mo'], ['otros', 'Otros', 'cat-otros']];
    const p = state.project;
    const byUid = new Map();
    cats.forEach(([k]) => p[k].forEach((it) => byUid.set(it.uid, it)));
    const body = cats.map(([k, label, cls]) => {
      const lines = pt.items[k];
      if (!lines.length) return '';
      return `<tr class="apu-cat"><td colspan="4"><span class="nombre"><span class="swatch ${cls}"></span>${label}</span></td><td class="num">${dinero(lines.reduce((a, l) => a + l.subtotal, 0))}</td></tr>` + lines.map((l) => {
        const it = byUid.get(l.uid) || {};
        const det = k === 'manoObra'
          ? `${nf(l.dhPorUnidadPartida)} días-hombre ${l.reparto ? 'en total' : 'por unidad'}`
          : `${nf(num(it.cantidad))} ${esc(it.unidad || '')} × ${dinero(num(it.costoUnitario))}`;
        const cu = l.reparto ? `${dinero(l.costoPorUnidadPartida)} ÷ ${l.reparto.length} partidas` : `${dinero(l.costoPorUnidadPartida)} por unidad`;
        return `<tr><td class="code">${l.code}</td><td>${esc(l.descripcion || '—')}</td><td>${det}</td><td class="num">${cu}</td><td class="num">${dinero(l.subtotal)}</td></tr>`;
      }).join('');
    }).join('') + (pt.cuotaBase ? (() => {
      // Su parte de la partida base, en partes iguales con las demás partidas
      const b = state.result.base;
      return `<tr class="apu-cat"><td colspan="4"><span class="nombre"><span class="pcode base">PB</span>Parte de la partida base</span></td><td class="num">${dinero(pt.cuotaBase)}</td></tr>
        <tr><td class="code">PB</td><td>${esc(b.descripcion || 'Partida base')}</td><td>${dinero(b.cd)} ÷ ${b.partes} ${b.partes === 1 ? 'partida' : 'partidas'}</td><td class="num">${pt.cantidad > 0 ? `${dinero(pt.cuotaBase / pt.cantidad)} por unidad` : '—'}</td><td class="num">${dinero(pt.cuotaBase)}</td></tr>`;
    })() : '');
    return body ? `<table class="apu-table"><thead><tr><th>ID</th><th>Ítem</th><th>Cantidad por unidad de partida</th><th class="num">Costo por unidad</th><th class="num">Subtotal</th></tr></thead><tbody>${body}</tbody></table>`
      : '<p class="small muted" style="margin:8px 0">Esta partida no tiene costos asociados.</p>';
  }

  // ---------------------------------------------------------------------------
  //  GUÍA DE KPIs
  // ---------------------------------------------------------------------------
  function renderGuide() {
    document.title = 'Guía de uso — Formulación QUEMPIN';
    const paso = (n, titulo, hace, consejo) => `<li class="guia-paso"><span class="gp-n" aria-hidden="true">${n}</span>
      <div><h4>${titulo}</h4><p>${hace}</p>${consejo ? `<p class="gp-tip"><b>Consejo:</b> ${consejo}</p>` : ''}</div></li>`;
    const ref = (d) => `<details class="kpi-ref">
      <summary><span class="kr-n">${d.nombre}</span></summary>
      <dl>
        <dt>Qué mide</dt><dd>${esc(d.queMide)}</dd>
        <dt>Fórmula</dt><dd><span class="formula">${esc(d.formula)}</span></dd>
        <dt>Cómo aporta a la decisión</dt><dd>${esc(d.aporte)}</dd>
        ${d.lectura ? `<dt>Semáforo</dt><dd>${esc(d.lectura)}</dd>` : ''}
        <dt>Origen</dt><dd>${d.origen === 'Nuevo' ? 'Indicador nuevo: no existía en el Excel original.' : `Excel original, ${esc(d.origen)}.`}</dd>
      </dl>
    </details>`;
    app.innerHTML = `<div class="viz-container page">
      <div class="page-head"><div>
        <h2>Guía de uso</h2>
        <p>Cómo formular un proyecto paso a paso y cómo leer su evaluación antes de enviar la oferta.</p>
      </div></div>
      <section>
        <div class="section-head"><h3 class="seccion-titulo">Paso a paso</h3><p>Los mismos pasos que ves arriba al abrir un proyecto.</p></div>
        <ol class="guia-pasos">
          ${paso(1, 'Datos del proyecto', 'Al crear el proyecto eliges la carpeta de su oferta, o la creas ahí mismo con «Crear nueva carpeta»: con el N° de la Planilla de Ingreso, el proyecto trae su título, su ubicación, el presupuesto del mandante y su responsable (el Evaluador de la planilla o, si no tiene, tu usuario: tus iniciales, arriba a la derecha). Completa el cliente y la <b>categoría</b> (licitación, compra ágil, trato directo, cliente privado o formulación general): un trato directo no lleva ID de licitación ni presupuesto con que competir. Si las bases piden anexos, anótalos en <b>Entregables para postular</b> y márcalos a medida que estén listos.', 'los parámetros (IVA, tarifas, metas) ya vienen con los valores habituales; ábrelos solo si este proyecto es distinto.')}
          ${paso(2, 'Partidas', 'Divide el trabajo en partidas con su unidad y cantidad, por ejemplo «3 medidores de 2"». Los costos comunes a todo el trabajo (instalación de faenas, traslados…) van en la <b>partida base</b>: no se cotiza sola y su costo se divide en partes iguales entre las demás partidas.', 'una partida por cada ítem que irá en la cotización.')}
          ${paso(3, 'Costos', 'En Materiales, Equipos, Mano de obra y Otros ingresa lo que necesita <b>una</b> unidad de la partida y elige a qué partida pertenece. La herramienta multiplica por la cantidad.', 'un costo sin partida no se suma al precio: la herramienta lo marca en rojo.')}
          ${paso(4, 'Utilidad y precio', 'Define la utilidad de cada partida (% de recargo, monto fijo o valor final) y copia los valores netos para la cotización.', '«Llevar al margen objetivo» calcula el recargo que deja el margen justo en la meta.')}
          ${paso(5, 'Evaluación', 'Responde cuatro preguntas: ¿es rentable?, ¿resiste sobrecostos?, ¿cabe en el presupuesto?, ¿los números están completos?', 'si todo está en verde, el botón del pie lleva a lo que sigue: preparar la cotización en Sistema QUEMPIN. Desde ahí, la pestaña «Seguimiento» acompaña la oferta hasta su ejecución.')}
        </ol>
      </section>
      ${QF() ? `<section class="section">
        <div class="section-head"><h3 class="seccion-titulo">El recorrido del proyecto</h3><p>Las seis etapas de la pestaña «Seguimiento» de cada proyecto, las mismas de la guía del equipo: la etapa actual va abierta, con lo que sigue y su botón, y las demás se despliegan para ver el detalle. Arriba de los pasos, la línea «Recorrido de la oferta» dice en cuál va; al desplegarla se ven las seis.</p></div>
        <ol class="guia-pasos">${QF().ETAPAS.map((e, i) => paso(i + 1, `${esc(e.titulo)} <span class="tn">· ${esc(e.donde)}</span>`, esc(e.hace))).join('')}</ol>
      </section>` : ''}
      <section class="section">
        <div class="section-head"><h3 class="seccion-titulo">Cómo leer la evaluación</h3></div>
        <div class="panel">
          <ul class="guia-lectura">
            <li><strong>¿Es rentable?</strong> Margen frente a las metas; utilidad por día-hombre si las cuadrillas son el recurso escaso.</li>
            <li><strong>¿Resiste sobrecostos?</strong> Simula alzas: si la mano de obra pesa mucho y su holgura es baja, un atraso se come la utilidad.</li>
            <li><strong>¿Cabe en el presupuesto?</strong> Sobre 100 % hay que revisar alcance o utilidad; muy por debajo, quizás se puede subir el precio.</li>
            <li><strong>¿Los números están completos?</strong> Un costo sin partida no suma: corrige las alertas antes de exportar.</li>
          </ul>
          <p class="small muted" style="margin:12px 0 0">Verde, ámbar y rojo indican el estado frente a la meta; gris, que el indicador es referencial.</p>
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h3 class="seccion-titulo">Indicadores</h3><p>Abre cada uno para ver su fórmula y cómo aporta a la decisión.</p></div>
        <div class="guia-ref">
          <div><h4 class="panel-t">Resultado económico</h4>${KP.KPIS.filter((d) => d.grupo === 'economico').map(ref).join('')}</div>
          <div><h4 class="panel-t">Indicadores de evaluación</h4>${KP.KPIS.filter((d) => d.grupo === 'indicador').map(ref).join('')}</div>
        </div>
      </section>
      <section class="section">
        <div class="section-head"><h3 class="seccion-titulo">Colores de los gráficos</h3></div>
        <div class="leyenda-inline" style="margin:0;font-size:13px">${CATS.map((c) => `<span><span class="swatch ${c.cls}" style="width:14px;height:14px"></span>${c.n}</span>`).join('')}</div>
      </section>
    </div>`;
  }

  // ---------------------------------------------------------------------------
  //  Edición de datos
  // ---------------------------------------------------------------------------
  function getPath(o, path) { return path.split('.').reduce((a, k) => (a === null || a === undefined ? undefined : a[k]), o); }
  function setPath(o, path, v) {
    const ks = path.split('.');
    let cur = o;
    for (let i = 0; i < ks.length - 1; i++) { if (typeof cur[ks[i]] !== 'object' || cur[ks[i]] === null) cur[ks[i]] = {}; cur = cur[ks[i]]; }
    cur[ks[ks.length - 1]] = v;
  }
  function readVal(el) {
    if (el.dataset.t === 'bool') return el.checked;
    if (el.dataset.t === 'bool01') return el.value === '1';
    if (el.dataset.t === 'num') { const n = parseFloat(el.value); return Number.isFinite(n) ? n : ''; }
    return el.value;
  }
  function findItem(list, uid) { return state.project[list].find((x) => x.uid === uid); }

  /* Mover filas de costo a otra categoría (pedido del usuario, 2026-11-26). Materiales, equipos y
     otros tienen las mismas columnas: la fila pasa tal cual. La mano de obra se cuenta en personas y
     días: al salir de ella, su costo por unidad de partida queda como costo unitario (cantidad 1); al
     entrar, conserva descripción y partida, y las personas y días quedan por completar. */
  const MO_CAMPOS = ['n1p', 'n1d', 'n2p', 'n2d', 'n3p', 'n3d'];
  function costoMOUnitario(p, it) {
    const par = p.parametros || {};
    const t = [num(par.tarifaN1), num(par.tarifaN2), num(par.tarifaN3)];
    return num(it.n1p) * num(it.n1d) * t[0] + num(it.n2p) * num(it.n2d) * t[1] + num(it.n3p) * num(it.n3d) * t[2];
  }
  function convertirFila(p, it, desde, hacia) {
    const c = Object.assign({}, it);
    if (Array.isArray(c.partidas)) c.partidas = c.partidas.slice();
    if (desde === 'manoObra' && hacia !== 'manoObra') {
      const costo = costoMOUnitario(p, it);
      MO_CAMPOS.forEach((k) => delete c[k]);
      Object.assign(c, { unidad: S.UNIDAD_DEFECTO, cantidad: 1, costoUnitario: Math.round(costo * 100) / 100 });
    } else if (hacia === 'manoObra' && desde !== 'manoObra') {
      ['unidad', 'cantidad', 'costoUnitario', 'enlace'].forEach((k) => delete c[k]);
      MO_CAMPOS.forEach((k) => { c[k] = 0; });
    }
    return c;
  }
  async function moverACategoria(desde, uids, hacia) {
    const p = state.project;
    if (!DETALLE[desde] || !DETALLE[hacia] || desde === hacia) return;
    const set = new Set(uids);
    const filas = p[desde].filter((x) => set.has(x.uid));
    if (!filas.length) return;
    // A mano de obra no pasa el costo unitario: se avisa antes si alguna fila lo tiene
    if (hacia === 'manoObra' && filas.some((x) => num(x.costoUnitario) > 0)) {
      const v = await ask({
        title: 'Mover a Mano de obra',
        body: `<p>La mano de obra se calcula con personas y días por nivel. El costo unitario ${filas.length === 1 ? 'de la fila no pasa' : 'de las filas no pasa'}: queda${filas.length === 1 ? '' : 'n'} con la descripción y la partida, para completar personas y días. Ctrl+Z lo deshace.</p>`,
        buttons: [{ label: 'Cancelar', left: true }, { label: 'Mover', value: 'si' }]
      });
      if (v !== 'si') return;
    }
    const nuevas = filas.map((x) => convertirFila(p, x, desde, hacia));
    p[desde] = p[desde].filter((x) => !set.has(x.uid));
    p[hacia] = p[hacia].concat(nuevas);
    if (state.sel[desde]) uids.forEach((u) => state.sel[desde].delete(u));
    recalc(); renderTab(); scheduleSave();
    const codigos = nuevas.map((x) => (state.lineIdx.get(x.uid) || {}).code).filter(Boolean);
    const n = nuevas.length;
    toast(`${n === 1 ? 'Movida' : `${n} filas movidas`} a ${DETALLE[hacia].titulo}${codigos.length ? ` (${codigos.slice(0, 4).join(', ')}${codigos.length > 4 ? '…' : ''})` : ''}. Ctrl+Z lo deshace.`, false, 4000);
  }
  function itemsMover(desde, extra) {
    return COSTOS.filter((k) => k !== desde).map((k) => Object.assign({
      icon: ICON.enviar, title: DETALLE[k].titulo, act: 'mover-cat', list: desde, to: k,
      desc: k === 'manoObra' ? 'Queda por completar personas y días' : desde === 'manoObra' ? 'Su costo pasa como costo unitario' : ''
    }, extra));
  }

  /* Copiar costos y pegarlos en otro proyecto (pedido del usuario, 2026-11-26). Lo copiado queda en este
     navegador (clave propia del Formulador), así sirve en otro proyecto y en otra pestaña. Cada fila lleva
     el nombre de su partida: al pegar, por omisión, va a la partida que se llama igual en el destino. */
  const CLAVE_COPIADOS = 'quempin_fp_costos_copiados';
  function leerCopiados() {
    try {
      const c = JSON.parse(localStorage.getItem(CLAVE_COPIADOS) || 'null');
      return c && DETALLE[c.list] && Array.isArray(c.filas) && c.filas.length ? c : null;
    } catch (e) { return null; }
  }
  function copiarCostos(list, uids) {
    const p = state.project;
    if (!p || !DETALLE[list]) return;
    const set = new Set(uids);
    const filas = p[list].filter((x) => set.has(x.uid));
    if (!filas.length) return;
    const nombre = (u) => { const pt = p.partidas.find((x) => x.uid === u); return pt ? pt.descripcion || '' : ''; };
    const datos = {
      v: 1, list, fecha: new Date().toISOString(),
      origen: { uid: p.uid, codigo: p.codigo || '', version: p.version, titulo: p.titulo || '' },
      filas: filas.map((x) => {
        const c = JSON.parse(JSON.stringify(x));
        delete c.uid;
        c._partidas = partidasDe(x).map(nombre);
        delete c.partida; delete c.partidas;
        return c;
      })
    };
    try { localStorage.setItem(CLAVE_COPIADOS, JSON.stringify(datos)); } catch (e) { toast('No se pudo copiar: el navegador no tiene espacio.', true); return; }
    pintarPegarCopiados();
    const n = filas.length;
    toast(`${n === 1 ? 'Copiada 1 fila' : `Copiadas ${n} filas`} de ${DETALLE[list].titulo.toLowerCase()}. Abre otro proyecto y usa «Pegar ${n} copiad${n === 1 ? 'a' : 'as'}» o Ctrl+V.`, false, 4500);
  }
  function botonPegarCopiados() {
    const c = leerCopiados();
    if (!c || !state.project) return '';
    const n = c.filas.length;
    const que = DETALLE[c.list].titulo.toLowerCase();
    const de = c.origen.uid === state.project.uid ? 'este proyecto' : `${c.origen.codigo || 'otro proyecto'}${c.origen.version ? ` v${c.origen.version}` : ''}`;
    return `<button type="button" class="btn btn-sm" data-act="pegar-copiados" data-tip="<b>Pegar lo copiado</b>${n} de ${esc(que)}, copiad${n === 1 ? 'a' : 'as'} de ${esc(de)}. Ctrl+V también.">${ICON.copy}Pegar ${n} ${n === 1 ? 'copiada' : 'copiadas'}${state.tab !== c.list ? ` (${esc(que)})` : ''}</button>`;
  }
  /* Repinta solo el botón (otra pestaña copió algo): no redibuja la tabla ni quita el foco */
  function pintarPegarCopiados() {
    const span = $('#pegar-copiados');
    if (span) span.innerHTML = botonPegarCopiados();
  }
  window.addEventListener('storage', (e) => { if (e.key === CLAVE_COPIADOS) pintarPegarCopiados(); });

  async function pegarCopiados() {
    const p = state.project;
    const c = leerCopiados();
    if (!p || !c) return;
    const list = c.list;
    const cfg = DETALLE[list];
    if (state.tab !== list) goTab(list);
    const porNombre = new Map();
    p.partidas.forEach((pt) => { const k = norm(pt.descripcion).trim(); if (k && !porNombre.has(k)) porNombre.set(k, pt.uid); });
    const destino = (nombres) => (nombres || []).map((s) => porNombre.get(norm(s).trim())).filter(Boolean);
    const calzan = c.filas.filter((x) => destino(x._partidas).length).length;
    const f = state.filtro[list];
    const porOmision = f && f !== '__none__' ? f : '__origen__';
    const muestra = c.filas.slice(0, 8);
    const de = c.origen.uid === p.uid ? 'este mismo proyecto' : [c.origen.codigo, c.origen.titulo].filter(Boolean).join(' · ') || 'otro proyecto';
    const v = await ask({
      title: `Pegar ${c.filas.length === 1 ? '1 fila' : `${c.filas.length} filas`} en ${cfg.titulo.toLowerCase()}`,
      wide: true,
      body: `<p class="pg-origen">Copiadas de <b>${esc(de)}</b>.</p>
        <div class="campo"><label for="pc-partida">Partida ${info('Por omisión, cada fila va a la partida de este proyecto que se llama igual que la de origen. Las que no calzan quedan sin partida, para elegirla después.')}</label>
          <select class="select" id="pc-partida">
            <option value="__origen__" ${porOmision === '__origen__' ? 'selected' : ''}>La que se llama igual que la de origen (${calzan} de ${c.filas.length} calzan)</option>
            ${p.partidas.map((pt) => `<option value="${pt.uid}" ${pt.uid === porOmision ? 'selected' : ''}>${codP(pt.uid)} · ${esc(pt.descripcion || 'Sin descripción')}</option>`).join('')}
            <option value="">Sin partida (elegirla después)</option>
          </select></div>
        <div class="tabla-contenedor"><table class="tbl pg-tabla"><thead><tr><th>Descripción</th><th>Partida de origen</th></tr></thead>
        <tbody>${muestra.map((x) => `<tr><td>${esc(x.descripcion || 'Sin descripción')}</td><td>${esc((x._partidas || []).join(' + ') || '—')}</td></tr>`).join('')}</tbody></table></div>
        ${c.filas.length > muestra.length ? `<p class="hint">…y ${plural(c.filas.length - muestra.length, 'fila')} más.</p>` : ''}`,
      buttons: [{ label: 'Olvidar lo copiado', value: 'olvidar', left: true }, { label: 'Cancelar' }, { label: 'Pegar', value: 'ok', primary: true }]
    });
    if (v === 'olvidar') {
      try { localStorage.removeItem(CLAVE_COPIADOS); } catch (e) { /* sin acceso: no hay nada que olvidar */ }
      pintarPegarCopiados();
      toast('Listo: ya no hay costos copiados.');
      return;
    }
    if (v !== 'ok') return;
    const elegida = $('#pc-partida') ? $('#pc-partida').value : porOmision;
    const nuevas = c.filas.map((x) => {
      const it = Object.assign(cfg.factory(''), JSON.parse(JSON.stringify(x)), { uid: S.uid() });
      delete it._partidas;
      const uids = elegida === '__origen__' ? [...new Set(destino(x._partidas))] : elegida ? [elegida] : [];
      it.partida = uids[0] || '';
      if (uids.length > 1) it.partidas = uids;
      return it;
    });
    p[list].push(...nuevas);
    recalc();
    renderTab();
    nuevas.forEach((it) => flashRow(it.uid));
    scheduleSave();
    const sin = nuevas.filter((x) => !x.partida).length;
    toast(`${plural(nuevas.length, 'fila pegada', 'filas pegadas')} en ${cfg.titulo.toLowerCase()}${sin ? ` · ${sin} sin partida: elígela en cada fila` : ''}. Ctrl+Z lo deshace.`, false, 4500);
  }
  function focusKeyOf(el) {
    if (!el || !el.dataset) return null;
    if (el.dataset.list && el.dataset.uid) return `[data-list="${el.dataset.list}"][data-uid="${el.dataset.uid}"][data-k="${el.dataset.k}"]${el.type === 'radio' ? ':checked' : ''}`;
    if (el.dataset.f) return `[data-f="${el.dataset.f}"]`;
    if (el.dataset.cat !== undefined && el.dataset.k) return `[data-cat="${el.dataset.cat}"][data-k="${el.dataset.k}"]`;
    return null;
  }
  const escribible = (el) => el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type !== 'radio' && el.type !== 'checkbox');

  function onEdit(e) {
    const el = e.target;
    if (!state.project) {
      const L = state.list;
      // «change» llega al salir del campo, con el valor que «input» ya aplicó: redibujar la lista ahí
      // reemplazaba la fila recién apretada y el clic para abrir el proyecto se perdía (2026-11-13)
      const campo = { 'list-search': 'q', 'list-estado': 'estado', 'list-resp': 'resp', 'list-mes': 'mes', 'list-tipo': 'tipo' }[el.id];
      if (e.type === 'change' && campo && L[campo] === el.value) return;
      if (el.id === 'list-search') L.q = el.value;
      else if (el.id === 'list-estado') L.estado = el.value;
      else if (el.id === 'list-resp') { L.resp = el.value; guardarMisProyectos(el.value === '@yo'); }
      else if (el.id === 'list-mes') L.mes = el.value;
      else if (el.id === 'list-tipo') L.tipo = el.value;
      else return;
      el.classList.toggle('is-set', !!el.value);
      refreshList();
      return;
    }
    if (el.type === 'radio' && e.type === 'input') return; // los radios se procesan en 'change'
    if (e.type === 'change') hist.grupo = null; // al salir del campo, lo que se escriba después es otro paso de Deshacer
    if (el.id === 'f-req') {
      if (e.type === 'change') fijarRequerimiento(el.value);
      return;
    }
    let touched = false;
    if (el.dataset.f) {
      const v = readVal(el);
      if (getPath(state.project, el.dataset.f) === v) return;
      setPath(state.project, el.dataset.f, v);
      touched = true;
      if (el.dataset.sync) $$(`[data-sync="${el.dataset.sync}"]`).forEach((o) => { if (o !== el) o.value = el.value; });
      if (el.dataset.f === 'codigo' || el.dataset.f === 'version') updateCodigoHint();
      if (el.dataset.f === 'parametros.moneda') { recalc(); renderEditor(); scheduleSave(); return; }
      // La categoría muestra u oculta el ID de licitación y el presupuesto del mandante
      if (el.dataset.f === 'categoria') { recalc(); renderTab(focusKeyOf(el)); scheduleSave(); return; }
      // Las casillas de gastos generales e imprevistos cambian lo que dice cada partida bajo su costo
      if (/^parametros\.aplica(GG|Imp)$/.test(el.dataset.f)) { recalc(); renderTab(focusKeyOf(el)); scheduleSave(); return; }
    } else if (el.dataset.list && el.dataset.uid && el.dataset.k) {
      const it = findItem(el.dataset.list, el.dataset.uid);
      if (!it) return;
      const v = readVal(el);
      if (el.dataset.k === 'utilidadTipo' && it.utilidadTipo !== v) {
        // Al cambiar entre %, $ y valor final se conserva el monto de utilidad de la partida
        const pt = state.partIdx.get(it.uid);
        if (pt) {
          if (v === 'monto') it.utilidadValor = redondear(pt.utilidad, monedaDe(state.project));
          else if (v === 'final') it.utilidadValor = redondear(pt.precio, monedaDe(state.project));
          else it.utilidadValor = pt.cd ? Math.round((pt.utilidad / pt.cd) * 1e6) / 1e4 : 0;
        }
      }
      const same = it[el.dataset.k] === v;
      if (!same) it[el.dataset.k] = v;
      // Una partida editada a mano ya no se toca al "Deshacer" una acción masiva
      if (!same && el.dataset.list === 'partidas' && /^utilidad(Tipo|Valor)$/.test(el.dataset.k) && undoVigente()) state.utilUndo.antes.delete(it.uid);
      if (e.type === 'change' && el.hasAttribute('data-rerender')) { recalc(); renderTab(focusKeyOf(el)); scheduleSave(); return; }
      if (same) return;
      touched = true;
    } else if (el.dataset.cat !== undefined && el.dataset.k) {
      const c = state.project.catalogoOtros[+el.dataset.cat];
      if (!c) return;
      c[el.dataset.k] = readVal(el);
      touched = true;
    } else if (el.dataset.filtro && e.type === 'change') {
      // El filtro de partida vale para las 4 categorías de costos (2026-11-10)
      for (const k of Object.keys(state.filtro)) state.filtro[k] = el.value;
      renderTab(`#filtro-${el.dataset.filtro}`);
      return;
    } else if (el.dataset.orden && e.type === 'change') {
      state.orden[el.dataset.orden] = el.value;
      renderTab(`#orden-${el.dataset.orden}`);
      return;
    } else if (el.dataset.buscar) {
      // Se redibuja al dejar de escribir (con miles de filas, redibujar en cada tecla se nota)
      const key = el.dataset.buscar;
      clearTimeout(state.buscarTimer);
      state.buscarTimer = setTimeout(() => {
        const ahora = $(`#buscar-${key}`);
        if (!ahora || !state.project || state.tab !== key) return;
        if (state.buscar[key] === ahora.value) return;
        state.buscar[key] = ahora.value;
        const pos = ahora.selectionStart;
        renderTab();
        const nuevo = $(`#buscar-${key}`);
        if (nuevo) { nuevo.focus(); try { nuevo.setSelectionRange(pos, pos); } catch (er) { /* sin cursor */ } }
      }, e.type === 'change' ? 0 : 180);
      return;
    }
    if (touched) {
      recalc();
      updateCalc();
      scheduleSave(e.type === 'input' && escribible(el) ? focusKeyOf(el) : null);
    }
  }
  app.addEventListener('input', onEdit);
  app.addEventListener('change', onEdit);

  // Recuerda qué explicaciones y secciones plegables están abiertas
  app.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.dataset) return;
    if (d.id === 'pend-sec') {   // Pendientes del equipo: abierta o plegada, recordada en este navegador
      pend.abierta = d.open;
      try { localStorage.setItem(CLAVE_PEND_ABIERTA, d.open ? '1' : '0'); } catch (err) { /* solo esta vez */ }
      return;
    }
    const set = d.dataset.kpi ? state.kpiOpen : d.dataset.openKey ? state.abiertos : null;
    const key = d.dataset.kpi || d.dataset.openKey;
    if (!set) return;
    if (d.open) set.add(key); else set.delete(key);
    // Plegada, la barra del recorrido no mide nada: al abrirla, la etapa actual queda a la vista
    if (key === ABRE_BARRA && d.open) centrarEtapaActual();
  }, true);

  app.addEventListener('keydown', (e) => {
    const el = e.target;
    // Abrir la lista de unidades con ↓ o Alt+↓
    if (e.key === 'ArrowDown' && el.dataset && el.dataset.k === 'unidad') {
      const b = el.parentElement && el.parentElement.querySelector('[data-picker="unidad"]');
      if (b) { e.preventDefault(); openPicker(b); return; }
    }
    // Filas del listado: Enter abre el proyecto
    if (e.key === 'Enter' && el.matches && el.matches('tr[data-open]')) { abrirFila(el, e.ctrlKey || e.metaKey); return; }
    if ((e.key === 'Enter' || e.key === ' ') && el.matches && el.matches('th[data-sort]')) { e.preventDefault(); sortBy(el.dataset.sort); return; }
    // Enter: baja a la fila siguiente; en la última fila agrega una nueva (excepto en Resumen).
    // Shift+Enter: sube a la fila anterior, como en Excel (pedido de LC, 2026-11-24); en la primera no hace nada.
    if (e.key !== 'Enter' || !el.dataset || !el.dataset.list || el.tagName !== 'INPUT' || el.type === 'radio' || el.type === 'checkbox') return;
    e.preventDefault();
    const rows = $$('tr[data-row]', $('#tab-body')).filter((tr) => $(`[data-k="${el.dataset.k}"]`, tr));
    const idx = rows.indexOf(el.closest('tr'));
    if (e.shiftKey) {
      const prev = idx > 0 ? $(`[data-k="${el.dataset.k}"]`, rows[idx - 1]) : null;
      if (prev) { prev.focus(); if (prev.select) prev.select(); }
      return;
    }
    if (idx >= 0 && idx < rows.length - 1) {
      const next = $(`[data-k="${el.dataset.k}"]`, rows[idx + 1]);
      if (next) { next.focus(); if (next.select) next.select(); }
    } else if (state.tab !== 'resumen') {
      addRow(el.dataset.list, el.dataset.k);
    } else {
      el.blur();
    }
  });

  // "/" enfoca el buscador del listado (como en el Centro de Costos)
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
    const s = $('#list-search');
    if (s) { e.preventDefault(); s.focus(); }
  });

  function flashRow(uid, inmediato) {
    const tr = $(`tr[data-row="${uid}"]`);
    if (!tr) return;
    tr.scrollIntoView({ block: 'center', behavior: inmediato ? 'auto' : 'smooth' });
    tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash');
  }

  function addRow(list, focusField) {
    const p = state.project;
    let it;
    // La fila nueva, vacía, no calzaría con la búsqueda y quedaría oculta
    if (state.buscar && state.buscar[list]) state.buscar[list] = '';
    if (list === 'partidas') {
      it = S.newPartida();
      const last = cotizables(p).pop(); // la utilidad de la partida anterior (la base no tiene)
      // Un valor final no se copia: en cero dejaría la partida nueva con precio $0
      if (last) { it.utilidadTipo = last.utilidadTipo === 'final' ? 'monto' : last.utilidadTipo; it.utilidadValor = last.utilidadTipo === 'pct' ? last.utilidadValor : 0; }
    } else if (list === 'entregables') {
      // La lista nace con el primero; el nuevo, del tipo del anterior (suelen venir por grupos)
      if (!Array.isArray(p.entregables)) p.entregables = [];
      const ult = p.entregables[p.entregables.length - 1];
      it = S.newEntregable(ult && ult.tipo);
      state.abiertos.add('f-entregables');
    } else {
      const f = state.filtro[list];
      it = DETALLE[list].factory(f && f !== '__none__' ? f : (p.partidas.length === 1 ? p.partidas[0].uid : ''));
    }
    p[list].push(it);
    recalc();
    renderTab(`[data-list="${list}"][data-uid="${it.uid}"][data-k="${focusField || (list === 'entregables' ? 'nombre' : 'descripcion')}"]`);
    flashRow(it.uid);
    scheduleSave();
  }

  /* «Pegar desde Excel» (js/pegar.js, 2026-10-14): filas de una planilla de formulación antigua, de
     cualquier Excel o de la cotización del tablero del Cotizador Histórico, con vista previa. Todas van a
     la partida que se elija; la cantidad es por una unidad de la partida, como en la tabla. */
  async function pegarFilas(list) {
    const p = state.project;
    const cfg = DETALLE[list];
    if (!p || !cfg || !window.QPegar) return;
    const f = state.filtro[list];
    const porOmision = f && f !== '__none__' ? f : (p.partidas.length ? p.partidas[0].uid : '');
    const iva = num(p.parametros.iva);
    let leido = { filas: [] };
    const prom = ask({
      title: `Pegar ${cfg.titulo.toLowerCase()} desde Excel`,
      wide: true,
      body: `<div class="campo"><label for="pg-texto">Filas copiadas ${info('Cópialas en Excel (una planilla de formulación, una lista de materiales o la cotización del Cotizador Histórico) y pégalas aquí. Se reconocen descripción, unidad, cantidad y costo unitario, con o sin encabezados.')}</label>
          <textarea class="textarea pg-texto" id="pg-texto" rows="6" spellcheck="false" placeholder="Pega aquí (Ctrl+V)"></textarea></div>
        <div class="fila-campos pg-opciones">
          <div class="campo"><label for="pg-partida">Partida ${info('La cantidad es por una unidad de la partida, como en la tabla: la herramienta la multiplica por la cantidad de la partida.')}</label>
            <select class="select" id="pg-partida">${p.partidas.map((pt) => `<option value="${pt.uid}" ${pt.uid === porOmision ? 'selected' : ''}>${codP(pt.uid)} · ${esc(pt.descripcion || 'Sin descripción')}</option>`).join('')}<option value="" ${porOmision ? '' : 'selected'}>Sin partida (elegirla después)</option></select></div>
          <label class="check-l pg-iva"><input type="checkbox" id="pg-iva"> Los costos incluyen IVA: dejarlos netos (÷ ${nf(1 + iva / 100)})</label>
        </div>
        <div class="pg-previa" id="pg-previa" aria-live="polite"></div>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Agregar las filas', value: 'ok', primary: true }]
    });
    const ta = $('#pg-texto'), previa = $('#pg-previa'), chkIva = $('#pg-iva');
    const boton = $('#modal .modal-foot .btn-primario');
    let ivaTocado = false;
    const pintarPrevia = () => {
      leido = window.QPegar.interpretar(ta.value);
      if (!ivaTocado && leido.conIva !== null) chkIva.checked = leido.conIva;
      const n = leido.filas.length;
      boton.disabled = !n;
      boton.textContent = n ? `Agregar ${plural(n, 'fila')}` : 'Agregar las filas';
      if (!ta.value.trim()) { previa.innerHTML = ''; return; }
      if (!n) { previa.innerHTML = '<p class="pg-aviso">No se reconoció ninguna fila: copia celdas con al menos la descripción.</p>'; return; }
      const div = chkIva.checked ? 1 + iva / 100 : 1;
      const muestra = leido.filas.slice(0, 8);
      previa.innerHTML = `<p class="pg-res"><b>${plural(n, 'fila')}</b> para agregar${leido.omitidas ? ` · ${plural(leido.omitidas, 'fila omitida', 'filas omitidas')} (totales o sin descripción)` : ''}${leido.encabezado ? ' · con encabezados' : ''}</p>
        <div class="tabla-contenedor"><table class="tbl pg-tabla"><thead><tr><th>Descripción</th><th>Unidad</th><th class="num">Cantidad</th><th class="num">Costo unitario${div > 1 ? ' neto' : ''}</th></tr></thead>
        <tbody>${muestra.map((x) => `<tr><td>${esc(x.descripcion)}</td><td>${esc(x.unidad || 'Un.')}</td><td class="num">${nf(x.cantidad)}</td><td class="num">${dinero(x.costoUnitario / div)}</td></tr>`).join('')}</tbody></table></div>
        ${n > muestra.length ? `<p class="hint">…y ${plural(n - muestra.length, 'fila')} más.</p>` : ''}`;
    };
    ta.addEventListener('input', pintarPrevia);
    chkIva.addEventListener('change', () => { ivaTocado = true; pintarPrevia(); });
    pintarPrevia();
    ta.focus();
    const v = await prom;
    if (v !== 'ok' || !leido.filas.length) return;
    const sel = $('#pg-partida');
    const partida = sel ? sel.value : porOmision;
    const div = chkIva.checked ? 1 + iva / 100 : 1;
    const nuevas = leido.filas.map((x) => Object.assign(cfg.factory(partida), {
      descripcion: x.descripcion, unidad: x.unidad || cfg.factory('').unidad, cantidad: x.cantidad,
      costoUnitario: redondear(x.costoUnitario / div, monedaDe(p))
    }));
    p[list].push(...nuevas);
    recalc();
    renderTab();
    nuevas.forEach((it) => flashRow(it.uid));
    scheduleSave();
    toast(`${plural(nuevas.length, 'fila agregada', 'filas agregadas')} a ${cfg.titulo.toLowerCase()}${partida ? ` (${codP(partida)})` : ', sin partida: elígela en cada fila'}.`);
  }
  /* La cotización del carrito del Cotizador Histórico que el Portal trae a este proyecto («Exportar a un
     proyecto…», 2026-10-30): cada fila con la categoría que se le dio allá, y todas en un solo diálogo aunque
     vayan a tablas distintas. Nada se agrega sin este paso. */
  async function traerCostos(filas, origen) {
    const p = state.project;
    if (!p || !filas.length) return;
    const f = state.filtro[state.tab];
    const porOmision = f && f !== '__none__' ? f : (cotizables(p)[0] || p.partidas[0] || {}).uid || '';
    const tablas = ['materiales', 'equipos', 'otros'];
    const prom = ask({
      title: `Agregar ${plural(filas.length, 'costo')} al proyecto`,
      wide: true,
      body: `<p class="pg-origen"><b>${esc(origen)}</b> Elige la partida y agrégalas; antes puedes cambiar la categoría de cada una.</p>
        <div class="campo"><label for="ct-partida">Partida ${info('La cantidad es por una unidad de la partida, como en la tabla: la herramienta la multiplica por la cantidad de la partida.')}</label>
          <select class="select" id="ct-partida">${p.partidas.map((pt) => `<option value="${pt.uid}" ${pt.uid === porOmision ? 'selected' : ''}>${codP(pt.uid)} · ${esc(pt.descripcion || 'Sin descripción')}</option>`).join('')}<option value="" ${porOmision ? '' : 'selected'}>Sin partida (elegirla después)</option></select></div>
        <div class="tabla-contenedor"><table class="tbl pg-tabla tbl-apilable"><thead><tr><th>Descripción</th><th>Unidad</th><th class="num">Cantidad</th><th class="num">Costo unitario neto</th><th>Categoría</th></tr></thead>
        <tbody>${filas.map((x) => `<tr><td>${esc(x.descripcion)}</td><td class="tercio" data-label="Unidad">${esc(x.unidad)}</td><td class="num tercio" data-label="Cantidad">${nf(x.cantidad)}</td><td class="num tercio" data-label="Costo neto">${dinero(x.costoUnitario)}</td>
          <td data-label="Categoría"><select class="select ct-cat" aria-label="Categoría de ${esc(x.descripcion)}">${tablas.map((k) => `<option value="${k}" ${k === x.lista ? 'selected' : ''}>${DETALLE[k].titulo}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>`,
      buttons: [{ label: 'Cancelar' }, { label: `Agregar ${plural(filas.length, 'fila')}`, value: 'ok', primary: true }]
    });
    const v = await prom;
    // La carpeta compartida pudo renovar el proyecto mientras el diálogo estaba abierto
    const q = state.project;
    if (v !== 'ok' || !q || q.uid !== p.uid) return;
    const partida = $('#ct-partida').value;
    const cats = $$('#modal .ct-cat');
    const nuevas = filas.map((x, i) => {
      const list = cats[i].value;
      const it = Object.assign(DETALLE[list].factory(partida), { descripcion: x.descripcion, unidad: x.unidad, cantidad: x.cantidad, costoUnitario: redondear(x.costoUnitario, monedaDe(q)) });
      q[list].push(it);
      return { list, it };
    });
    recalc();
    scheduleSave();
    const conFilas = tablas.filter((k) => nuevas.some((n) => n.list === k));
    if (state.tab === conFilas[0]) {
      renderTab();
      nuevas.filter((n) => n.list === conFilas[0]).forEach((n) => flashRow(n.it.uid));
    } else location.hash = `#/p/${q.uid}/${conFilas[0]}`;
    const donde = conFilas.length > 1
      ? `: ${conFilas.map((k) => `${nuevas.filter((n) => n.list === k).length} en ${DETALLE[k].titulo.toLowerCase()}`).join(', ')}`
      : ` a ${DETALLE[conFilas[0]].titulo.toLowerCase()}`;
    toast(`${plural(nuevas.length, 'fila agregada', 'filas agregadas')}${donde}${partida ? ` (${codP(partida)})` : ', sin partida: elígela en cada fila'}.`);
  }
  /* Llega cuando el proyecto ya está abierto y sin otro diálogo encima. Solo del mismo sitio (el Portal). */
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.origin !== location.origin || !m || typeof m !== 'object' || m.tipo !== 'quempin-costos-cotizacion') return;
    const p = state.project;
    if (!p || p.uid !== m.proyecto || $('#modal').open || !window.QPegar) return;
    traerCostos(window.QPegar.filasTraidas(m.filas), String(m.origen || 'Costos traídos desde el Portal.').slice(0, 200));
  });

  /* Entregables de una lista pegada (2026-10-27): la de anexos copiada de las bases, un entregable por línea, o
     filas de un Excel (las celdas se juntan con « · »). Se quitan las viñetas y la numeración. El tipo sale de una
     celda que lo diga, de la línea (administrativo, técnico, económico, precio), del último título de sección
     («Antecedentes técnicos», «ANEXOS ADMINISTRATIVOS:», que no se agrega) o, si no, del que se elija. */
  function leerEntregables(txt, porOmision) {
    const tipoDe = (s) => { const t = norm(s); return /^administrativ/.test(t) ? 'Administrativo' : /^tecnic/.test(t) ? 'Técnico' : /^economic/.test(t) ? 'Económico' : /^otros?$/.test(t) ? 'Otro' : ''; };
    const tipoEn = (s) => { const t = norm(s); return /administrativ/.test(t) ? 'Administrativo' : /tecnic/.test(t) ? 'Técnico' : /economic|\bprecio/.test(t) ? 'Económico' : ''; };
    const out = [];
    let seccion = '';
    String(txt || '').split(/\r?\n/).forEach((l) => {
      let tipo = '';
      const celdas = l.split('\t').map((c) => c.replace(/\s+/g, ' ').trim())
        .filter((c) => c && !/^\(?\d{1,3}[.)°º-]?\)?$|^[•·*–—-]$/.test(c))
        .filter((c) => { const t = c.split(' ').length <= 2 && tipoDe(c); if (t && !tipo) { tipo = t; return false; } return true; });
      const nombre = celdas.join(' · ').replace(/^[•·*–—-]+\s*/, '').replace(/^([a-zA-Z]|\d{1,3})[.)]\s+/, '').trim();
      if (!nombre) { if (tipo) seccion = tipo; return; }   // una línea que solo dice «Técnicos»
      // En plural: «Anexo técnico» puede ser un entregable; «Anexos técnicos», el título de un grupo
      const m = /^(anexos|antecedentes|documentos|documentacion)\s+(\S+?):?$/.exec(norm(nombre));
      if (m && tipoDe(m[2])) { seccion = tipoDe(m[2]); return; }
      out.push({ nombre: (nombre.charAt(0).toLocaleUpperCase('es-CL') + nombre.slice(1)).slice(0, 300), tipo: tipo || tipoEn(nombre) || seccion || porOmision });
    });
    return out.slice(0, 200);
  }
  async function pegarEntregables() {
    const p = state.project;
    if (!p) return;
    let leidos = [];
    const prom = ask({
      title: 'Pegar la lista de entregables',
      wide: true,
      body: `<p>Copia de las bases la lista de anexos y documentos que hay que presentar, un entregable por línea, o las filas de un Excel, y pégala aquí. Las viñetas y la numeración se quitan.</p>
        <div class="campo"><label for="pe-texto">Lista copiada</label>
          <textarea class="textarea" id="pe-texto" rows="8" spellcheck="false" data-sin-mayus placeholder="Antecedentes administrativos&#10;Anexo N° 1: Identificación del oferente&#10;Anexo N° 2: Declaración jurada&#10;Antecedentes técnicos&#10;Anexo N° 3: Experiencia"></textarea></div>
        <div class="campo"><label for="pe-tipo">Tipo de los que no lo digan</label>
          <select class="select" id="pe-tipo" aria-describedby="pe-tipo-hint">${S.TIPOS_ENTREGABLE.map((t) => `<option>${t}</option>`).join('')}</select>
          <span class="hint" id="pe-tipo-hint">El tipo sale de la línea (administrativo, técnico, económico) o de un título como «Antecedentes técnicos».</span></div>
        <p class="pe-previa" id="pe-previa" aria-live="polite"></p>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Agregar', value: 'ok', primary: true }]
    });
    const ta = $('#pe-texto'), tipo = $('#pe-tipo'), previa = $('#pe-previa');
    const boton = $('#modal .modal-foot .btn-primario');
    const pintarPrevia = () => {
      leidos = leerEntregables(ta.value, tipo.value);
      const n = leidos.length;
      const cuenta = S.TIPOS_ENTREGABLE.map((t) => [t, leidos.filter((e) => e.tipo === t).length]).filter(([, k]) => k).map(([t, k]) => plural(k, t.toLowerCase()));
      previa.textContent = n ? `${plural(n, 'entregable')} para agregar: ${cuenta.join(', ')}.` : ta.value.trim() ? 'No se reconoció ningún entregable.' : '';
      boton.disabled = !n;
      boton.textContent = n ? `Agregar ${plural(n, 'entregable')}` : 'Agregar';
    };
    ta.addEventListener('input', pintarPrevia);
    tipo.addEventListener('change', pintarPrevia);
    pintarPrevia();
    ta.focus();
    if ((await prom) !== 'ok' || !leidos.length || state.project !== p) return;
    if (!Array.isArray(p.entregables)) p.entregables = [];
    p.entregables.push(...leidos.map((e) => Object.assign(S.newEntregable(e.tipo), { nombre: e.nombre })));
    state.abiertos.add('f-entregables');
    recalc();
    renderTab();
    scheduleSave();
    toast(`${plural(leidos.length, 'entregable agregado', 'entregables agregados')} a la lista.`);
  }
  /* Lleva a la lista de entregables, abierta (desde el Seguimiento y desde el aviso al marcar Enviada) */
  function verEntregables() {
    state.abiertos.add('f-entregables');
    if (state.tab !== 'ficha') goTab('ficha');
    const d = $('#f-entregables');
    if (!d) return;
    d.open = true;
    setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }

  function addFromCatalog(i) {
    const c = state.project.catalogoOtros[i];
    if (!c) return;
    const f = state.filtro.otros;
    const p = state.project;
    const it = S.newOtro(f && f !== '__none__' ? f : (p.partidas.length === 1 ? p.partidas[0].uid : ''));
    Object.assign(it, { descripcion: c.descripcion, unidad: c.unidad || 'Un.', costoUnitario: num(c.costoUnitario) });
    p.otros.push(it);
    recalc();
    renderTab(it.partida ? `[data-list="otros"][data-uid="${it.uid}"][data-k="cantidad"]` : `[data-picker="partida"][data-uid="${it.uid}"]`);
    flashRow(it.uid);
    scheduleSave();
    toast(`«${c.descripcion}» agregado${it.partida ? '' : ': elige su partida'}`);
  }

  function sortBy(k) {
    const s = state.list.sort;
    if (s.k === k) s.dir = -s.dir; else { s.k = k; s.dir = ['precio', 'margen', 'rentDH', 'fecha'].includes(k) ? -1 : 1; }
    refreshList();
  }

  /* ancla: la barra de subpestañas de Costos que se tocó. Entre tipos de costo la página no sube:
     la barra queda donde estaba en la pantalla. */
  function goTab(tab, focus, ancla) {
    // Secciones plegables que deben quedar abiertas al llegar
    const abrir = { catalogo: 'f-catalogo', tarifas: 'f-precio', metas: 'f-metas' }[focus];
    if (abrir) state.abiertos.add(abrir);
    const antes = ancla ? ancla.getBoundingClientRect().top : null;
    state.tab = tab;
    renderTab();
    const mn = $('#modnav-proj');
    if (mn) mn.href = `#/p/${state.project.uid}/${tab}`;
    const barra = antes === null ? null : $('#tab-body .subtabs');
    if (barra) window.scrollBy({ top: barra.getBoundingClientRect().top - antes, behavior: 'instant' });
    else window.scrollTo({ top: 0 });
    if (abrir || focus === 'veredicto') {
      setTimeout(() => { const c = $('#' + (focus === 'catalogo' ? 'f-catalogo' : focus)); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    } else if (focus === 'util') {
      setTimeout(() => {
        const sec = $('#utilidad');
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const inp = $('#utilidad [data-k="utilidadValor"]');
        if (inp) inp.focus({ preventScroll: true });
      }, 30);
    }
  }

  // ---------------------------------------------------------------------------
  //  Acciones (botones con data-act y opciones de los menús)
  // ---------------------------------------------------------------------------
  document.addEventListener('click', async (e) => {
    const pi = e.target.closest('.pop-item');
    if (pi && P) {
      const it = P.items[+pi.dataset.pi];
      const cb = P.onPick;
      const listbox = P.kind !== 'menu';
      closePop(listbox);
      if (it && !it.disabled) cb(it);
      return;
    }
    // composedPath: el botón del pie que se acaba de repintar (p. ej., «Seleccionar todas») ya no está en la lista
    if (P && !e.composedPath().includes(pop)) {
      const t = e.target.closest('[data-menu], [data-picker]');
      const same = !!t && P.anchor.contains(t);   // el botón mismo, o la flecha de un campo con lista
      closePop();
      if (same) return; // segundo clic en el mismo botón: solo cierra
    }
    const mb = e.target.closest('[data-menu]');
    if (mb) { openMenu(mb); return; }
    const pk = e.target.closest('[data-picker]');
    if (pk) { openPicker(pk); return; }
    const th = e.target.closest('th[data-sort]');
    if (th) { sortBy(th.dataset.sort); return; }
    const cs = e.target.closest('input[data-sel], input[data-sel-todo]');
    if (cs) { marcarSeleccion(cs, e.shiftKey); return; }
    const btn = e.target.closest('[data-act]');
    if (btn && !btn.disabled) { doAct(btn.dataset.act, btn.dataset, btn); return; }
    const tr = e.target.closest('tr[data-open]');
    if (tr && !e.target.closest('a, button, input, select')) abrirFila(tr, e.ctrlKey || e.metaKey);
  });
  /* Un proyecto de la lista: en esta pestaña, o en otra del navegador con Ctrl+clic, Cmd+clic o el botón
     del medio (pedido de LC, 2026-11-27: tener varios proyectos abiertos a la vez). */
  function abrirFila(tr, nueva) {
    const hash = `#/p/${tr.dataset.open}/${tr.dataset.destino || 'ficha'}`;
    if (nueva) window.open(location.pathname + location.search + hash, '_blank', 'noopener');
    else location.hash = hash;
  }
  document.addEventListener('auxclick', (e) => {
    const tr = e.button === 1 && e.target.closest('tr[data-open]');
    if (tr && !e.target.closest('a, button, input, select')) { e.preventDefault(); abrirFila(tr, true); }
  });

  async function doAct(act, d, btn) {
    const id = d.id;
    const p = state.project;
    try {
      switch (act) {
        case 'nuevo': {
          if (!(await exigirCarpeta())) break;
          // El N° y el nombre forman el código «N°. Nombre», y se pregunta si se crea la carpeta de la oferta
          // con ese mismo nombre (2026-10-19). «Formular» de Pendientes del equipo trae el N° (d.numero).
          await crearProyectoLocal({ numero: d.numero || (/^\d{1,6}$/.test(d.buscar || '') ? d.buscar : '') });
          break;
        }
        case 'nuevo-op': await nuevoDesdeOportunidad(); break;
        case 'ejemplo': {
          const ex = S.exampleProject();
          S.upsert(ex);
          toast('Proyecto de ejemplo cargado');
          goProject(ex, 'resumen');
          break;
        }
        case 'importar': if (await exigirCarpeta()) $('#file-import').click(); break;
        case 'abrir': { const x = S.get(id); goProject(x, destinoDe(x)); break; }
        case 'exp-xlsx': {
          if (saveTimer) saveNow();
          toast('Generando Excel…');
          await X.exportProject(S.get(id) || p);
          toast('Excel exportado');
          break;
        }
        case 'exp-json': {
          if (saveTimer) saveNow();
          const pj = S.get(id) || p;
          X.downloadJSON(pj, X.fileBase(pj) + '.json');
          toast('JSON exportado');
          break;
        }
        case 'exportar-cartera': toast('Generando Excel de cartera…'); await X.exportPortfolio(S.all()); toast('Cartera exportada'); break;
        case 'respaldar': {
          X.downloadJSON({ schema: S.SCHEMA, tipo: 'respaldo', exportado: new Date().toISOString(), proyectos: S.all() },
            `Respaldo-proyectos-QUEMPIN_${S.hoy()}.json`);
          toast('Respaldo descargado');
          break;
        }
        case 'respaldar-meses': await respaldarPorMes(); break;
        case 'duplicar': {
          if (saveTimer) saveNow();
          if (!(await exigirCarpeta())) break;
          const src = S.get(id);
          const cfg = S.getConfig();
          const c = S.cloneProject(src, { codigo: S.nextCodigo(cfg.prefijo, new Date().getFullYear()), version: 1, titulo: (src.titulo || 'Proyecto') + ' (copia)', estado: 'Borrador', fecha: S.hoy() });
          delete c.vinculos; // otra oferta: el envío al Análisis Financiero era de la original
          (c.entregables || []).forEach((e) => { e.listo = false; }); // y sus entregables se preparan de nuevo
          const sel = await elegirOfertaLocal({
            titulo: 'Duplicar: ¿de qué oferta es la copia?',
            texto: `Se crea una copia de <b>${esc(src.codigo)} v${esc(src.version)}</b>. Elige la carpeta de la oferta de la copia, o créala aquí.`,
            confirmar: 'Duplicar aquí'
          });
          if (!sel) break;
          // La copia es un proyecto nuevo: su responsable, como al crearlo (el Evaluador de la Planilla de
          // esa oferta o el usuario); si no hay ninguno, el del original
          c.responsable = (sel.req && QU() ? QU().valido(sel.req.evaluador) : '') || yo() || c.responsable;
          if (sel.carpeta) enOfertaLocal(c, sel, {});
          S.upsert(c);
          if (sel.carpeta) guardarExcelOferta(c.uid, true);
          toast(`Proyecto duplicado como ${c.codigo}`);
          goProject(c, 'ficha');
          if (sel.carpeta) registrarAlElegirCarpeta(c.uid);
          break;
        }
        case 'version': {
          if (saveTimer) saveNow();
          if (!(await exigirCarpeta())) break;
          const src = S.get(id);
          const maxV = S.all().filter((x) => x.codigo === src.codigo).reduce((a, x) => Math.max(a, parseInt(x.version, 10) || 1), 1);
          const c = S.cloneProject(src, { version: maxV + 1, estado: 'Borrador', fecha: S.hoy() });
          S.upsert(c);
          toast(`Versión ${c.version} de ${c.codigo} creada`);
          goProject(c, (p && state.tab) || 'ficha');
          // La versión nueva hereda la carpeta de la oferta: toma su propio número
          if (QO() && QO().vinculo(c)) registrarAlElegirCarpeta(c.uid);
          break;
        }
        case 'eliminar': {
          const target = S.get(id);
          const v = await ask({
            title: 'Eliminar proyecto',
            body: `<p>¿Enviar <b>${esc(target.codigo)} v${esc(target.version)}</b> «${esc(target.titulo || 'Sin título')}» a la papelera?</p>
              <p>Deja de aparecer en la lista. Se puede restaurar desde <b>Más → Papelera</b>.</p>`,
            buttons: [{ label: 'Cancelar', left: true }, { label: 'Exportar y eliminar', value: 'exp' }, { label: 'Enviar a la papelera', value: 'del', danger: true }]
          });
          if (!v) break;
          if (saveTimer && state.project && state.project.uid === id) saveNow();
          if (v === 'exp') await X.exportProject(target);
          S.remove(id);
          if (state.project && state.project.uid === id) { state.project = null; location.hash = '#/'; } else renderList();
          toast('Proyecto enviado a la papelera');
          break;
        }
        case 'papelera': location.hash = '#/papelera'; break;
        case 'restaurar': {
          S.restore(id);
          toast('Proyecto restaurado');
          renderPapelera();
          break;
        }
        case 'purgar': case 'vaciar': {
          const ids = act === 'vaciar' ? S.trash().map((x) => x.uid) : [id];
          if (!ids.length) break;
          const t = act === 'purgar' ? S.get(id) : null;
          const v = await ask({
            title: act === 'vaciar' ? 'Vaciar la papelera' : 'Eliminar definitivamente',
            body: `<p>${t ? `¿Eliminar definitivamente <b>${esc(t.codigo)} v${esc(t.version)}</b> «${esc(t.titulo || 'Sin título')}»?` : `¿Eliminar definitivamente ${ids.length === 1 ? 'el proyecto' : `los ${ids.length} proyectos`} de la papelera?`}
              Esta acción <b>no se puede deshacer</b>.</p>`,
            buttons: [{ label: 'Cancelar', left: true }, { label: 'Eliminar definitivamente', value: 'si', danger: true }]
          });
          if (v !== 'si') break;
          ids.forEach((x) => S.purge(x));
          toast(ids.length === 1 ? 'Proyecto eliminado definitivamente' : `${ids.length} proyectos eliminados definitivamente`);
          renderPapelera();
          break;
        }
        case 'config': await openConfig(); break;
        case 'abrir-url': if (d.url) window.open(d.url, '_blank', 'noopener'); break;
        case 'info-sistema': await infoSistema(); break;
        case 'abrir-sistema': abrirSistemaQuempin(); break;
        case 'enviar-af': await enviarAF(id); break;
        case 'af-estado': await actualizarEstadoAF(p, true); toast('Estado del envío actualizado'); break;
        case 'af-nombre': await renombrarAF(p); break;
        case 'req-completar': await completarDesdePlanilla(); break;
        case 'precio-ref': await abrirPrecios(d.list, d.uid); break;
        case 'enlace-ref': await usarEnlace(d.list, d.uid); break;
        case 'enlace-editar': await editarEnlace(d.list, d.uid); break;
        case 'sens-sesgo': simularSesgo(); break;
        case 'herr-actualizar': if (await asegurarCarpeta()) { QH().olvidar(); await pintarHerramientas(); pintarSesgo(); } break;
        case 'herr-cotizacion': await prepararCotizacion(); break;
        case 'herr-venta': await enviarVenta(); break;
        case 'herr-planilla': await avisarPlanilla(); break;
        case 'exp-planilla': await exportarAPlanilla(); break;
        // Qué sigue con la oferta (recorrido del paso 5, aviso del editor y pie del paso 5)
        case 'sigue': await hacerSiguiente(d.accion); break;
        case 'ver-recorrido': goTab('seguimiento'); break;
        case 'etapa': irAEtapa(d.etapa); break;
        case 'herr-registro': {
          const folio = p && await registrarSolo(p.uid, true);
          if (folio) toast(`Evaluación de costos N° ${folio} enviada al Control de Documentos`);
          break;
        }
        case 'af-carpeta': {
          try { await QI().conectar(); } catch (e) { if (!e || e.name !== 'AbortError') toast((e && e.message) || 'No se pudo abrir la carpeta.', true); }
          await pintarCfgAF();
          break;
        }
        case 'af-olvidar': await QI().desconectar(); await pintarCfgAF(); break;
        case 'compartir': {
          const antes = S.all().length;
          try { await QC().activar(); } catch (e) {
            if (!e || e.name !== 'AbortError') toast((e && e.message) || 'No se pudo abrir la carpeta.', true);
            await pintarCompartida();
            break;
          }
          const i = QC().info();
          if (i.error) toast('No se pudo sincronizar con la carpeta compartida: ' + i.error, true);
          else {
            const llegaron = S.all().length - antes;
            toast(llegaron > 0 ? `Proyectos compartidos con el equipo · llegaron ${plural(llegaron, 'proyecto')} de la carpeta` : 'Proyectos compartidos con el equipo');
          }
          await pintarCompartida();
          pintarEditorCompartida();
          pintarPendientes(true);
          if ($('#cfg-af')) await pintarCfgAF();
          break;
        }
        case 'compartir-ya': await QC().sincronizar(); break;
        // Excel en la carpeta de la oferta (modo local)
        case 'oferta-info': await dialogoOferta(id || (p && p.uid)); break;
        case 'oferta-elegir': await elegirOfertaPara(id || (p && p.uid)); break;
        case 'oferta-usar': {
          const uid = id || (p && p.uid);
          const c = ((await QO().carpetas()) || []).find((x) => x.id === d.ruta);
          if (!c) { toast('Esa carpeta ya no está en la biblioteca: elige otra.', true); await elegirOfertaPara(uid); break; }
          const pl = await planillaPublicada().catch(() => null);
          const r = pl && c.numero ? pl.get(c.numero) || null : null;
          await vincularOferta(uid, { carpeta: c, req: r && coincidePlanilla(c.titulo, r.titulo) ? r : null });
          break;
        }
        case 'oferta-omitir': if (p) { ofertaOmitida.add(p.uid); pintarEditorOferta(); } break;
        case 'oferta-abrir': abrirCarpetaOferta(id || (p && p.uid)); break;
        case 'oferta-abrir-gestion': abrirCarpetaOferta(id || (p && p.uid), true); break;
        case 'oferta-trasladar': await ofrecerTraslado(id || (p && p.uid), true); break;
        case 'oferta-traslado-cancelar': cancelarTraslado(id || (p && p.uid)); break;
        case 'oferta-guardar': {
          const uid = id || (p && p.uid);
          if (p && p.uid === uid && saveTimer) saveNow();
          if (await asegurarBiblioteca()) await guardarExcelOferta(uid);
          break;
        }
        // Sin carpeta: el presupuesto se descarga para dejarlo en el buzón del equipo
        case 'entregar': {
          if (saveTimer) saveNow();
          const pj = S.get(id) || p;
          if (!pj) break;
          toast(`Descargado ${QC().descargar(pj)}: déjalo en ${BUZON_EQUIPO}`);
          pintarEditorCompartida();
          await pintarCompartida();
          break;
        }
        case 'entregar-pendientes': {
          const pend = QC().sinSubir(S.all());
          // De a uno y separados: el navegador pide una vez permitir varias descargas
          for (const x of pend) { QC().descargar(x); await new Promise((r) => setTimeout(r, 400)); }
          toast(`${plural(pend.length, 'proyecto')} descargados: déjalos en ${BUZON_EQUIPO}`);
          refreshList();
          await pintarCompartida();
          break;
        }
        case 'tema': toggleTheme(); break;

        // ---- Listado
        case 'filtro-estado': {
          const L = state.list;
          L.estado = L.estado === d.e ? '' : d.e;
          const sel = $('#list-estado');
          if (sel) { sel.value = L.estado; sel.classList.toggle('is-set', !!L.estado); }
          refreshList();
          break;
        }
        case 'quitar-filtro': {
          const L = state.list;
          const map = { q: ['q', '#list-search'], estado: ['estado', '#list-estado'], resp: ['resp', '#list-resp'], mes: ['mes', '#list-mes'], tipo: ['tipo', '#list-tipo'] };
          const [k, sel] = map[d.k];
          L[k] = '';
          if (k === 'resp') guardarMisProyectos(false);
          const el = $(sel);
          if (el) { el.value = ''; el.classList.remove('is-set'); }
          refreshList();
          break;
        }
        case 'limpiar-filtros': {
          if (state.avisoLista) { state.avisoLista = null; location.hash = '#/'; }
          state.list.q = ''; state.list.estado = ''; state.list.resp = ''; state.list.mes = ''; state.list.tipo = '';
          guardarMisProyectos(false);
          ['#list-search', '#list-estado', '#list-resp', '#list-mes', '#list-tipo'].forEach((s) => { const el = $(s); if (el) { el.value = ''; el.classList.remove('is-set'); } });
          refreshList();
          break;
        }

        // ---- Editor
        case 'tab': if (p) goTab(d.tab, d.focus, btn.closest('.subtabs')); break;
        case 'ir': {
          // Lleva a la fila con el problema; si le falta la partida, abre el selector
          if (DETALLE[d.tab]) state.filtro[d.tab] = '';
          if (state.tab !== d.tab) goTab(d.tab);
          if (d.uid) {
            setTimeout(() => {
              flashRow(d.uid, true);
              const pk = $(`[data-picker="partida"][data-uid="${d.uid}"].error`);
              if (pk) setTimeout(() => openPicker(pk), 120);
            }, 40);
          }
          break;
        }
        case 'add-row': addRow(d.list); break;
        case 'pegar-filas': await pegarFilas(d.list); break;
        case 'pegar-entregables': await pegarEntregables(); break;
        case 'ver-entregables': verEntregables(); break;
        case 'add-base': {
          // Una sola partida base, siempre la primera de la lista
          if (p.partidas.some((x) => x.base)) break;
          const it = S.newPartidaBase();
          p.partidas.unshift(it);
          recalc(); renderTab(`[data-list="partidas"][data-uid="${it.uid}"][data-k="descripcion"]`); flashRow(it.uid); scheduleSave();
          toast('Partida base agregada: asóciale sus costos en el paso 3 y se dividirán en partes iguales entre las demás partidas.');
          break;
        }
        case 'partida-base': {
          const i = p.partidas.findIndex((x) => x.uid === d.uid);
          if (i < 0) break;
          const pt = p.partidas[i];
          if (pt.base) {
            delete pt.base;
            toast(`${pt.descripcion || 'La partida'} vuelve a ser una partida normal: se cotiza sola, con su utilidad.`);
          } else {
            if (p.partidas.some((x) => x.base)) break;
            pt.base = true;
            p.partidas.unshift(p.partidas.splice(i, 1)[0]);
            toast(`${pt.descripcion || 'La partida'} es ahora la partida base: su costo se divide en partes iguales entre las demás.`);
          }
          recalc(); renderTab(`[data-menu="fila"][data-uid="${pt.uid}"]`); flashRow(pt.uid); scheduleSave();
          break;
        }
        case 'ver-costos': for (const k of Object.keys(state.filtro)) state.filtro[k] = d.uid; goTab(state.costoTab); break;
        case 'dup-row': {
          const list = d.list;
          const i = p[list].findIndex((x) => x.uid === d.uid);
          if (i < 0) break;
          const c = Object.assign({}, p[list][i], { uid: S.uid() });
          if (Array.isArray(c.partidas)) c.partidas = c.partidas.slice();
          p[list].splice(i + 1, 0, c);
          recalc(); renderTab(`[data-list="${list}"][data-uid="${c.uid}"][data-k="descripcion"]`); flashRow(c.uid); scheduleSave();
          toast(`${DETALLE[list] ? 'Fila duplicada' : 'Duplicado'}: edita la copia`);
          break;
        }
        case 'del-row': {
          const list = d.list;
          const uid = d.uid;
          if (list === 'partidas') {
            const solos = (x) => partidasDe(x).length === 1 && x.partida === uid;
            const n = ['materiales', 'equipos', 'manoObra', 'otros'].reduce((a, k) => a + p[k].filter(solos).length, 0);
            if (n > 0) {
              const pt = state.partIdx.get(uid);
              const v = await ask({
                title: `Eliminar ${pt.code}`,
                body: `<p>La partida <b>${esc(pt.code)}</b> tiene <b>${n}</b> ítem(s) de costo asociados. ¿Qué hacemos con ellos?</p>`,
                buttons: [{ label: 'Cancelar', left: true }, { label: 'Dejarlos sin partida', value: 'keep' }, { label: 'Eliminarlos también', value: 'all', danger: true }]
              });
              if (!v) break;
              ['materiales', 'equipos', 'manoObra', 'otros'].forEach((k) => {
                if (v === 'all') p[k] = p[k].filter((x) => !solos(x));
                else p[k].forEach((x) => { if (solos(x)) x.partida = ''; });
              });
            }
            // Los costos repartidos solo dejan de dividirse entre ella: su total pasa a las demás
            ['materiales', 'equipos', 'manoObra', 'otros'].forEach((k) => p[k].forEach((x) => {
              if (partidasDe(x).length < 2 || !x.partidas.includes(uid)) return;
              x.partidas = x.partidas.filter((u) => u !== uid);
              x.partida = x.partidas[0];
              if (x.partidas.length < 2) delete x.partidas;
            }));
            state.apuOpen.delete(uid);
          }
          p[list] = p[list].filter((x) => x.uid !== uid);
          recalc(); renderTab(); scheduleSave();
          break;
        }
        case 'sel-quitar': state.sel[d.list].clear(); state.selAncla = null; pintarSeleccion(d.list); break;
        case 'copiar-sel': copiarCostos(d.list, [...state.sel[d.list]]); break;
        case 'pegar-copiados': await pegarCopiados(); break;
        case 'del-sel': {
          const list = d.list;
          const set = state.sel[list];
          const borrar = p[list].filter((x) => set.has(x.uid));
          if (!borrar.length) break;
          const cfg = DETALLE[list];
          const varios = { materiales: 'materiales', equipos: 'equipos', manoObra: 'tareas', otros: 'costos' }[list];
          const nombre = borrar.length === 1 ? `1 ${cfg.singular}` : `${borrar.length} ${varios}`;
          const codigos = borrar.map((x) => (state.lineIdx.get(x.uid) || {}).code).filter(Boolean);
          const v = await ask({
            title: `Eliminar ${nombre}`,
            body: `<p>¿Eliminar <b>${esc(codigos.slice(0, 12).join(', '))}${codigos.length > 12 ? ` y ${codigos.length - 12} más` : ''}</b>? Ctrl+Z los recupera.</p>`,
            buttons: [{ label: 'Cancelar', left: true }, { label: 'Eliminar', value: 'si', danger: true }]
          });
          if (v !== 'si') break;
          p[list] = p[list].filter((x) => !set.has(x.uid));
          set.clear(); state.selAncla = null;
          recalc(); renderTab(); scheduleSave();
          toast(`${borrar.length === 1 ? 'Eliminado' : 'Eliminados'}: ${nombre}. Ctrl+Z ${borrar.length === 1 ? 'lo' : 'los'} recupera.`);
          break;
        }
        case 'mover': {
          const arr = p[d.list];
          const i = arr.findIndex((x) => x.uid === d.uid);
          const j = i + parseInt(d.dir, 10);
          if (i < 0 || j < 0 || j >= arr.length || arr[i].base || arr[j].base) break; // la base no se mueve
          [arr[i], arr[j]] = [arr[j], arr[i]];
          recalc(); renderTab(`[data-menu="fila"][data-uid="${d.uid}"]`); flashRow(d.uid); scheduleSave();
          break;
        }
        case 'apply-util': {
          const v = parseFloat($('#util-all').value);
          if (!Number.isFinite(v)) { toast('Ingresa el % de recargo a aplicar.', true); $('#util-all').focus(); break; }
          guardarUndo(`Recargo de ${nf(v)} % para todas`);
          cotizables(p).forEach((pt) => { pt.utilidadTipo = 'pct'; pt.utilidadValor = v; });
          recalc(); renderTab('[data-act="apply-util"]'); scheduleSave();
          toast(`Recargo de ${nf(v)} % aplicado a ${plural(cotizables(p).length, 'partida')}. «Deshacer» vuelve a tus valores.`);
          break;
        }
        case 'util-objetivo': {
          const par = p.parametros;
          const m = num(par.margenObjetivo) / 100;
          if (!(m > 0 && m < 1)) { toast('Define un margen objetivo entre 0 y 100 % en Datos del proyecto → Metas de evaluación.', true); break; }
          // margen = r / (1 + gg + imp + r)  →  r = m (1 + gg + imp) / (1 − m)
          const g = (S.pctGG(par) + S.pctImp(par)) / 100;
          const rec = Math.round((m * (1 + g) / (1 - m)) * 10000) / 100;
          guardarUndo(`Llevar al margen objetivo (${nf(num(par.margenObjetivo))} %)`);
          cotizables(p).forEach((pt) => { pt.utilidadTipo = 'pct'; pt.utilidadValor = rec; });
          recalc(); renderTab('[data-act="util-objetivo"]'); scheduleSave();
          toast(`Recargo de ${nf(rec)} % aplicado: margen ${pct(state.result.kpis.margen)}. «Deshacer» vuelve a tus valores.`);
          break;
        }
        case 'deshacer': deshacerCambio(); break;
        case 'rehacer': rehacerCambio(); break;
        case 'util-deshacer': {
          const u = undoVigente();
          if (!u) { toast('No hay cambios automáticos de utilidad que deshacer.'); break; }
          let n = 0;
          p.partidas.forEach((pt) => {
            const a = u.antes.get(pt.uid);
            if (a) { pt.utilidadTipo = a.utilidadTipo; pt.utilidadValor = a.utilidadValor; n++; }
          });
          state.utilUndo = null;
          recalc(); renderTab('#util-undo'); scheduleSave();
          toast(`Utilidad ingresada a mano restaurada en ${plural(n, 'partida')}: margen ${pct(state.result.kpis.margen)}`);
          break;
        }
        case 'copiar': {
          if (!(await copiarTexto(d.v))) { toast('No se pudo copiar. Selecciona el valor y usa Ctrl+C.', true); break; }
          marcarCopiado(btn);
          toast(`Copiado: ${d.v} (${d.lbl})`);
          break;
        }
        case 'pend-ver': {   // Pendientes del equipo: ver todas las filas de un bloque, o menos
          if (pend.abiertos.has(d.b)) pend.abiertos.delete(d.b); else pend.abiertos.add(d.b);
          repintarPendientes();
          const b = $(`#pendientes [data-act="pend-ver"][data-b="${d.b}"]`);
          if (b) b.focus({ preventScroll: true });
          break;
        }
        case 'copiar-tabla': {
          if (!(await copiarTexto(tablaCotizacion()))) { toast('No se pudo copiar la tabla.', true); break; }
          marcarCopiado(btn);
          toast(`Tabla de ${plural(cotizables(p).length, 'partida')} copiada: pégala en Excel o Word`);
          break;
        }
        case 'scroll': {
          const el = $('#' + d.to);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
        case 'add-cat': p.catalogoOtros.push({ descripcion: '', unidad: 'Un.', costoUnitario: 0 }); renderTab(`[data-cat="${p.catalogoOtros.length - 1}"][data-k="descripcion"]`); scheduleSave(); break;
        case 'del-cat': p.catalogoOtros.splice(+d.i, 1); renderTab(); scheduleSave(); break;
        case 'save-defaults': {
          const cfg = S.getConfig();
          cfg.parametros = S.clone(p.parametros);
          cfg.parametros.presupuestoMaximo = null;
          cfg.catalogoOtros = S.clone(p.catalogoOtros);
          S.setConfig(cfg);
          toast('Parámetros guardados como predeterminados');
          break;
        }
        case 'sens-reset':
          p.parametros.sensibilidad = { mat: 0, eq: 0, mo: 10, otros: 0 };
          recalc(); renderTab(); scheduleSave();
          break;
        case 'apu': {
          const uid = d.uid;
          if (state.apuOpen.has(uid)) state.apuOpen.delete(uid); else state.apuOpen.add(uid);
          refreshResumen();
          const b = $(`[data-act="apu"][data-uid="${uid}"]`);
          if (b) b.focus();
          break;
        }
        case 'imprimir': {
          // Utilidad, precio y evaluación en una sola página; al terminar se vuelve a la vista normal
          state.imprimir = true;
          renderTab();
          const fin = () => { window.removeEventListener('afterprint', fin); state.imprimir = false; renderTab(); };
          window.addEventListener('afterprint', fin);
          setTimeout(() => window.print(), 200);
          break;
        }
        default: break;
      }
    } catch (err) {
      console.error(err);
      toast(err.message || 'Ocurrió un error.', true);
    }
  }

  // ---- Respaldo por mes de ingreso -------------------------------------------------
  /* En la carpeta que se elija deja «Respaldos Formulador/<año>/<año>-<mes> Proyectos ingresados -
     <Mes> <año>.json»: un archivo por mes con los proyectos ingresados ese mes (sin la papelera),
     que se vuelve a importar como cualquier respaldo. Cada vez reescribe los meses con lo que hay
     hoy. Si se elige la carpeta «Respaldos Formulador» misma, no se anida otra adentro. */
  const CARPETA_RESPALDOS = 'Respaldos Formulador';
  async function respaldarPorMes() {
    if (typeof window.showDirectoryPicker !== 'function') throw new Error('Para guardar en una carpeta usa Chrome o Edge de escritorio.');
    const grupos = new Map();
    S.all().forEach((p) => {
      const ym = mesIngreso(p);
      if (!grupos.has(ym)) grupos.set(ym, []);
      grupos.get(ym).push(p);
    });
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'quempin-respaldos', mode: 'readwrite' }); } catch (e) {
      if (e && e.name === 'AbortError') return;
      throw e;
    }
    const mismo = dir.name.normalize('NFC').toLowerCase() === CARPETA_RESPALDOS.toLowerCase();
    const raiz = mismo ? dir : await dir.getDirectoryHandle(CARPETA_RESPALDOS, { create: true });
    const exportado = new Date().toISOString();
    const escritos = [];
    for (const [ym, ps] of Array.from(grupos).sort((a, b) => a[0].localeCompare(b[0]))) {
      const destino = ym ? await raiz.getDirectoryHandle(ym.slice(0, 4), { create: true }) : raiz;
      const nombre = ym ? `${ym} Proyectos ingresados - ${nombreMes(ym)}.json` : 'Proyectos sin fecha de ingreso.json';
      ps.sort((a, b) => String(a.creado || '').localeCompare(String(b.creado || '')));
      const datos = { schema: S.SCHEMA, tipo: 'respaldo', periodo: ym || null, criterio: 'mes de ingreso al Formulador', exportado, proyectos: ps };
      const w = await (await destino.getFileHandle(nombre, { create: true })).createWritable();
      await w.write(JSON.stringify(datos, null, 2) + '\n');
      await w.close();
      escritos.push(`${ym ? ym.slice(0, 4) + ' › ' : ''}${nombre} (${plural(ps.length, 'proyecto')})`);
    }
    await ask({
      title: 'Respaldo por mes listo',
      body: `<p>Quedó en «${esc(mismo ? dir.name : `${dir.name} › ${CARPETA_RESPALDOS}`)}»:</p>
        <ul>${escritos.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        <p class="muted">Para restaurar un mes, usa <b>Importar</b> y elige su archivo.</p>`,
      buttons: [{ label: 'Cerrar', primary: true }]
    });
  }

  // ---- Importación ----------------------------------------------------------------
  $('#file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      toast('Leyendo archivo…');
      const res = await X.importFile(file);
      const nuevos = [];
      for (const p of res.proyectos) {
        const existing = S.get(p.uid);
        if (existing) {
          const v = await ask({
            title: 'El proyecto ya existe',
            body: `<p><b>${esc(p.codigo)} v${esc(p.version)}</b> «${esc(p.titulo)}» ya existe${existing.eliminado ? ' (en la papelera)' : ''} (modificado el ${esc(new Date(existing.modificado).toLocaleString('es-CL'))}).</p>`,
            buttons: [{ label: 'Omitir', left: true }, { label: 'Importar como copia', value: 'copy' }, { label: 'Reemplazar', value: 'replace', primary: true }]
          });
          if (!v) continue;
          const item = v === 'copy' ? S.cloneProject(p) : p;
          S.upsert(item); nuevos.push(item);
        } else {
          S.upsert(p); nuevos.push(p);
        }
      }
      const go = await ask({
        title: nuevos.length ? 'Importación completada' : 'No se importaron proyectos',
        body: `<ul>${res.informe.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`,
        buttons: [{ label: 'Cerrar' }, nuevos.length === 1 ? { label: 'Abrir proyecto', value: 'open', primary: true } : null]
      });
      if (go === 'open') goProject(nuevos[0], 'resumen');
      else if (!state.project) renderList();
    } catch (err) {
      console.error(err);
      toast('No se pudo importar: ' + (err.message || err), true);
    }
  });

  // ---- Configuración ---------------------------------------------------------------
  /* Las opciones de un <select> de usuario: la primera vacía (vacio: su texto) y las iniciales del equipo */
  const opcionesUsuario = (actual, vacio) => [''].concat(QU() ? QU().LISTA : [])
    .map((v) => `<option value="${esc(v)}" ${v === actual ? 'selected' : ''}>${v ? esc(v) : esc(vacio)}</option>`).join('');

  async function openConfig() {
    const cfg = S.getConfig();
    const par = cfg.parametros;
    const dis = '';
    const campo = (id, label, v, pre, suf) => `<div class="campo"><label for="cfg-${id}">${label}</label>
      <div class="input-affix ${pre ? 'pre' : ''}"><input class="input" id="cfg-${id}" type="number" step="any" inputmode="decimal" value="${esc(num(v))}" ${dis}><span class="affix ${pre ? 'cfg-simbolo' : ''}">${pre || suf}</span></div></div>`;
    const monCfg = MONEDAS[par.moneda] ? par.moneda : 'CLP', simb = MONEDAS[monCfg].simbolo;
    const promesaCfg = ask({
      title: 'Configuración',
      wide: true,
      body: `<p class="muted">Para los proyectos nuevos de este navegador ${info('Son los valores con que parten los proyectos nuevos. Los proyectos existentes conservan los suyos.')}</p>
        <div class="fila-campos">
          <div class="campo"><label for="cfg-prefijo">Prefijo del código</label><input class="input" id="cfg-prefijo" value="${esc(cfg.prefijo)}" ${dis}><span class="hint">Ej.: ${esc(cfg.prefijo)}-${new Date().getFullYear()}-001</span></div>
          <div class="campo"><label for="cfg-usuario">Tu usuario ${infoDe('cfg-usuario-hint')}</label><select class="input" id="cfg-usuario" aria-describedby="cfg-usuario-hint">${opcionesUsuario(yo(), 'Sin usuario')}</select>
            <span class="hint en-icono" id="cfg-usuario-hint">Responsable de tus proyectos nuevos y autor en el Control de Documentos. Solo en este navegador; es el mismo del Portal QUEMPIN.</span></div>
        </div>
        <h3 class="sub-t">Precio y tarifas</h3>
        <div class="fila-campos cfg-grid">
          <div class="campo"><label for="cfg-moneda">Moneda</label><select class="input" id="cfg-moneda" ${dis}>${Object.keys(MONEDAS).map((m) => `<option value="${m}" ${monCfg === m ? 'selected' : ''}>${esc(MONEDAS[m].nombre)}</option>`).join('')}</select></div>
          ${campo('iva', 'IVA', par.iva, '', '%')}${campo('gg', 'Gastos generales', par.gastosGenerales, '', '%')}${campo('imp', 'Imprevistos', par.imprevistos, '', '%')}
          ${campo('n1', 'Día-hombre nivel 1', par.tarifaN1, simb)}${campo('n2', 'Día-hombre nivel 2', par.tarifaN2, simb)}${campo('n3', 'Día-hombre nivel 3', par.tarifaN3, simb)}
        </div>
        <h3 class="sub-t">Metas de evaluación</h3>
        <div class="fila-campos cfg-grid">
          ${campo('mobj', 'Margen objetivo', par.margenObjetivo, '', '%')}${campo('mmin', 'Margen mínimo', par.margenMinimo, '', '%')}${campo('meta', 'Meta por día-hombre', par.metaUtilidadDH, simb)}
        </div>
        <h3 class="sub-t">Carpeta compartida (OneDrive)</h3>
        <div id="cfg-af"></div>`,
      buttons: [{ label: 'Restablecer valores de fábrica', value: 'reset', danger: true, left: true }, { label: 'Cancelar' }, { label: 'Guardar', value: 'save', primary: true }]
    });
    pintarCfgAF();
    $('#cfg-moneda').addEventListener('change', (e) => { $$('#modal .cfg-simbolo').forEach((a) => { a.textContent = MONEDAS[e.target.value].simbolo; }); });
    const v = await promesaCfg;
    if (v === 'save') {
      if ($('#cfg-prefijo')) cfg.prefijo = ($('#cfg-prefijo').value || 'QMPN').trim().toUpperCase();
      cfg.responsable = QU() ? QU().elegir($('#cfg-usuario').value) : cfg.responsable;
      {
        const leer = (id) => { const n = parseFloat($('#cfg-' + id).value); return Number.isFinite(n) ? n : 0; };
        Object.assign(cfg.parametros, {
          moneda: $('#cfg-moneda').value, iva: leer('iva'), gastosGenerales: leer('gg'), imprevistos: leer('imp'),
          tarifaN1: leer('n1'), tarifaN2: leer('n2'), tarifaN3: leer('n3'),
          margenObjetivo: leer('mobj'), margenMinimo: leer('mmin'), metaUtilidadDH: leer('meta')
        });
      }
      S.setConfig(cfg);
      toast('Configuración guardada: se usará en los proyectos nuevos');
    } else if (v === 'reset') {
      S.setConfig({ prefijo: cfg.prefijo, responsable: cfg.responsable });
      toast('Valores de fábrica restablecidos');
    }
    if (!state.project && !location.hash.startsWith('#/guia')) renderList();
  }

  // Enter en un campo con data-enter = su acción
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Enter' && t && t.dataset && t.dataset.enter) { e.preventDefault(); doAct(t.dataset.enter, {}); }
  });

  /* Cambios que llegan de otros usuarios (o de otra ventana del mismo usuario). */
  S.on((ev) => {
    if (ev.type === 'error') { toast(ev.mensaje, true); if (state.project) setSaveState(ev.mensaje, 'err'); return; }
    if (ev.type === 'oferta') { // el Excel de la carpeta de la oferta: pendiente, guardando, guardado o error
      if (state.project && ev.ids.includes(state.project.uid)) { updateHeader(); pintarEditorOferta(); }
      return;
    }
    // El enlace a un proyecto que esperaba la carpeta: se vuelve a intentar cuando llega algo o termina la vuelta
    if (state.buscando && (ev.type === 'remote' || (ev.type === 'sync' && !QC().info().sincronizando))) {
      if (ev.type === 'remote' && ev.conflicto) alConflicto(ev);
      route();
      return;
    }
    if (ev.type === 'sync') { showSyncState(); pintarCompartida(); pintarPendientes(); if (state.project) pintarEditorOferta(); reconciliarProvisorios(); return; }
    if (ev.type === 'remote' && ev.conflicto) { alConflicto(ev); return; }
    // Cambios de la carpeta compartida o de otra pestaña.
    if (ev.type !== 'remote' && ev.type !== 'config') return;
    const h = location.hash;
    if (state.project) {
      if (ev.type !== 'remote' || !ev.ids.includes(state.project.uid)) return;
      const cur = S.get(state.project.uid);
      if (cur === state.project || saveTimer || state.conflicto) return; // con cambios sin guardar: se resuelve al guardar
      const quien = ev.autores.length ? ev.autores.join(', ') : ev.origen === 'carpeta' ? 'otro equipo' : 'otra ventana';
      if (!cur || cur.eliminado) {
        toast(`${quien} envió este proyecto a la papelera`, true);
        state.project = null;
        location.hash = '#/';
        return;
      }
      recargarProyecto(cur);
      toast(ev.juntado ? `Se juntaron tus cambios con los de ${quien}` : `Actualizado con cambios de ${quien}`);
    } else if (h.startsWith('#/papelera')) renderPapelera();
    else if (/^#\/(req|tag)\//.test(h)) route();
    else if (!h.startsWith('#/guia')) {
      if ($('#list-body') && S.all().length) refreshList(); else renderList();
    }
  });

  // ---- Papelera ---------------------------------------------------------------------
  function renderPapelera() {
    const list = S.trash().sort((a, b) => String(b.eliminadoEn || '').localeCompare(String(a.eliminadoEn || '')));
    // En la carpeta compartida el archivo nunca se borra desde la herramienta
    const puedePurgar = !compartiendo();
    document.title = 'Papelera — Formulación QUEMPIN';
    app.innerHTML = `<div class="viz-container page">
      <div class="page-head">
        <div>
          <a class="back" href="#/">← Proyectos</a>
          <h2>Papelera</h2>
          <p>Los proyectos eliminados quedan aquí y se pueden restaurar. ${puedePurgar ? 'Eliminarlos definitivamente no se puede deshacer.'
            : 'Se comparten con el equipo: sus archivos siguen en la carpeta compartida (Formulación de proyectos › .Herramientas formulación › Intercambio).'}</p>
        </div>
        ${puedePurgar && list.length ? `<div class="actions"><button class="btn btn-danger" data-act="vaciar">${ICON.trash}Vaciar papelera</button></div>` : ''}
      </div>
      ${list.length ? `<div class="tabla-contenedor"><table class="tbl" style="min-width:760px">
        <thead><tr><th>Código</th><th>Proyecto</th><th>Eliminado</th><th></th></tr></thead>
        <tbody>${list.map((p) => `<tr>
          <td class="nowrap"><span class="code-badge">${esc(p.codigo || '—')}</span><span class="ver">v${esc(p.version)}</span></td>
          <td style="min-width:220px"><div class="proj-title">${esc(p.titulo || 'Sin título')}</div><div class="proj-sub">${esc([p.cliente, p.estado].filter(Boolean).join(' · '))}</div></td>
          <td class="nowrap">${p.eliminadoEn ? esc(new Date(p.eliminadoEn).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })) : '—'}${p.eliminadoPor ? `<div class="proj-sub">${esc(p.eliminadoPor)}</div>` : ''}</td>
          <td class="cell-actions nowrap">
            <button type="button" class="btn" data-act="restaurar" data-id="${p.uid}">${ICON.restore}Restaurar</button>
            ${puedePurgar ? `<button type="button" class="btn btn-danger" data-act="purgar" data-id="${p.uid}">Eliminar definitivamente</button>` : ''}
          </td></tr>`).join('')}</tbody></table></div>`
        : '<div class="panel"><p class="muted" style="margin:0">La papelera está vacía.</p></div>'}
    </div>`;
  }

  // ---------------------------------------------------------------------------
  //  CARPETA DE LA OFERTA: elegirla y compararla con la planilla
  // ---------------------------------------------------------------------------
  /* Palabras que no sirven para comparar el nombre de la carpeta con el de la planilla. */
  const COMUNES = new Set(('mantencion mantenimiento mantenciones preventiva preventivo correctiva correctivo servicio servicios ' +
    'sistema sistemas instalacion instalaciones equipo equipos adquisicion reparacion suministro anual ' +
    'para del las los por con una uno sin que').split(' '));
  /* Palabras propias de un título (incluye siglas de tres letras). */
  function palabras(t) { return norm(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !COMUNES.has(w)); }
  /* true si el título de la planilla parece ser la misma oferta que la carpeta: comparten una palabra
     propia o una abreviatura (Admin ~ Administrativo). Con los datos reales marca 3 de 32 carpetas. */
  function fechaUTC(d) {
    if (!(d instanceof Date) || isNaN(d)) return '';
    const z = (n) => String(n).padStart(2, '0');
    return `${z(d.getUTCDate())}-${z(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
  }
  function coincidePlanilla(tituloCarpeta, tituloPlanilla) {
    const a = palabras(tituloCarpeta);
    if (!a.length) return true;
    const b = palabras(tituloPlanilla);
    return a.some((x) => b.some((y) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)))));
  }
  /* Copia de cambios que chocaron con los de otra persona: un proyecto nuevo. */
  function copiaDeCambios(p, sufijo) {
    const cfg = S.getConfig();
    const c = S.cloneProject(p, { codigo: S.nextCodigo(cfg.prefijo, new Date().getFullYear()), version: 1, titulo: (p.titulo || 'Proyecto') + sufijo });
    // La copia no deja su propio Excel en la carpeta de la oferta hasta que alguien lo decida
    if (c.vinculos && c.vinculos.carpetaOferta) { c.vinculos = Object.assign({}, c.vinculos); delete c.vinculos.carpetaOferta; }
    S.upsert(c);
    return c;
  }

  /* Llegó la versión de otra persona mientras aquí había cambios sin subir. */
  function alConflicto(ev) {
    const uid = ev.ids[0];
    const cur = S.get(uid);
    if (!cur) return;
    if (state.project && state.project.uid === uid) { resolverConflicto(cur, ev.base, ev.autores); return; }
    if (!ev.local) return;
    const c = copiaDeCambios(ev.local, ' (cambios sin subir)');
    const quien = ev.autores.length ? ev.autores.join(', ') : ev.origen === 'carpeta' ? 'Otro equipo' : 'Otra persona';
    toast(`${quien} modificó ${cur.codigo} v${cur.version} al mismo tiempo. Tus cambios quedaron en ${c.codigo} v${c.version}.`, true);
    if (!state.project && !location.hash.startsWith('#/guia')) route();
  }

  /* Selector de la carpeta de la oferta: proyecto nuevo, duplicar, importar o cambiar la carpeta. Es un
     formulario (pedido del usuario, 2026-10-06): se elige una carpeta de la lista, o se crea una nueva
     ahí mismo sin salir de él, y se confirma con el botón principal. Devuelve
     { carpeta, req, iniciales } (req: la fila de la planilla, si es la misma oferta), { ninguna: true }
     (sigue sin carpeta) o null (canceló).
     opts: titulo, texto, confirmar (el botón principal), lista (carpetas de la biblioteca),
       leerPlanilla, planilla (true = entregar la fila de la planilla),
       completar (true = el proyecto toma título, ubicación y presupuesto de la planilla), crear
       (función (numero, nombre) → carpeta nueva; sin ella no se ofrece crear), validarNueva (función
       (numero, nombre, lista) → { nombre, cambiado } o lanza el error), sinCarpeta (texto del botón
       para seguir sin carpeta), actual (id de la carpeta actual), buscar (texto inicial), pie,
       iniciales (true = pedir las iniciales del Control de Documentos si este navegador no las tiene). */
  async function elegirCarpeta(opts) {
    const lista = (opts.lista || []).slice();
    const orden = (g) => (g === 'En curso' ? 0 : g === 'Presentada' ? 1 : g === 'Adjudicada' ? 2 : 3);
    const ordenar = () => lista.sort((a, b) => orden(a.grupo) - orden(b.grupo) || String(b.grupo).localeCompare(String(a.grupo)) ||
      (parseInt(b.numero, 10) || 0) - (parseInt(a.numero, 10) || 0) || a.nombre.localeCompare(b.nombre, 'es'));
    ordenar();
    let pl = null;
    const cargaPlanilla = (opts.leerPlanilla ? opts.leerPlanilla() : Promise.resolve(null)).catch((err) => { console.warn('Planilla de ingreso no disponible:', err); return null; });
    let elegida = opts.actual ? lista.find((c) => c.id === opts.actual) || null : null;
    let creada = null;          // la carpeta que se creó en este formulario
    let misma = false;          // «es la misma oferta» cuando la planilla dice otro título
    let iniciales = '';
    // Sin usuario elegido se pide aquí (2026-10-16: de la lista del equipo, ya no escrito a mano)
    const pedirIniciales = !!opts.iniciales && !yo();

    const filas = () => {
      let g = null;
      return lista.map((c) => {
        const r = pl && c.numero ? pl.get(c.numero) : null;
        const aviso = r && !coincidePlanilla(c.titulo, r.titulo);
        const head = c.grupo !== g ? `<div class="cp-grupo" data-g="${esc(c.grupo)}" role="presentation">${esc(c.grupo)}</div>` : '';
        g = c.grupo;
        const sub = r ? (aviso ? `Revisa: en la planilla, el N° ${esc(c.numero)} es «${esc(r.titulo)}»` : `Planilla: ${esc(r.estado || 'sin estado')}`) : '';
        const sel = !!elegida && elegida.id === c.id;
        return `${head}<button type="button" class="cp-fila${sel ? ' sel' : ''}${c.id === opts.actual ? ' actual' : ''}" role="radio" aria-checked="${sel}" data-id="${esc(c.id)}" data-g="${esc(c.grupo)}"
            data-q="${esc(norm([c.numero, c.titulo, r ? r.titulo : ''].join(' ')))}">
          <span class="code-badge">${esc(c.numero || 's/n')}</span>
          <span class="cp-t"><b>${esc(c.titulo)}</b>${sub ? `<span class="cp-sub ${aviso ? 'cp-aviso' : ''}">${aviso ? '▲ ' : ''}${sub}</span>` : ''}</span>
          ${c.nueva ? '<span class="chip ok">Nueva</span>' : ''}${c.id === opts.actual ? '<span class="chip info">Actual</span>' : ''}
          <span class="cp-check" aria-hidden="true">${ICON.check}</span>
        </button>`;
      }).join('');
    };
    const panelNueva = () => `<div class="cp-nueva" id="cp-nueva" role="group" aria-labelledby="cp-nueva-t" hidden>
        <p class="cp-nueva-t" id="cp-nueva-t">${ICON.folder}Nueva carpeta de oferta</p>
        <div class="fila-campos">
          <div class="campo"><label for="cp-num">N° de requerimiento <span class="opc">(opcional)</span></label>
            <div class="combo"><input class="input" id="cp-num" inputmode="numeric" maxlength="6" autocomplete="off" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" placeholder="Ej.: 312"><button type="button" class="combo-btn" data-picker="combo" tabindex="-1" aria-label="Ver los requerimientos de la planilla">${ICON.caret}</button></div></div>
          <div class="campo"><label for="cp-tit">Nombre de la oferta</label>
            <input class="input" id="cp-tit" maxlength="100" autocomplete="off" placeholder="Ej.: Calefacción gimnasio municipal" aria-describedby="cp-previa"></div>
        </div>
        <p class="cp-previa" id="cp-previa" aria-live="polite"></p>
        <div class="actions"><button type="button" class="btn btn-primario btn-sm" id="cp-crear">${ICON.folder}Crear carpeta</button><button type="button" class="btn btn-ghost btn-sm" id="cp-nueva-cerrar">Cancelar</button></div>
      </div>`;

    const prom = ask({
      title: opts.titulo,
      wide: true,
      body: `<p>${opts.texto}</p>
        <div class="cp-barra">
          <div class="campo"><label for="cp-buscar">Buscar carpeta</label>
            <input class="input" id="cp-buscar" type="search" placeholder="N° o nombre, p. ej. 298 o calderas" autocomplete="off" value="${esc(opts.buscar || '')}"></div>
          ${opts.crear ? `<button type="button" class="btn" id="cp-nueva-btn" aria-expanded="false" aria-controls="cp-nueva">${ICON.plus}Crear nueva carpeta</button>` : ''}
        </div>
        ${opts.crear ? panelNueva() : ''}
        <div class="cp-lista" id="cp-lista" role="radiogroup" aria-label="Carpetas de oferta">${filas()}</div>
        <p class="cp-vacio" id="cp-vacio" hidden></p>
        <div class="cp-elegida" id="cp-elegida" role="status" aria-live="polite"></div>
        ${pedirIniciales ? `<div class="campo cp-ini"><label for="cp-ini">¿Quién eres?</label>
          <select class="input" id="cp-ini" aria-describedby="cp-ini-hint">${opcionesUsuario('', 'Elige tus iniciales')}</select>
          <span class="hint" id="cp-ini-hint">Quedas como responsable del proyecto y con tus iniciales se registra la evaluación de costos en el Control de Documentos. Se piden una sola vez en este navegador (después se cambian arriba, en tu usuario).</span></div>` : ''}
        ${opts.pie ? `<p class="hint cp-pie">${opts.pie}</p>` : ''}`,
      buttons: [opts.sinCarpeta ? { label: opts.sinCarpeta, value: 'ninguna', left: true } : null, { label: 'Cancelar' }, { label: opts.confirmar || 'Usar esta carpeta', value: 'ok', primary: true }].filter(Boolean)
    });
    const dlg = $('#modal');
    const inp = $('#cp-buscar');
    const caja = $('#cp-lista');
    const boton = $('#modal .modal-foot .btn-primario');
    const panel = $('#cp-nueva');
    const panelAbierto = () => !!panel && !panel.hidden;
    const pintarBoton = () => { boton.disabled = !elegida || panelAbierto(); };

    /* Qué se eligió y qué toma el proyecto de la planilla */
    const resumen = () => {
      const el = $('#cp-elegida');
      if (!elegida) {
        el.innerHTML = lista.length ? `<span class="muted">Elige una carpeta de la lista${opts.crear ? ' o crea una nueva' : ''}.</span>` : '';
        pintarBoton();
        return;
      }
      const r = pl && elegida.numero ? pl.get(elegida.numero) : null;
      const distinta = !!r && opts.planilla && !coincidePlanilla(elegida.titulo, r.titulo);
      const datos = r ? [r.titulo, r.ubicacion, r.referencia ? `ID de licitación ${r.referencia}` : '', r.presupuesto ? `presupuesto ${dinero(r.presupuesto, 'CLP')} con IVA` : ''].filter(Boolean).join(' · ') : '';
      const conPlanilla = r && !distinta
        ? (opts.completar ? `Toma de la Planilla de Ingreso (N° ${esc(r.numero)}): ${esc(datos)}.` : `N° de requerimiento ${esc(r.numero)} en la Planilla de Ingreso: ${esc(r.titulo || 'sin título')}.`)
        : !r && elegida.numero && pl ? `El N° ${esc(elegida.numero)} no está en la Planilla de Ingreso.` : '';
      el.innerHTML = `<span class="cp-el-t">${ICON.check}<span>${creada && creada.id === elegida.id ? 'Carpeta creada y elegida' : 'Carpeta elegida'}: <b>${esc(elegida.nombre)}</b></span></span>
        ${conPlanilla ? `<span class="cp-el-pl">${conPlanilla}</span>` : ''}
        ${distinta ? `<span class="cp-el-pl cp-aviso">▲ En la planilla, el N° ${esc(r.numero)} es «${esc(r.titulo)}».</span>
          <label class="check-l"><input type="checkbox" id="cp-misma" ${misma ? 'checked' : ''}> Es la misma oferta: ${opts.completar ? 'usar los datos de la planilla (título, ubicación y presupuesto)' : 'unir el proyecto a ese N° de requerimiento'}</label>` : ''}`;
      const m = $('#cp-misma');
      if (m) m.addEventListener('change', () => { misma = m.checked; });
      pintarBoton();
    };
    const elegir = (c, foco) => {
      elegida = c;
      dlg.querySelectorAll('.cp-fila').forEach((b) => {
        const si = b.dataset.id === c.id;
        b.classList.toggle('sel', si);
        b.setAttribute('aria-checked', String(si));
      });
      resumen();
      const iniV = $('#cp-ini');
      if (foco === 'boton') (iniV && !iniV.value.trim() ? iniV : boton).focus();
    };
    const filtrar = () => {
      const t = inp.value.trim();
      const q = norm(t);
      const vis = new Set();
      let n = 0;
      dlg.querySelectorAll('.cp-fila').forEach((b) => {
        b.hidden = !!q && !b.dataset.q.includes(q);
        if (!b.hidden) { vis.add(b.dataset.g); n++; }
      });
      dlg.querySelectorAll('.cp-grupo').forEach((h) => { h.hidden = !vis.has(h.dataset.g); });
      const vacio = $('#cp-vacio');
      if (!lista.length) {
        vacio.innerHTML = `La biblioteca todavía no tiene carpetas de oferta.${opts.crear ? ' <button type="button" class="link-btn" data-crear="">Crear la primera</button>' : ''}`;
      } else if (!n) {
        vacio.innerHTML = `Ninguna carpeta coincide con «${esc(t)}».${opts.crear ? ` <button type="button" class="link-btn" data-crear="${esc(t)}">Crear la carpeta «${esc(t)}»</button>` : ''}`;
      }
      vacio.hidden = n > 0;
      caja.hidden = !n;
      return n;
    };
    const visibles = () => Array.from(dlg.querySelectorAll('.cp-fila')).filter((b) => !b.hidden);

    caja.addEventListener('click', (e) => {
      const b = e.target.closest('.cp-fila');
      const c = b && lista.find((x) => x.id === b.dataset.id);
      if (c) elegir(c);
    });
    caja.addEventListener('dblclick', (e) => {
      const b = e.target.closest('.cp-fila');
      const c = b && lista.find((x) => x.id === b.dataset.id);
      if (c) { elegir(c); if (!boton.disabled) boton.click(); }
    });
    caja.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const vs = visibles();
      const i = vs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const s = vs[e.key === 'ArrowDown' ? Math.min(vs.length - 1, i + 1) : Math.max(0, i - 1)];
      s.focus({ preventScroll: false });
    });
    inp.addEventListener('input', filtrar);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { const v = visibles()[0]; if (v) { e.preventDefault(); v.focus(); } return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const vs = visibles();
      if (vs.length === 1) elegir(lista.find((x) => x.id === vs[0].dataset.id), 'boton');
      else if (!vs.length && opts.crear) abrirPanel(inp.value.trim());
    });

    // ---- Crear una carpeta nueva sin salir del formulario ----
    let abrirPanel = () => {};
    let alCargarPlanilla = () => {};   // el título de la planilla llega después de abrir el panel
    if (opts.crear) {
      const btnNueva = $('#cp-nueva-btn');
      const num = $('#cp-num'), tit = $('#cp-tit'), previaEl = $('#cp-previa'), btnCrear = $('#cp-crear');
      let autoTit = '';
      let tocado = false;
      const validar = opts.validarNueva || ((n, t) => ({ nombre: n ? `${n}. ${t.trim()}` : t.trim(), cambiado: false }));
      const previa = (mostrarError) => {
        const n = num.value.trim(), t = tit.value;
        if (!n && !t.trim() && !mostrarError) {
          previaEl.className = 'cp-previa';
          previaEl.textContent = 'Con el N°, la carpeta queda «N°. Nombre», como las demás ofertas.';
          return null;
        }
        try {
          const c = validar(n, t, lista);
          previaEl.className = 'cp-previa';
          previaEl.innerHTML = `Se creará <b>«${esc(c.nombre)}»</b> en la biblioteca, junto a las ofertas en curso.${c.cambiado ? ' <span class="muted">Los caracteres \\ / : * ? " &lt; &gt; | # % no van en nombres de carpeta: se cambian por «-».</span>' : ''}`;
          return c;
        } catch (err) {
          const mostrar = mostrarError || tocado || !!err.existente;
          previaEl.className = mostrar ? 'cp-previa err' : 'cp-previa';
          previaEl.innerHTML = mostrar ? `${esc(err.message)}${err.existente ? ` <button type="button" class="link-btn" data-usar="${esc(err.existente.id)}">Usar esa carpeta</button>` : ''}` : '';
          return null;
        }
      };
      const desdePlanilla = () => {
        const r = pl && pl.get(String(parseInt(num.value, 10)));
        if (r && r.titulo && (!tit.value.trim() || tit.value === autoTit)) { autoTit = String(r.titulo).slice(0, 100); tit.value = autoTit; }
      };
      abrirPanel = (texto) => {
        const m = /^(\d{1,6})(?:\s*[.\-]\s*|\s+)?(.*)$/.exec(String(texto || '').trim());
        if (m && m[1]) { num.value = m[1]; tit.value = m[2] || ''; autoTit = ''; desdePlanilla(); }
        else if (texto) { tit.value = texto; }
        panel.hidden = false;
        btnNueva.hidden = true;
        btnNueva.setAttribute('aria-expanded', 'true');
        tocado = false;
        previa(false);
        pintarBoton();
        (num.value ? tit : num).focus();
      };
      alCargarPlanilla = () => { if (panelAbierto() && num.value) { desdePlanilla(); previa(false); } };
      const cerrarPanel = (foco) => {
        panel.hidden = true;
        btnNueva.hidden = false;
        btnNueva.setAttribute('aria-expanded', 'false');
        closePop();
        pintarBoton();
        if (foco) btnNueva.focus();
      };
      combos['cp-num'] = {
        label: 'N° de requerimiento', minWidth: 360, vacio: 'La planilla de ingreso aún no está disponible',
        items(texto, actual) {
          if (!pl) return [];
          const q = norm(String(texto || '').trim());
          const usados = new Set(lista.map((c) => String(c.numero || '')).filter(Boolean));
          const todos = Array.from(pl.values()).sort((a, b) => Number(b.numero) - Number(a.numero));
          const calza = (r) => !q || String(r.numero).startsWith(q) || norm(r.titulo).includes(q);
          const item = (r) => ({ value: String(r.numero), selected: String(r.numero) === actual, lead: `<span class="pcode">${esc(r.numero)}</span>`, title: r.titulo || 'Sin título', right: usados.has(String(r.numero)) ? 'ya tiene carpeta' : (r.estado || '') });
          const sin = todos.filter((r) => !usados.has(String(r.numero)) && calza(r)).slice(0, 12).map(item);
          const out = sin.length ? [{ head: 'Sin carpeta todavía' }].concat(sin) : [];
          if (q) {
            const con = todos.filter((r) => usados.has(String(r.numero)) && calza(r)).slice(0, 6).map(item);
            if (con.length) out.push(...(out.length ? [{ sep: true }] : []), { head: 'Ya tienen carpeta' }, ...con);
          }
          return out;
        }
      };
      const crearAhora = async () => {
        tocado = true;
        const c = previa(true);
        if (!c) { (tit.value.trim() ? num : tit).focus(); return; }
        btnCrear.disabled = true;
        btnCrear.textContent = 'Creando la carpeta…';
        panel.setAttribute('aria-busy', 'true');
        try {
          const nueva = Object.assign(await opts.crear(num.value.trim(), tit.value), { nueva: true });
          lista.push(nueva);
          ordenar();
          creada = nueva;
          cerrarPanel(false);
          inp.value = '';
          elegida = nueva;
          caja.innerHTML = filas();
          filtrar();
          resumen();
          const fila = Array.from(dlg.querySelectorAll('.cp-fila')).find((b) => b.dataset.id === nueva.id);
          if (fila) fila.scrollIntoView({ block: 'nearest' });
          const iniV = $('#cp-ini');
          (iniV && !iniV.value.trim() ? iniV : boton).focus();
        } catch (err) {
          previaEl.className = 'cp-previa err';
          previaEl.setAttribute('role', 'alert');
          previaEl.innerHTML = `No se pudo crear la carpeta: ${esc((err && err.message) || String(err))}`;
        } finally {
          btnCrear.disabled = false;
          btnCrear.innerHTML = `${ICON.folder}Crear carpeta`;
          panel.removeAttribute('aria-busy');
        }
      };
      btnNueva.addEventListener('click', () => abrirPanel(inp.value.trim() && !visibles().length ? inp.value.trim() : ''));
      $('#cp-nueva-cerrar').addEventListener('click', () => cerrarPanel(true));
      btnCrear.addEventListener('click', crearAhora);
      num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, ''); desdePlanilla(); previa(false); });
      tit.addEventListener('input', () => { tocado = true; previa(false); });
      [num, tit].forEach((el) => el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !(P && pop.contains(document.activeElement))) { e.preventDefault(); crearAhora(); }
        if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); cerrarPanel(true); }
      }));
    }
    // Botones dentro de los mensajes: «Crear la carpeta …» (búsqueda sin resultado) y «Usar esa carpeta»
    dlg.querySelector('.modal-body').addEventListener('click', (e) => {
      const cr = e.target.closest('[data-crear]');
      if (cr) { abrirPanel(cr.dataset.crear); return; }
      const us = e.target.closest('[data-usar]');
      const c = us && lista.find((x) => x.id === us.dataset.usar);
      if (c) {
        if (panelAbierto()) $('#cp-nueva-cerrar').click();
        inp.value = '';
        filtrar();
        elegir(c, 'boton');
        const fila = Array.from(dlg.querySelectorAll('.cp-fila')).find((b) => b.dataset.id === c.id);
        if (fila) fila.scrollIntoView({ block: 'nearest' });
      }
    });
    const iniEl = $('#cp-ini');
    boton.addEventListener('click', (e) => {
      if (!elegida) { e.preventDefault(); return; }
      if (pedirIniciales) {
        const v = QU() ? QU().valido(iniEl.value) : '';
        if (!v) {
          e.preventDefault();
          iniEl.setAttribute('aria-invalid', 'true');
          $('#cp-ini-hint').textContent = 'Elige tus iniciales: con ellas se registra la evaluación de costos en el Control de Documentos.';
          $('#cp-ini-hint').classList.add('err');
          iniEl.focus();
          return;
        }
        iniciales = v;
      }
    });

    filtrar();
    resumen();
    // Desde «Formular» de Pendientes del equipo (opts.porNumero, el N° de la planilla): la carpeta de ese
    // N° queda elegida y, si todavía no existe, se abre «Nueva carpeta» con el N° y el título de la planilla
    if (opts.porNumero && !elegida) {
      const c = lista.find((x) => String(x.numero || '') === String(opts.porNumero));
      if (c) elegir(c);
      else if (opts.crear) abrirPanel(String(opts.porNumero));
    } else if (opts.nueva && opts.crear && !elegida) {
      // Desde el tablero «Oportunidades» sin N° en la planilla: «Nueva carpeta» abre con el nombre de la
      // licitación (por el campo, no por abrirPanel: un nombre que empieza con números no es un N°)
      abrirPanel('');
      const t = $('#cp-tit');
      if (t) { t.value = opts.nueva; t.dispatchEvent(new Event('input')); }
    }
    if (elegida) {
      const fila = Array.from(dlg.querySelectorAll('.cp-fila')).find((b) => b.dataset.id === elegida.id);
      if (fila) fila.scrollIntoView({ block: 'nearest' });
    }
    cargaPlanilla.then((m) => {
      pl = m;
      if (m && dlg.open && $('#cp-lista')) { caja.innerHTML = filas(); filtrar(); resumen(); alCargarPlanilla(); }
    });
    const v = await prom;
    if (v === 'ninguna') return { ninguna: true };
    if (v !== 'ok' || !elegida) return null;
    pl = pl || await cargaPlanilla;
    let req = pl && elegida.numero ? pl.get(elegida.numero) || null : null;
    if (req && opts.planilla && !coincidePlanilla(elegida.titulo, req.titulo) && !misma) req = null;
    if (iniciales && QU()) QU().elegir(iniciales);
    return { carpeta: elegida, req: opts.planilla ? req : null, iniciales };
  }

  // ---------------------------------------------------------------------------
  //  ANÁLISIS FINANCIERO: enviar los costos del proyecto como costos proyectados,
  //  por la carpeta de intercambio de las herramientas de QUEMPIN (js/intercambio.js).
  // ---------------------------------------------------------------------------
  const QI = () => window.QIntercambio;
  const vinculoAF = (p) => (p && p.vinculos && p.vinculos.analisisFinanciero) || null;
  const fechaHora = (iso) => {
    const d = new Date(iso);
    const z = (n) => String(n).padStart(2, '0');
    return isNaN(d) ? '' : `${z(d.getDate())}-${z(d.getMonth() + 1)}-${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`;
  };
  const ESTADO_ENVIO = {
    'en-buzon': { cls: 'warn', t: 'En espera', d: 'Se aplica en la próxima actualización del Análisis Financiero.' },
    pendiente: { cls: 'bad', t: 'Requiere decisión', d: 'Allá hay valores escritos a mano que no se veían al enviar: revísalos y vuelve a enviar, o que lo confirmen en el Análisis Financiero.' },
    aplicado: { cls: 'ok', t: 'Aplicado', d: '' },
    'sin-cambios': { cls: 'ok', t: 'Aplicado', d: 'El Análisis Financiero ya tenía esos valores.' },
    reemplazado: { cls: 'na', t: 'Reemplazado', d: 'Llegó un envío más reciente para el mismo proyecto.' },
    rechazado: { cls: 'bad', t: 'Rechazado', d: '' },
    descartado: { cls: 'na', t: 'Descartado', d: 'Se descartó en el Análisis Financiero: su planilla quedó como estaba.' }
  };
  const PATRON_TAG = /^[A-Z0-9]{2,10}$/;

  function costosCambiaron(p, r) {
    const u = (vinculoAF(p) || {}).ultimoEnvio;
    if (!u || !u.costos || !QI()) return false;
    const ahora = QI().costosAF(r.totals);
    return Object.keys(ahora).some((k) => ahora[k] !== u.costos[k]);
  }

  /* Paso Evaluación: a qué proyecto se enviaron los costos y en qué quedó el envío */
  function pintarPanelAF() {
    const el = $('#af-panel');
    if (!el || !state.project) return;
    const p = state.project;
    const v = vinculoAF(p);
    const u = v && v.ultimoEnvio;
    let texto;
    if (!u) {
      texto = `<p class="af-linea">${GANADAS.includes(p.estado)
        ? '«Pasar a ejecución» envía sus costos y su venta al Análisis Financiero, y avisa la adjudicación a la planilla: pasan a ser los costos proyectados y la venta del proyecto en ejecución, para compararlos con el gasto real del Centro de Costos.'
        : 'Cuando la oferta se adjudique, sus costos y su venta pasan al Análisis Financiero como costos proyectados y venta del proyecto en ejecución, para compararlos con el gasto real del Centro de Costos.'}</p>`;
    } else {
      const e = ESTADO_ENVIO[u.estado] || ESTADO_ENVIO['en-buzon'];
      const detalle = u.estado === 'aplicado' && u.aplicado ? `Aplicado el ${fechaHora(u.aplicado)}.` : (u.detalle || e.d);
      const visible = v.apodo || (v.nombre && v.nombre !== v.tag ? v.nombre : '');
      texto = `<p class="af-linea"><span class="code-badge">${esc(v.tag)}</span> ${esc(visible)} <button type="button" class="icon-btn af-renombrar" data-act="af-nombre" title="Cambiar el nombre" aria-label="Cambiar el nombre que se ve en los tableros">✎</button></p>
        <p class="af-linea"><span class="chip ${e.cls}">${e.t}</span> Versión ${esc(u.version)} enviada el ${esc(fechaHora(u.fecha))}. ${esc(detalle)}</p>
        ${costosCambiaron(p, state.result) ? '<p class="af-linea af-aviso">Los costos cambiaron desde ese envío: vuelve a enviarlos para actualizar el Análisis Financiero.</p>' : ''}`;
    }
    // Antes de adjudicarse no hay nada que enviar desde aquí (sigue en ⋯ → Enviar costos, para casos especiales)
    const boton = u || GANADAS.includes(p.estado);
    el.innerHTML = `<div class="af-texto" id="af-estado">${texto}</div>
      ${boton ? `<div class="actions">
        ${u ? '<button type="button" class="btn" data-act="af-estado">Actualizar estado</button>' : ''}
        <button type="button" class="btn" data-act="enviar-af">${ICON.enviar}${u ? 'Volver a enviar los costos…' : 'Pasar a ejecución…'}</button>
      </div>` : ''}`;
  }

  /* Lee en la carpeta en qué quedó el último envío. Sin permiso vigente solo lo hace si
     viene de un clic (interactivo): el navegador pide el permiso una vez por sesión. */
  async function actualizarEstadoAF(p, interactivo) {
    const v = vinculoAF(p);
    const X = QI();
    if (!v || !v.ultimoEnvio || !X || !X.disponible()) return;
    const est = await X.estado();
    if (!est.conectada) return;
    if (est.permiso !== 'granted' && !(interactivo && await X.permitir())) return;
    const id = v.ultimoEnvio.id;
    const cat = await X.leerCatalogoAF();
    const r = cat && cat.mensajes ? cat.mensajes[id] : null;
    let nuevo;
    if (await X.enBuzon(id)) {
      nuevo = r && r.estado === 'pendiente'
        ? { estado: 'pendiente', detalle: (r.detalle || []).filter((x) => !/driver\.py/.test(x)).join(' ') }
        : { estado: 'en-buzon', detalle: '' };
    } else if (r) {
      nuevo = { estado: r.estado, detalle: r.estado === 'rechazado' ? (r.detalle || []).join(' ') : '', aplicado: r.fecha || '' };
    } else return;
    const u = v.ultimoEnvio;
    if (nuevo.estado !== u.estado || (nuevo.detalle || '') !== (u.detalle || '')) {
      Object.assign(u, nuevo);
      if (state.project === p) scheduleSave(); else S.upsert(p);
    }
    if (state.project === p) pintarPanelAF();
  }

  /* El nombre que se ve en los tableros y el Portal (2026-11-09, pedido del usuario): solo el «Apodo» del
     Análisis Financiero, con un «datos-proyecto» al buzón. El nombre del proyecto y la Planilla no cambian. */
  async function renombrarAF(p) {
    const v = vinculoAF(p);
    const X = QI();
    if (!v || !X || !X.disponible()) { toast('Para cambiar el nombre, conecta la carpeta de intercambio.', true); return; }
    const est = await X.estado();
    if (!est.conectada || (est.permiso !== 'granted' && !(await X.permitir()))) { toast('Sin permiso para usar la carpeta de intercambio.', true); return; }
    const cat = await X.leerCatalogoAF();
    const q = ((cat && cat.proyectos) || []).find((x) => String(x.tag) === v.tag);
    if (!q) { toast(`El proyecto ${v.tag} no está en el Análisis Financiero.`, true); return; }
    // Si hay otro cambio de nombre esperando en el buzón, ese es el que se vio
    const previos = (await X.leerBuzon({ tipos: ['datos-proyecto'], destino: 'analisis-financiero' }))
      .filter((m) => m && m.proyecto && m.proyecto.tag === v.tag && m.valores && 'Apodo' in m.valores)
      .sort((a, b) => String(a.origen && a.origen.enviado).localeCompare(String(b.origen && b.origen.enviado)));
    const visto = previos.length ? previos[previos.length - 1].valores.Apodo : (q.apodo || null);
    const actual = visto || q.nombre || v.tag;
    const r = await ask({
      title: 'Nombre del proyecto',
      body: `<p class="small muted">Nombre en el Análisis Financiero: «${esc(q.nombre || v.tag)}». Si lo dejas vacío, se ve ese.</p>
        <div class="campo"><label for="af-apodo">Nombre que se ve</label><input id="af-apodo" class="input" type="text" maxlength="60" autocomplete="off" value="${esc(actual)}"></div>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Guardar', value: 'ok', primary: true }]
    });
    if (r !== 'ok') return;
    const nuevo = String(($('#af-apodo') || {}).value || '').replace(/\s+/g, ' ').trim();
    if (nuevo === actual) return;
    const m = X.mensajeApodo(v.tag, nuevo, visto, usuarioActual(p), q.nombre || '');
    try {
      await X.enviar(m);
      v.apodo = nuevo || '';
      if (state.project === p) { scheduleSave(); pintarPanelAF(); } else S.upsert(p);
      toast(`Nombre pedido: «${nuevo || q.nombre}». Llega a los tableros y al Portal con la próxima vuelta del procesador.`, false, 6000);
    } catch (e) {
      toast(`No se pudo dejar el pedido: ${(e && e.message) || e}`, true);
    }
  }

  /* Proyecto del Análisis Financiero más parecido (título y cliente), si hay uno claro */
  function sugerirTag(p, proyectos) {
    const mias = new Set(palabras(`${p.titulo} ${p.cliente}`));
    if (!mias.size) return '';
    const puntajes = proyectos.map((q) => ({ tag: q.tag, n: palabras(`${q.nombre} ${q.cliente}`).filter((w) => mias.has(w)).length }))
      .sort((a, b) => b.n - a.n);
    return puntajes[0] && puntajes[0].n > 0 && (!puntajes[1] || puntajes[0].n > puntajes[1].n) ? puntajes[0].tag : '';
  }

  function tablaComparacionAF(q, costos, r) {
    const cats = QI().CATEGORIAS_AF.map((c) => c.k);
    const hoy = (q && q.proyectados) || {};
    const origen = (q && q.origen) || {};
    let pisa = [];
    const filas = cats.map((c) => {
      const a = hoy[c];
      const n = costos[c];
      const tiene = a !== null && a !== undefined && a !== '';
      const manual = tiene && !origen[c];
      const cambia = !tiene || Math.round(Number(a)) !== n;
      if (manual && cambia) pisa.push(c);
      const nota = !q ? '' : !tiene ? '<span class="af-origen">vacío</span>'
        : origen[c] ? `<span class="af-origen">del formulador: ${esc(String(origen[c].fuente || '').split(' · ')[0].replace(/^Formulación /, ''))}</span>` : '<span class="af-origen">escrito a mano</span>';
      return `<tr class="${cambia ? 'cambia' : ''} ${manual && cambia ? 'pisa' : ''}">
          <td>${esc(c)}</td>
          ${q ? `<td class="num hoy">${tiene ? dinero(Number(a)) : '—'}${nota}</td>` : ''}
          <td class="num nuevo">${dinero(n)}</td></tr>`;
    }).join('');
    const suma = (o) => cats.reduce((s, c) => s + (Number(o[c]) || 0), 0);
    const reales = q && q.reales ? suma(q.reales) : null;
    const t = r.totals;
    return `<div class="tabla-contenedor"><table class="tbl af-tabla">
        <thead><tr><th>Categoría</th>${q ? '<th class="num">Hoy en el Análisis Financiero</th>' : ''}<th class="num">Se enviará</th></tr></thead>
        <tbody>${filas}</tbody>
        <tfoot><tr><td>Costo directo</td>${q ? `<td class="num">${dinero(suma(hoy))}</td>` : ''}<td class="num">${dinero(suma(costos))}</td></tr></tfoot>
      </table></div>
      ${pisa.length ? `<p class="af-linea af-aviso">Reemplazará valores escritos a mano en el Análisis Financiero: ${esc(pisa.join(', '))}.</p>` : ''}
      ${q && reales !== null ? `<p class="af-nota">Costo real a la fecha según Centro de Costos: ${dinero(reales)}${ok(Number(q.avance)) ? ` · avance ${pct(Number(q.avance))}` : ''}.</p>` : ''}
      ${(t.gg || 0) + (t.imp || 0) > 0 ? `<p class="af-nota">Gastos generales (${dinero(t.gg)}) e imprevistos (${dinero(t.imp)}) no se envían: el Análisis Financiero compara costos directos.</p>` : ''}`;
  }

  /* Envía los costos del proyecto (abierto o elegido en la lista) al Análisis Financiero */
  async function enviarAF(id) {
    const p = (id && S.get(id)) || state.project;
    const X = QI();
    if (!p || !X) return false;
    if (saveTimer && state.project === p) saveNow();
    const r = p === state.project ? state.result : computeProject(p);
    if (!(r.totals.cd > 0)) { toast('El proyecto todavía no tiene costos que enviar.', true); return false; }
    if (monedaDe(p) !== 'CLP') { toast(`El Análisis Financiero lleva pesos chilenos y este proyecto está en ${MONEDAS[monedaDe(p)].corto}: sus costos no se pueden enviar.`, true); return false; }
    if (!X.disponible()) { await enviarAFDescarga(p, r); return false; }

    let est = await X.estado();
    if (!est.conectada) {
      const v = await ask({
        title: 'Conectar con el Análisis Financiero',
        body: `<p>El formulador y el Análisis Financiero se comunican por una carpeta de la biblioteca <b>Formulación de proyectos - Documentos</b> (sincronizada en tu OneDrive).
          Elige la biblioteca una vez y este navegador la recordará.</p>
          <p class="small muted">El navegador pedirá permiso para ver y guardar archivos en esa carpeta. Solo se usan los archivos del intercambio; nada sale de tu equipo ni de OneDrive.</p>`,
        buttons: [{ label: 'Cancelar' }, { label: 'Elegir la carpeta', value: 'elegir', primary: true }]
      });
      if (v !== 'elegir') return;
      try { est = await X.conectar(); } catch (e) {
        if (!e || e.name !== 'AbortError') toast((e && e.message) || 'No se pudo abrir la carpeta.', true);
        return;
      }
    } else if (est.permiso !== 'granted' && !(await X.permitir())) {
      toast('Sin permiso para usar la carpeta de intercambio.', true);
      return;
    }

    const cat = await X.leerCatalogoAF();
    const proyectos = ((cat && cat.proyectos) || []).slice().sort((a, b) => String(a.tag).localeCompare(String(b.tag)));
    const v0 = vinculoAF(p);
    // El proyecto del AF con el mismo N° de requerimiento es el que corresponde; si no hay, el más parecido
    const req = QH() ? QH().reqDe(p) : null;
    // La ficha lleva el N° en «N° Requerimiento» o como TAG (TAG = N° desde el 2026-11-05). Solo con el campo, la
    // ficha 312 (sin N° escrito) perdía contra JUNJ, recordada por palabras parecidas (2026-11-18).
    const porReq = req ? proyectos.find((q) => String(q.req || '') === req) || proyectos.find((q) => String(q.tag || '') === req) : null;
    // La ficha que lleva el N° manda sobre la que se recuerda del envío anterior: si aquel fue a la ficha de otro
    // proyecto (con el mismo nombre de cliente), no se vuelve a proponer (2026-11-03).
    const recordadaOtra = !!(v0 && porReq && porReq.tag !== v0.tag);
    const sugerido = recordadaOtra ? porReq.tag : v0 ? v0.tag : porReq ? porReq.tag : sugerirTag(p, proyectos);
    const costos = X.costosAF(r.totals);
    const opciones = proyectos.map((q) => `<option value="${esc(q.tag)}" ${q.tag === sugerido ? 'selected' : ''}>${esc(q.tag)} · ${esc(q.nombre || '')}${q.cliente && q.cliente !== q.nombre ? ` (${esc(q.cliente)})` : ''}</option>`).join('');
    const enLista = proyectos.some((q) => q.tag === sugerido);
    // Oferta adjudicada (y abierta): el mismo envío lleva la venta y el aviso a la planilla. Es «pasar a
    // ejecución»: un clic en vez de tres (pedido del usuario, 2026-10-05: simplificar pasos).
    let extra = null;
    if (p === state.project && GANADAS.includes(p.estado) && QH()) {
      const [docs, reqs] = await Promise.all([QH().publicacion('documentos-comerciales', true), QH().requerimientos(true)]);
      const cots = QH().cotizacionesDe(p, docs);
      const vi = valorConIva(p, cots);
      const cambios = req ? QH().cambiosParaPlanilla(p, vi.valor) : null;
      const fila = req ? ((reqs && reqs.requerimientos) || []).find((x) => String(x.numero) === req) || null : null;
      const ult = ((p.vinculos || {}).planilla || {}).ultimaSugerencia;
      extra = {
        mv: montoVenta(p, cots), vi, cambios, fila,
        yaVenta: !!((p.vinculos || {}).ventaAF || {}).ultimoEnvio,
        yaPlanilla: !cambios || planillaMuestra(fila, cambios) || (!!ult && mismosCambios(ult.cambios, cambios))
      };
    }
    const promesa = ask({
      title: extra ? 'Pasar el proyecto a ejecución' : 'Enviar costos al Análisis Financiero',
      wide: true,
      body: `<p>Los costos de <b>${esc(p.codigo || 'este proyecto')} v${esc(p.version)}</b> pasan a ser los <b>costos proyectados</b> del proyecto que elijas${extra ? '; en el mismo envío van la venta y el aviso a la planilla' : ''}.
          Se aplican en la próxima actualización del Análisis Financiero, con respaldo, y nunca reemplazan un valor escrito a mano que no se vea acá.</p>
        ${cat ? '' : '<p class="af-linea af-aviso">La carpeta todavía no tiene la lista de proyectos del Análisis Financiero (se publica en su próxima actualización). Puedes enviar escribiendo el TAG.</p>'}
        ${recordadaOtra ? `<p class="af-linea af-aviso">La vez anterior se envió a <b>${esc(v0.tag)}</b>, pero la ficha del N° ${esc(req)} en el Análisis Financiero es <b>${esc(porReq.tag)}</b>: se propone esa.</p>` : ''}
        <div class="fila-campos">
          <div class="campo ancho"><label for="af-tag">Proyecto en el Análisis Financiero</label>
            <select class="input" id="af-tag">
              <option value="">Elige un proyecto…</option>${opciones}
              <option value="__otro__" ${sugerido && !enLista ? 'selected' : ''}>Otro: escribir el TAG (proyecto nuevo o que aún no aparece)</option>
            </select>
            ${cat && cat.generado ? `<span class="hint">Lista del ${esc(fechaHora(cat.generado))}.</span>` : ''}</div>
        </div>
        <div class="fila-campos" id="af-otro" hidden>
          <div class="campo"><label for="af-otro-tag">TAG</label><input class="input" id="af-otro-tag" maxlength="10" autocomplete="off" placeholder="Ej.: OBRA" value="${sugerido && !enLista ? esc(sugerido) : ''}">
            <span class="hint">El prefijo del N° de referencia en Centro de Costos.</span></div>
          <div class="campo"><label for="af-otro-nombre">Nombre, si es un proyecto nuevo</label><input class="input" id="af-otro-nombre" value="${esc(p.titulo || '')}">
            <span class="hint">Si el TAG no existe, el Análisis Financiero crea el proyecto con este nombre.</span></div>
        </div>
        <div id="af-comparacion"></div>
        ${extra ? `<fieldset class="af-extra"><legend>En el mismo envío</legend>
          <label class="check-l"><input type="checkbox" id="af-con-venta" ${extra.yaVenta || !(extra.mv.monto > 0) ? '' : 'checked'} ${extra.mv.monto > 0 ? '' : 'disabled'}>
            <span>La venta al Análisis Financiero: <b>${dinero(extra.mv.monto, 'CLP')}</b> sin IVA, ${esc(extra.mv.texto)}.${extra.yaVenta ? ' Ya se envió una: márcala para enviarla otra vez.' : ''}</span></label>
          ${extra.cambios ? `<label class="check-l"><input type="checkbox" id="af-con-planilla" ${extra.yaPlanilla ? '' : 'checked'}>
            <span>El aviso a la Planilla de Ingreso (N° ${esc(req)}): <b>${esc(extra.cambios.estado)}</b>${extra.cambios.valorAdjudicado ? ` con ${dinero(extra.cambios.valorAdjudicado, 'CLP')} (${esc(extra.vi.texto)})` : ''}.${extra.yaPlanilla ? ' La planilla ya lo tiene o ya se avisó.' : ''}</span></label>`
            : `<p class="af-nota">Sin N° de requerimiento no se puede avisar a la Planilla de Ingreso: escríbelo en el paso 1.</p>`}
        </fieldset>` : ''}`,
      buttons: [{ label: 'Cancelar' }, { label: 'Enviar al Análisis Financiero', value: 'enviar', primary: true }]
    });

    const sel = $('#af-tag'), otroTag = $('#af-otro-tag'), otroNombre = $('#af-otro-nombre');
    const conVenta = $('#af-con-venta'), conPlanilla = $('#af-con-planilla');
    const boton = $('#modal .modal-foot .btn-primario');
    const elegido = () => {
      if (sel.value !== '__otro__') return sel.value ? { tag: sel.value, q: proyectos.find((q) => q.tag === sel.value) } : null;
      const tag = otroTag.value.trim().toUpperCase();
      if (!PATRON_TAG.test(tag)) return null;
      const q = proyectos.find((x) => x.tag === tag);
      if (!q && !otroNombre.value.trim()) return null;
      return { tag, q, nuevo: !q };
    };
    const pintar = () => {
      $('#af-otro').hidden = sel.value !== '__otro__';
      const d = elegido();
      boton.disabled = !d;
      $('#af-comparacion').innerHTML = d ? tablaComparacionAF(d.q, costos, r)
        + (d.nuevo ? `<p class="af-nota">${esc(d.tag)} no está en la lista del Análisis Financiero: si allá no existe, se crea «${esc(otroNombre.value.trim())}».</p>` : '')
        : '<p class="af-nota">Elige el proyecto para ver qué cambiará.</p>';
    };
    sel.addEventListener('change', pintar);
    otroTag.addEventListener('input', pintar);
    otroNombre.addEventListener('input', pintar);
    pintar();
    if (await promesa !== 'enviar') return false;

    const d = elegido();
    if (!d) return false;
    const destino = d.nuevo ? { tag: d.tag, nombre: otroNombre.value.trim(), crear: true } : { tag: d.tag };
    const visto = d.q ? d.q.proyectados : null;
    const m = X.mensajePresupuesto(p, r.totals, destino, visto, usuarioActual(p));
    try { await X.enviar(m); } catch (e) {
      toast('No se pudo dejar el envío en la carpeta: ' + ((e && e.message) || e), true);
      return false;
    }
    registrarEnvioAF(p, d.tag, d.q ? d.q.nombre : destino.nombre, m);
    if (!extra) { toast(`Enviado al Análisis Financiero (${d.tag}): se aplica en su próxima actualización`); return true; }

    const tambien = [], fallas = [];
    if (conVenta && conVenta.checked) {
      // El AF decide en orden de envío (al segundo): la venta de un proyecto que crea este mismo
      // envío tiene que llegar después.
      if (d.nuevo) await new Promise((ok) => setTimeout(ok, 1100));
      try { await dejarVenta(p, d.tag, extra.mv, d.q, !!d.nuevo); tambien.push('la venta'); } catch (e) { fallas.push('la venta (' + ((e && e.message) || e) + ')'); }
    }
    if (conPlanilla && conPlanilla.checked) {
      try { await dejarAviso(p, req, extra.cambios, extra.fila); tambien.push('el aviso a la planilla'); } catch (e) { fallas.push('el aviso a la planilla (' + ((e && e.message) || e) + ')'); }
    }
    scheduleSave();
    QH().olvidar();
    pintarHerramientas();
    pintarSigue();
    if (fallas.length) toast(`Los costos quedaron enviados, pero no se pudo dejar ${fallas.join(' ni ')}.`, true);
    else toast(`Enviado al Análisis Financiero (${d.tag}): costos${tambien.length ? `, ${tambien.join(' y ')}` : ''}. Se aplica en su próxima actualización.`, false, 5000);
    return true;
  }

  function registrarEnvioAF(p, tag, nombre, m) {
    p.vinculos = Object.assign({}, p.vinculos, {
      analisisFinanciero: {
        tag, nombre: nombre || '',
        ultimoEnvio: { id: m.id, fecha: m.origen.enviado, version: p.version, costos: m.costos, estado: 'en-buzon' }
      }
    });
    if (state.project === p) { scheduleSave(); pintarPanelAF(); } else S.upsert(p);
  }

  /* Navegadores sin acceso a carpetas (Firefox, Safari, celulares): descargar el envío para
     dejarlo a mano en «.Herramientas formulación › Intercambio › buzon». */
  async function enviarAFDescarga(p, r) {
    const X = QI();
    const v0 = vinculoAF(p);
    const v = await ask({
      title: 'Enviar costos al Análisis Financiero',
      body: `<p>Este navegador no puede abrir carpetas: se descarga el envío y lo dejas en <b>Formulación de proyectos › .Herramientas formulación › Intercambio › buzon</b>. Con Chrome o Edge de escritorio se hace solo.</p>
        <div class="fila-campos">
          <div class="campo"><label for="afd-tag">TAG del proyecto</label><input class="input" id="afd-tag" maxlength="10" autocomplete="off" value="${esc(v0 ? v0.tag : '')}"><span class="hint">El prefijo del N° de referencia en Centro de Costos.</span></div>
          <div class="campo"><label for="afd-nombre">Nombre, si es un proyecto nuevo</label><input class="input" id="afd-nombre" value="${esc(p.titulo || '')}"></div>
        </div>
        <label class="check-l"><input type="checkbox" id="afd-crear"> Es un proyecto nuevo: crearlo si el TAG no existe</label>
        ${tablaComparacionAF(null, X.costosAF(r.totals), r)}`,
      buttons: [{ label: 'Cancelar' }, { label: 'Descargar el envío', value: 'bajar', primary: true }]
    });
    if (v !== 'bajar') return;
    const tag = $('#afd-tag').value.trim().toUpperCase();
    if (!PATRON_TAG.test(tag)) { toast('El TAG debe tener 2 a 10 letras o números.', true); return; }
    const crear = $('#afd-crear').checked;
    const nombre = $('#afd-nombre').value.trim();
    const m = X.mensajePresupuesto(p, r.totals, crear ? { tag, nombre, crear: true } : { tag }, null, usuarioActual(p));
    X.descargar(m);
    registrarEnvioAF(p, tag, crear ? nombre : '', m);
    toast('Envío descargado: déjalo en Formulación de proyectos › .Herramientas formulación › Intercambio › buzon');
  }

  /* Configuración: carpeta de intercambio conectada en este navegador */
  async function pintarCfgAF() {
    const el = $('#cfg-af');
    const X = QI();
    if (!el || !X) return;
    if (!X.disponible()) {
      el.innerHTML = `<p class="af-linea">Este navegador no puede abrir carpetas (usa Chrome o Edge de escritorio). Cada proyecto se descarga para dejarlo en <b>${esc(BUZON_EQUIPO)}</b>; los envíos al Análisis Financiero, también.</p>`;
      return;
    }
    const est = await X.estado();
    // En modo local la carpeta es obligatoria: no se ofrece «Olvidar» (solo cambiarla).
    // Interfaz limpia (2026-11-06): qué carpeta es, a la vista; para qué sirve, en el «i». Que falte la biblioteca completa sí se ve.
    const queEs = 'Todos los proyectos se guardan ahí para el equipo («.Herramientas formulación › Intercambio › publicado › formulador»), y desde ahí se envían costos al Análisis Financiero. Elige la biblioteca «Formulación de proyectos - Documentos» sincronizada en tu OneDrive.'
      + (est.conectada && est.biblioteca ? ' El Excel de cada proyecto se guarda además en la carpeta de su oferta, que se elige una vez por presupuesto.' : '');
    el.innerHTML = `<p class="af-linea">${est.conectada ? `Carpeta conectada: <b>${esc(est.nombre)}</b>` : est.movida ? 'La carpeta que estaba conectada cambió de lugar.' : 'Sin conectar.'} ${infoTexto(queEs)}</p>
      ${est.conectada && !est.biblioteca ? '<p class="af-linea">Para guardar también el Excel de cada proyecto en la carpeta de su oferta, conecta la biblioteca <b>Formulación de proyectos - Documentos</b> completa (ahora está conectada solo una carpeta de adentro).</p>' : ''}
      <div class="actions"><button type="button" class="btn btn-sm" data-act="af-carpeta">${ICON.folder}${est.conectada ? 'Cambiar carpeta' : 'Conectar carpeta'}</button>
</div>
      <p class="af-nota" id="cfg-pulso"></p>`;
    if (est.conectada && est.permiso === 'granted' && QH()) {
      const l = QH().lecturaEstado(await QH().publicacion('estado', true));
      const pulso = $('#cfg-pulso');
      if (pulso && l) pulso.innerHTML = `<span class="dot ${l.nivel}" aria-hidden="true"></span> ${esc(l.texto)}`;
    }
  }

  // ---------------------------------------------------------------------------
  //  OTRAS HERRAMIENTAS QUEMPIN (plan de integración, 2026-10-01): N° de requerimiento de la
  //  Planilla de Ingreso, precios de referencia del Cotizador Histórico, sesgo real del
  //  presupuesto, cotización en Sistema QUEMPIN, venta, sugerencias a la Planilla y registro en
  //  el Control de Documentos. La lógica (mensajes, lecturas, búsqueda) vive en js/herramientas.js.
  // ---------------------------------------------------------------------------
  const QH = () => window.QHerramientas;
  /* Quién manda un mensaje a otra herramienta: el usuario elegido (desde el 2026-10-16 va antes que el
     responsable del proyecto: firma quien lo envía) */
  const usuarioActual = (p) => { return yo() || (p && p.responsable) || S.getConfig().responsable || ''; };

  /* ¿Se puede leer la carpeta sin pedir nada? (los pintores no pueden abrir diálogos) */
  async function carpetaLista() {
    const X = QI();
    if (!X || !QH() || !X.disponible()) return false;
    const est = await X.estado();
    return est.conectada && est.permiso === 'granted';
  }
  /* Desde un clic: conecta la carpeta o pide el permiso de la sesión. true = lista. */
  async function asegurarCarpeta() {
    const X = QI();
    if (!X || !QH()) return false;
    if (!X.disponible()) { toast('Este navegador no puede abrir la carpeta del equipo: usa Chrome o Edge de escritorio.', true); return false; }
    const est = await X.estado();
    if (est.conectada) {
      if (est.permiso === 'granted' || await X.permitir()) return true;
      toast('Sin permiso para usar la carpeta de intercambio.', true);
      return false;
    }
    const v = await ask({
      title: 'Conectar la carpeta del equipo',
      body: `<p>Las herramientas de QUEMPIN se comunican por una carpeta de la biblioteca <b>Formulación de proyectos - Documentos</b> (sincronizada en tu OneDrive). Elige la biblioteca una vez y este navegador la recordará.</p>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Elegir la carpeta', value: 'elegir', primary: true }]
    });
    if (v !== 'elegir') return false;
    try { await X.conectar(); QH().olvidar(); return true; } catch (e) {
      if (!e || e.name !== 'AbortError') toast((e && e.message) || 'No se pudo abrir la carpeta.', true);
      return false;
    }
  }

  // ---- N° de requerimiento (paso 1) ------------------------------------------------
  const REQ_RECIENTES = 20;
  let reqLista = [];   // la planilla completa, del N° más alto (el último ingresado) al más bajo
  const enLaPlanilla = (datos) => (datos && datos.origen === 'planilla' ? 'la planilla de ingreso' : 'la planilla de ingreso publicada');
  /* Código del proyecto (pedido del usuario, 2026-10-19): «N° de proyecto + nombre», igual al nombre de la
     carpeta de su oferta («312. Gimnasio municipal»). Con carpeta, su nombre; sin ella, el que tendría con el N°
     de requerimiento y el título. Reemplaza a un código automático (vacío, el correlativo QMPN-año-N, el
     QMPN-año-N° de antes del 2026-10-19 o uno «N°. …»), nunca a uno escrito a mano. */
  const PREFIJO_REQ = 'QMPN';
  const escRe = (t) => String(t).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  function codigoPropuesto(p, req) {
    const v = QO() && QO().vinculo(p);
    if (v) return v.nombre;
    return QO() ? QO().nombreOferta(req || (QH() && QH().reqDe(p)) || '', p.titulo) : '';
  }
  function codigoAutomatico(codigo, p) {
    const c = String(codigo || '').trim();
    const prefijos = [PREFIJO_REQ, S.getConfig().prefijo, 'QPN'].filter(Boolean).map(escRe).join('|');
    if (!c || new RegExp(`^(${prefijos})-\\d{4}-\\d+$`, 'i').test(c) || /^\d{1,6}\.\s/.test(c)) return true;
    const v = p && QO() && QO().vinculo(p);
    return !!p && ((!!v && c === v.nombre) || (!!QO() && c === QO().nombreOferta('', p.titulo)));
  }
  /* Deja como código el nombre de la carpeta (o «N°. Nombre») si el actual es automático. Si otra formulación de la misma oferta ya tiene esa versión, esta pasa a la
     siguiente. true = cambió. */
  function ajustarCodigo(p, req) {
    if (!codigoAutomatico(p.codigo, p)) return false;
    const c = codigoPropuesto(p, req);
    if (!c || c === p.codigo) return false;
    p.codigo = c;
    const mismas = S.all().filter((x) => x.uid !== p.uid && x.codigo === c);
    if (mismas.some((x) => String(x.version) === String(p.version))) p.version = mismas.reduce((a, x) => Math.max(a, parseInt(x.version, 10) || 1), 1) + 1;
    return true;
  }
  /* Opciones del N°: los 20 últimos ingresados (el N° es correlativo), del más nuevo al más antiguo.
     Con texto escrito quedan los que empiezan con ese N° o lo tienen en el título, y detrás los
     anteriores que calzan (hasta 20 más). */
  combos['f-req'] = {
    label: 'N° de requerimiento', minWidth: 360,
    vacio: 'La lista de la planilla de ingreso aún no está disponible',
    items(texto, actual) {
      const q = norm(String(texto || '').trim());
      const calza = (r) => !q || String(r.numero).startsWith(q) || norm(r.titulo).includes(q);
      const item = (r) => ({ value: String(r.numero), selected: String(r.numero) === actual, lead: `<span class="pcode">${esc(r.numero)}</span>`, title: r.titulo || 'Sin título', right: r.estado || '' });
      const recientes = reqLista.slice(0, REQ_RECIENTES).filter(calza).map(item);
      const anteriores = q ? reqLista.slice(REQ_RECIENTES).filter(calza).slice(0, REQ_RECIENTES).map(item) : [];
      const out = recientes.length ? [{ head: 'Últimos ingresados' }].concat(recientes) : [];
      if (anteriores.length) out.push(...(out.length ? [{ sep: true }] : []), { head: 'Anteriores' }, ...anteriores);
      return out;
    }
  };
  function campoRequerimiento(p) {
    const v = (p.vinculos && p.vinculos.requerimiento) || null;
    const planillaWeb = PLANILLA_WEB;
    return `<div class="campo ancho"><label for="f-req">N° de requerimiento <span class="opc">(Planilla de Ingreso)</span> ${info(`El N° con que se registró el requerimiento: une este proyecto con su cotización, el Análisis Financiero y el Flujo de Caja. La lista muestra los ${REQ_RECIENTES} últimos ingresados; para uno anterior, escribe su N° o parte del título.`)}</label>
        <div class="req-fila"><div class="combo"><input class="input" id="f-req" inputmode="numeric" autocomplete="off" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" value="${esc(v && v.numero ? v.numero : '')}" placeholder="Ej.: 280"><button type="button" class="combo-btn" data-picker="combo" tabindex="-1" aria-label="Ver los requerimientos">${ICON.caret}</button></div>
          <button type="button" class="btn btn-sm" data-act="req-completar" data-tip="<b>Completar desde la planilla</b>Trae el título, el cliente, la ubicación, el ID de licitación y el presupuesto del requerimiento. Lo que ya tiene otro dato se muestra antes de reemplazarlo. Deja como código «N°. Nombre», igual que el nombre de la carpeta de la oferta.">Completar desde la planilla</button>
          ${planillaWeb ? `<a class="link-btn req-abrir" href="${esc(planillaWeb)}" target="_blank" rel="noopener" data-tip="<b>Abrir la planilla de ingreso</b>Se abre en Excel para la web, en otra pestaña, para buscar o verificar el N°.">${ICON.open}Abrir la planilla</a>` : ''}</div>
        <span class="hint en-icono" id="req-hint">El N° con que se registró el requerimiento: une este proyecto con su cotización, el Análisis Financiero y el Flujo de Caja. La lista muestra los ${REQ_RECIENTES} últimos ingresados; para uno anterior, escribe su N° o parte del título.</span></div>`;
  }
  async function pintarRequerimiento() {
    const hint = $('#req-hint');
    const p = state.project;
    if (!$('#f-req') || !p || !(await carpetaLista())) return;
    const datos = await QH().requerimientos();
    if (state.project !== p || !$('#f-req')) return;
    reqLista = ((datos && datos.requerimientos) || []).slice().sort((a, b) => b.numero - a.numero);
    const req = QH().reqDe(p);
    const r = req && reqLista.find((x) => String(x.numero) === req);
    if (hint && (r || (req && reqLista.length))) hint.classList.remove('en-icono');   // un dato o un aviso: se ve
    if (hint && r) {
      hint.textContent = `${r.titulo || 'Sin título'} · ${r.estado || 'sin estado'}${ok(r.presupuesto) ? ` · presupuesto ${dinero(r.presupuesto, 'CLP')} con IVA` : ''}${r.cierre ? ` · cierre ${fechaCorta(String(r.cierre).slice(0, 10))}` : ''}`;
    } else if (hint && req && reqLista.length) {
      hint.textContent = `El N° ${req} no está en ${enLaPlanilla(datos)}.`;
    }
  }
  function fijarRequerimiento(valor) {
    const p = state.project;
    const n = String(valor || '').trim().replace(/\D/g, '');
    const vinculos = Object.assign({}, p.vinculos);
    if (!n) delete vinculos.requerimiento;
    else vinculos.requerimiento = { numero: n };
    p.vinculos = vinculos;
    scheduleSave();
    pintarRequerimiento();
    pintarSigue();
  }
  async function completarDesdePlanilla() {
    const p = state.project;
    const req = QH() && QH().reqDe(p);
    if (!req) { toast('Primero escribe el N° de requerimiento.', true); return; }
    if (!(await asegurarCarpeta())) return;
    const datos = await QH().requerimientos(true);
    const r0 = ((datos && datos.requerimientos) || []).find((x) => String(x.numero) === req);
    if (!r0) { toast(`El N° ${req} no está en ${enLaPlanilla(datos)}.`, true); return; }
    // La casilla de un dato geográfico de Excel se lee vacía en el navegador: vale lo que publica el procesador
    const r = Object.assign({}, r0);
    if (['ubicacion', 'cliente'].some((k) => !String(r[k] || '').trim())) {
      const pub = await QH().publicacion('requerimientos', true).catch(() => null);
      const rp = ((pub && pub.requerimientos) || []).find((x) => String(x.numero) === req && norm(x.titulo) === norm(r.titulo)) || {};
      ['ubicacion', 'cliente'].forEach((k) => { if (!String(r[k] || '').trim() && rp[k]) r[k] = rp[k]; });
    }
    /* Pedido del equipo (2026-11-12): lo que la planilla dice distinto reemplaza a lo del proyecto. Lo vacío se llena
       sin preguntar; lo que ya tiene otro texto se muestra antes (actual → planilla) y se reemplaza lo marcado. */
    const par = p.parametros;
    const txt = (v) => String(v === null || v === undefined ? '' : v).trim();
    const campos = [];
    const campo = (etiqueta, actual, nuevo, poner) => { if (txt(nuevo) && txt(actual) !== txt(nuevo)) campos.push({ etiqueta, actual: txt(actual), nuevo: txt(nuevo), poner }); };
    campo('título', p.titulo, r.titulo, () => { p.titulo = txt(r.titulo); });
    campo('cliente', p.cliente, r.cliente, () => { p.cliente = txt(r.cliente); });
    campo('ubicación', p.ubicacion, r.ubicacion, () => { p.ubicacion = txt(r.ubicacion); });
    // Solo lo que lleva su categoría: un trato directo no tiene ID de licitación ni presupuesto con que competir
    if (S.conId(p)) campo(S.categoriaDe(p) === 'Compra ágil' ? 'ID de la compra ágil' : 'ID de licitación', p.idLicitacion, r.referencia, () => { p.idLicitacion = txt(r.referencia); });
    if (S.conPresupuesto(p) && ok(r.presupuesto) && r.presupuesto > 0) {
      const hay = num(par.presupuestoMaximo) > 0;
      const igual = hay && num(par.presupuestoMaximo) === r.presupuesto && !!par.presupuestoIncluyeIva;
      if (!igual) campos.push({ etiqueta: 'presupuesto (con IVA)', actual: hay ? `${dinero(num(par.presupuestoMaximo))} ${par.presupuestoIncluyeIva ? 'con IVA' : 'neto'}` : '',
        nuevo: `${dinero(r.presupuesto)} con IVA`, poner: () => { par.presupuestoMaximo = r.presupuesto; par.presupuestoIncluyeIva = true; } });
    }
    const vacios = campos.filter((c) => !c.actual);
    const distintos = campos.filter((c) => c.actual);
    if (distintos.length) {
      const v = await ask({
        title: 'Completar desde la planilla',
        wide: true,
        body: `<p>La planilla dice otra cosa en el <b>N° ${esc(req)}</b>. Lo marcado se reemplaza por lo de la planilla.</p>
          <div class="tabla-contenedor"><table class="tbl xp-tabla"><thead><tr><th aria-label="Reemplazar"></th><th>Campo</th><th>En el proyecto</th><th>En la planilla</th></tr></thead><tbody>
            ${distintos.map((c, i) => `<tr><td><input type="checkbox" id="cp-${i}" data-cp="${i}" checked></td><td><label for="cp-${i}">${esc(c.etiqueta[0].toUpperCase() + c.etiqueta.slice(1))}</label></td>
              <td>${esc(c.actual)}</td><td><b>${esc(c.nuevo)}</b></td></tr>`).join('')}
          </tbody></table></div>
          ${vacios.length ? `<p class="hint">También se llena lo que está vacío: ${esc(vacios.map((c) => c.etiqueta).join(', '))}.</p>` : ''}`,
        buttons: [{ label: 'Cancelar' }, { label: 'Completar', value: 'ok', primary: true }]
      });
      if (v !== 'ok') return;
      distintos.forEach((c, i) => { if (!($(`#cp-${i}`) || {}).checked) c.omitir = true; });
    }
    const hechos = [];
    campos.forEach((c) => { if (!c.omitir) { c.poner(); hechos.push(c.etiqueta); } });
    const version = p.version;
    p.vinculos = Object.assign({}, p.vinculos, { requerimiento: { numero: req, titulo: r.titulo || '' } });
    if (ajustarCodigo(p, req)) hechos.push(`código ${p.codigo}${p.version !== version ? ` v${p.version}` : ''}`);
    recalc();
    renderTab('#f-req');
    updateHeader();
    scheduleSave();
    toast(hechos.length ? `Desde la planilla: ${hechos.join(', ')}.` : 'El proyecto ya dice lo mismo que la planilla: no se cambió nada.');
  }

  // ---- Precios de referencia (paso 3) -------------------------------------------------
  function botonPrecioRef(key, it, code) {
    if (key !== 'materiales' && key !== 'equipos') return '';
    const ref = it.precioRef && num(it.costoUnitario) === ref_valor(it) ? it.precioRef : null;
    return `<button type="button" class="icon-btn precio-ref ${ref ? 'usado' : ''}" data-act="precio-ref" data-list="${key}" data-uid="${it.uid}" aria-label="Precios de compra de referencia de ${esc(code)}"
      data-tip="${ref ? `<b>Precio de referencia</b>${esc(ref.tipo === 'ultimo' ? 'Última compra' : 'Promedio')} de «${esc(ref.nombre)}», reajustado por UF.` : '<b>Precios de compra de referencia</b>Lo que QUEMPIN pagó por productos parecidos, reajustado por UF (Cotizador Histórico).'}">$</button>`;
  }
  const ref_valor = (it) => (it.precioRef ? num(it.precioRef.valor) : NaN);

  // ---- Enlace de la fuente del costo (paso 3, opcional) ---------------------------------
  /* Dónde se sacó el costo unitario (la página del proveedor, una cotización en línea). El enlace no se
     muestra en la tabla: solo el ícono, que lo abre. Se acepta solo http(s); «www.x.cl» pasa a https. */
  const ENLACE_LISTAS = ['materiales', 'equipos', 'otros'];
  function enlaceValido(s) {
    let t = String(s || '').trim();
    if (!t) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t.replace(/^\/+/, '');
    try {
      const u = new URL(t);
      return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.href : '';
    } catch (e) { return ''; }
  }
  const dominioDe = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  function botonEnlace(key, it, code) {
    if (!ENLACE_LISTAS.includes(key)) return '';
    const url = enlaceValido(it.enlace);
    return `<button type="button" class="icon-btn enlace-ref ${url ? 'usado' : ''}" data-act="enlace-ref" data-list="${key}" data-uid="${it.uid}"
      aria-label="${url ? `Abrir la fuente del costo de ${esc(code)}` : `Agregar enlace de la fuente del costo de ${esc(code)}`}"
      data-tip="${url ? `<b>Fuente del costo</b>${esc(dominioDe(url))}: clic para abrirla. Para cambiarla, menú ⋯ de la fila.` : '<b>Enlace de la fuente</b>Opcional: dónde se sacó el costo unitario, para poder verificarlo.'}">${ICON.enlace}</button>`;
  }
  async function usarEnlace(list, uid) {
    const it = findItem(list, uid);
    if (!it) return;
    const url = enlaceValido(it.enlace);
    if (url) window.open(url, '_blank', 'noopener');
    else await editarEnlace(list, uid);
  }
  async function editarEnlace(list, uid) {
    const it = findItem(list, uid);
    if (!it) return;
    const ln = state.lineIdx.get(uid);
    const actual = enlaceValido(it.enlace);
    const promesa = ask({
      title: 'Enlace de la fuente',
      body: `<p>Dónde se sacó el costo unitario de <b>${esc((ln && ln.code) || '')}</b>${it.descripcion ? ` «${esc(it.descripcion)}»` : ''}. En la tabla solo se ve el ícono.</p>
        <div class="fila-campos"><div class="campo ancho"><label for="enl-url">Enlace</label><input class="input" id="enl-url" type="text" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(actual)}" placeholder="https://…"></div></div>
        <p class="af-nota" id="enl-err" hidden>Ese enlace no es válido: pega la dirección completa de la página (https://…).</p>`,
      buttons: [actual ? { label: 'Quitar enlace', value: 'quitar', danger: true, left: true } : null, { label: 'Cancelar' }, { label: 'Guardar', value: 'guardar', primary: true }]
    });
    // Enter en el campo guarda; un enlace inválido no cierra la ventana
    const dlg = $('#modal'), campo = $('#enl-url'), err = $('#enl-err');
    const guardar = dlg.querySelector('.btn-primario');
    const revisar = (e) => {
      if (!campo.value.trim() || enlaceValido(campo.value)) return;
      e.preventDefault();
      err.hidden = false;
      campo.focus();
    };
    guardar.addEventListener('click', revisar);
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { revisar(e); if (!e.defaultPrevented) { e.preventDefault(); guardar.click(); } } });
    campo.addEventListener('input', () => { err.hidden = true; });
    const v = await promesa;
    if (v !== 'guardar' && v !== 'quitar') return;
    const nuevo = v === 'quitar' ? '' : enlaceValido(campo.value);
    if (nuevo === actual) return;
    if (nuevo) it.enlace = nuevo; else delete it.enlace;
    renderTab(`[data-act="enlace-ref"][data-uid="${uid}"]`);
    flashRow(uid);
    scheduleSave();
    toast(nuevo ? `Enlace guardado (${dominioDe(nuevo)})` : 'Enlace quitado');
  }

  async function abrirPrecios(list, uid) {
    const it = findItem(list, uid);
    if (!it || !(await asegurarCarpeta())) return;
    const datos = await QH().preciosReferencia(true);
    if (!datos || !Array.isArray(datos.hojas)) {
      toast('La carpeta todavía no tiene los precios del Cotizador Histórico: se publican en su próxima actualización.', true);
      return;
    }
    let resultados = [];
    const fila = (h, i) => `<tr>
        <td><b>${esc(h.nombre)}</b><div class="small muted">${esc([h.categoria, h.material, h.medida].filter(Boolean).join(' · '))}</div></td>
        <td class="num">${h.n}</td>
        <td class="num">${dinero(h.precio.promedio, 'CLP')}<div class="small muted">${dinero(h.precio.minimo, 'CLP')} a ${dinero(h.precio.maximo, 'CLP')}</div></td>
        <td class="num">${dinero(h.precio.ultimo, 'CLP')}<div class="small muted">${esc(fechaCorta(h.ultimaCompra))}</div></td>
        <td class="pr-usar"><button class="btn btn-sm" value="p:${i}">Usar promedio</button><button class="btn btn-sm" value="u:${i}">Usar última</button></td></tr>`;
    const promesa = ask({
      title: 'Precios de compra de referencia',
      wide: true,
      body: `<p>Lo que QUEMPIN pagó en compras reales (Centro de Costos), <b>sin IVA</b> y reajustado por UF al ${esc(fechaCorta(String(datos.uf.fecha).slice(0, 10)))}. Cada fila es un mismo producto, material y medida.</p>
        ${monedaDe(state.project) !== 'CLP' ? `<p class="af-linea af-aviso">Los precios están en pesos chilenos y este proyecto en ${esc(MONEDAS[monedaDe(state.project)].corto)}: al usar uno, conviértelo en el costo unitario.</p>` : ''}
        <div class="fila-campos"><div class="campo ancho"><label for="pr-q">Buscar</label><input class="input" id="pr-q" autocomplete="off" value="${esc(it.descripcion || '')}" placeholder="Ej.: válvula de bola bronce 2&quot;"></div></div>
        <div id="pr-res"></div>`,
      buttons: [{ label: 'Cerrar' }]
    });
    const q = $('#pr-q'), caja = $('#pr-res');
    let t = null;
    const pintar = async () => {
      const r = await QH().buscarPrecios(q.value, 8);
      resultados = r.resultados;
      caja.innerHTML = resultados.length
        ? `<div class="tabla-contenedor"><table class="tbl pr-tabla"><thead><tr><th>Producto</th><th class="num">Compras</th><th class="num">Promedio<span class="th-sub">rango</span></th><th class="num">Última<span class="th-sub">fecha</span></th><th><span class="visualmente-oculto">Usar</span></th></tr></thead>
            <tbody>${resultados.map(fila).join('')}</tbody></table></div>`
        : `<p class="af-nota">${q.value.trim() ? 'No hay compras parecidas. Prueba con otra palabra o con la medida («codo cobre 3/4»).' : 'Escribe qué buscas.'}</p>`;
    };
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(pintar, 180); });
    await pintar();
    const v = await promesa;
    if (!v || !/^[pu]:\d+$/.test(v)) return;
    const [tipo, i] = v.split(':');
    const h = resultados[+i];
    if (!h) return;
    const valor = tipo === 'p' ? h.precio.promedio : h.precio.ultimo;
    it.costoUnitario = valor;
    it.precioRef = { clave: h.clave, nombre: h.nombre, tipo: tipo === 'p' ? 'promedio' : 'ultimo', valor, compras: h.n, uf: datos.uf.fecha };
    recalc();
    renderTab(`[data-list="${list}"][data-uid="${uid}"][data-k="costoUnitario"]`);
    flashRow(uid);
    scheduleSave();
    toast(`Costo unitario ${dinero(valor, 'CLP')}: ${tipo === 'p' ? 'promedio' : 'última compra'} de «${h.nombre}»`);
  }

  // ---- Sesgo real del presupuesto (paso 5) ----------------------------------------------
  const SENS_ETIQ = [['mat', 'materiales'], ['eq', 'equipos'], ['mo', 'mano de obra'], ['otros', 'otros']];
  let sesgoVigente = null;
  async function pintarSesgo() {
    const el = $('#sens-sesgo');
    const p = state.project;
    if (!el || !p) return;
    sesgoVigente = null;
    if (!(await carpetaLista())) { el.innerHTML = ''; return; }
    const cat = await QH().publicacion('analisis-financiero');
    const sens = QH().sensibilidadDesdeSesgo(cat && cat.sesgo);
    if (!sens) { el.innerHTML = ''; return; }
    sesgoVigente = { sens, n: cat.sesgo.proyectosTerminados, calculado: cat.sesgo.calculado || cat.generado || '' };
    const s = p.parametros.sensibilidad;
    const igual = SENS_ETIQ.every(([k]) => num(s[k]) === sens[k]);
    const txt = SENS_ETIQ.map(([k, l]) => `${l} ${sens[k] > 0 ? '+' : ''}${nf(sens[k])} %`).join(' · ');
    el.innerHTML = `<p class="sens-nota">En ${plural(sesgoVigente.n, 'proyecto terminado', 'proyectos terminados')} del Análisis Financiero, el gasto real se desvió del presupuesto: ${esc(txt)}.</p>
      ${igual ? '<p class="sens-nota"><span class="chip ok">✓ Simulando el sesgo real</span></p>' : '<button type="button" class="btn btn-sm" data-act="sens-sesgo">Simular con el sesgo real</button>'}`;
  }
  function simularSesgo() {
    const p = state.project;
    if (!p || !sesgoVigente) return;
    Object.assign(p.parametros.sensibilidad, sesgoVigente.sens);
    p.parametros.sensibilidadOrigen = { fuente: 'analisis-financiero', proyectos: sesgoVigente.n, calculado: sesgoVigente.calculado };
    recalc();
    renderTab();
    scheduleSave();
    toast('Simulación con el sesgo real de la cartera terminada');
  }

  // ---- Qué sigue: el recorrido de la oferta (js/flujo.js) -------------------------------------
  /* Las seis etapas de la guía del equipo, de requerimiento a cierre, y la acción que sigue (pedido del
     usuario, 2026-10-05). La misma lectura se muestra en el paso 5, en el aviso del editor (pasos 1 a 4)
     y en la lista; el paso 5 le suma lo que publican las demás herramientas. */
  const QF = () => window.QFlujo;
  const TABLEROS = 'https://cristobal-monzo.github.io/finanzas-quempin/';
  /* La Planilla de Ingreso en Excel para la web: «Abrir la planilla» junto al N° de requerimiento */
  const PLANILLA_WEB = 'https://quempinspa2020.sharepoint.com/sites/Licitaciones-Enproceso/Documentos%20compartidos/Planilla%20de%20Ingreso%20de%20Requerimientos.xlsx?web=1';
  const TABLERO_AF = TABLEROS + 'analisis-financiero/';
  /* Sistema QUEMPIN es un programa del computador: el navegador no lo puede abrir, pero sí decir cómo
     llegar y qué hacer ahí con este proyecto. */
  async function infoSistema() {
    const p = state.project;
    const borr = p && ((p.vinculos || {}).sistemaQuempin || {}).ultimoBorrador;
    const v = await ask({
      title: 'Sistema QUEMPIN',
      body: `<p>Es el programa que emite las <b>cotizaciones</b> y las <b>órdenes de compra</b> con su número y su PDF. Se usa en el computador, no en el navegador.</p>
        <ol class="rcl-pasos">
          <li>Ábrelo con el acceso directo <b>QUEMPIN</b> del escritorio, o con <b>QUEMPIN.exe</b> en la carpeta compartida del equipo (biblioteca «Cotizaciones y OC - Documentos» de OneDrive).</li>
          <li>Las cotizaciones que prepara el Formulador llegan a <b>Nueva Cotización → Borradores del Formulador</b>: ahí se revisan y se emiten.</li>
          <li>Al emitir, el Formulador recibe el número solo: el seguimiento del proyecto dice qué sigue.</li>
        </ol>
        ${borr && !borr.folio ? `<p class="af-linea"><span class="chip warn">En espera</span> La cotización de <b>${esc(p.codigo)} v${esc(borr.version)}</b> ya está en «Borradores del Formulador».</p>` : ''}`,
      buttons: [{ label: 'Cerrar', value: '' }, { label: 'Abrir Sistema QUEMPIN', value: 'abrir', primary: true }]
    });
    if (v === 'abrir') abrirSistemaQuempin();
  }
  let publicadoDe = { uid: null, datos: null };   // lo último leído de la carpeta para el proyecto abierto
  let refinadoUid = null;
  /* Motivo con que se descartó un borrador en Sistema QUEMPIN (lo elige quien lo descarta, desde la
     versión 1.3.7); el texto por omisión de las versiones anteriores no es un motivo. */
  function motivoDescarte(eb) {
    if (!eb || eb.estado !== 'descartado') return '';
    const t = (eb.detalle || []).join(' ').replace(/\s+/g, ' ').trim();
    return /^Descartado en Sistema QUEMPIN/i.test(t) ? '' : t.replace(/^Motivo:\s*/i, '');
  }
  function recorridoDe(p, r, publicado) {
    if (!QF() || !p) return null;
    const abierto = !!state.project && state.project.uid === p.uid;
    const pub = publicado || (publicadoDe.uid === p.uid ? publicadoDe.datos : null);
    return QF().recorrido(Object.assign({
      p, req: QH() ? QH().reqDe(p) : null,
      pasos: estadoPasos(p, r || (abierto ? state.result : computeProject(p))),
      carpeta: ofertaActiva() ? !!QO().vinculo(p) : null
    }, pub || {}));
  }
  /* Lo que las demás herramientas publicaron sobre el proyecto: cotizaciones, fila de la planilla y
     proyecto del Análisis Financiero. */
  function publicadoPara(p, docs, af, reqs) {
    const borr = ((p.vinculos || {}).sistemaQuempin || {}).ultimoBorrador;
    const eb = borr ? QH().estadoEnSistema(docs, borr.id) : null;
    const req = QH().reqDe(p);
    const vAF = vinculoAF(p);
    const datos = {
      cotizaciones: QH().cotizacionesDe(p, docs),
      estadoBorrador: eb ? eb.estado : undefined,
      motivoBorrador: motivoDescarte(eb),
      filaPlanilla: req ? ((reqs && reqs.requerimientos) || []).find((x) => String(x.numero) === req) || null : null,
      proyectoAF: vAF ? ((af && af.proyectos) || []).find((x) => x.tag === vAF.tag) || null : null
    };
    publicadoDe = { uid: p.uid, datos };
    return datos;
  }
  async function leerPublicado(p) {
    if (!(await carpetaLista())) return null;
    const [docs, af, reqs] = await Promise.all([QH().publicacion('documentos-comerciales'), QH().publicacion('analisis-financiero'), QH().requerimientos()]);
    return publicadoPara(p, docs, af, reqs);
  }
  /* La acción que sigue con el proyecto abierto, si es un botón (null si toca esperar o no queda nada). */
  function siguienteAccion(rec) {
    const s = (rec || recorridoDe(state.project) || {}).siguiente;
    return s && s.accion && s.boton ? s : null;
  }

  const ETIQ_ETAPA = { hecha: 'hecha', actual: 'es la que sigue', espera: 'en espera', pendiente: 'pendiente', omitida: 'sin registrar aquí', 'no-aplica': 'no aplica' };
  function botonesSigue(s) {
    const b = [];
    if (s.accion && s.boton) b.push(`<button type="button" class="btn btn-primario" data-act="sigue" data-accion="${esc(s.accion)}">${esc(s.boton.replace(/…$/, ''))}${s.accion === 'abrir-af' ? ICON.open : ICON.arrow}</button>`);
    (s.alternativas || []).forEach((a) => b.push(`<button type="button" class="btn" data-act="sigue" data-accion="${esc(a.accion)}">${esc(a.boton)}</button>`));
    return b.join('');
  }
  const rotuloSigue = (s) => (s.espera ? 'En espera' : s.fin ? 'Al día' : 'Siguiente');
  /* Enlace al tablero de Análisis Financiero; con el TAG, abre la ficha de ese proyecto. */
  const enlaceAF = (p) => { const v = vinculoAF(p); return TABLERO_AF + (v && v.tag ? `#proyecto=${encodeURIComponent(v.tag)}` : ''); };

  /* Barra del recorrido, arriba del editor (pedido del usuario, 2026-10-06: que siempre se vea dónde
     está el proyecto y qué sigue). Desde el 2026-10-09 va plegada: lo principal del Formulador son los
     pasos de la formulación, y dos barras de pasos seguidas confundían. Una línea dice en qué etapa va la
     oferta; al desplegarla se ven las seis etapas y qué sigue, y cada etapa lleva a donde se trabaja: el
     N°, los pasos de la formulación o el seguimiento. En el seguimiento no se muestra: allí están las seis. */
  const ABRE_BARRA = 'recorrido-barra';
  function pintarSigue() {
    const el = $('#ed-recorrido');
    const p = state.project;
    if (!el || !p) return;
    if (refinadoUid !== p.uid) {
      // Lo publicado por las demás herramientas afina la barra (la cotización ya emitida, la planilla…)
      refinadoUid = p.uid;
      leerPublicado(p).then((pub) => { if (pub && state.project === p) { pintarSigue(); pintarPieSigue(); } }).catch(() => {});
    }
    const rec = recorridoDe(p);
    let html = '';
    if (rec && !state.imprimir && state.tab !== 'seguimiento') {
      const s = rec.siguiente;
      const actual = rec.etapas[rec.actual];
      const ps = estadoPasos();
      const listos = ps.filter((x) => x.est === 'ok').length;
      const detDe = (x) => (x.id === 'formulacion' && x.estado !== 'hecha' && x.estado !== 'no-aplica' ? `${listos} de ${PASOS.length} pasos` : x.detalle);
      const etapas = rec.etapas.map((x) => {
        const det = detDe(x);
        return `<li class="rcb-etapa rc-${x.estado}" ${x.n === actual.n ? 'aria-current="step"' : ''}>
          <button type="button" class="rcb-btn" data-act="etapa" data-etapa="${x.id}" data-tip="<b>${x.n}. ${esc(x.titulo)} · ${esc(x.donde)}</b>${esc(x.hace)}">
            <span class="rcb-marca" aria-hidden="true">${x.estado === 'hecha' ? '✓' : x.n}</span>
            <span class="rcb-txt"><span class="rcb-t">${esc(x.id === 'oferta' ? 'Oferta' : x.titulo)}</span><span class="rcb-det">${esc(det)}<span class="visualmente-oculto">: ${ETIQ_ETAPA[x.estado]}</span></span></span>
          </button></li>`;
      }).join('');
      let texto, cta = '';
      if (s.accion === 'ir-paso') {
        const lbl = (PASOS.find((x) => x.n === s.paso) || {}).label || '';
        const que = s.motivo === 'error' ? `errores en el paso ${s.paso}` : s.motivo === 'aviso' ? `avisos en el paso ${s.paso}` : `paso ${s.paso} de ${PASOS.length}`;
        texto = `<b>Formulación</b> ${esc(`${que}: ${lbl}`)}`;
        if (tabInfo(state.tab).paso !== s.paso) cta = `<button type="button" class="btn btn-sm" data-act="sigue" data-accion="ir-paso">${esc(s.motivo === 'pendiente' ? `Ir al paso ${s.paso}` : s.boton)}${ICON.arrow}</button>`;
      } else if (s.accion === 'ir-req' && state.tab === 'ficha') {
        // En los datos el campo está a la vista: no hace falta el botón
        texto = '<b>Falta</b> el N° de requerimiento, en estos datos';
      } else if (s.accion && s.boton) {
        texto = `<b>${rotuloSigue(s)}</b>`;
        cta = `<button type="button" class="btn btn-primario btn-sm" data-act="sigue" data-accion="${esc(s.accion)}">${esc(s.boton.replace(/…$/, ''))}${s.accion === 'abrir-af' ? ICON.open : ICON.arrow}</button>`;
      } else {
        texto = `<b>${rotuloSigue(s)}:</b> ${esc(s.corto)}`;
        cta = `<button type="button" class="btn btn-sm" data-act="tab" data-tab="seguimiento">Ver el seguimiento</button>`;
      }
      const marca = actual.estado === 'hecha' ? '✓' : actual.n;
      html = `<nav class="rc-nav no-print" aria-label="Recorrido del proyecto: etapa ${actual.n} de ${rec.etapas.length}, ${esc(actual.titulo)}">
          <details class="rc-barra ${s.espera ? 'espera' : s.fin ? 'fin' : ''}" data-open-key="${ABRE_BARRA}" ${state.abiertos.has(ABRE_BARRA) ? 'open' : ''}>
            <summary class="rcb-resumen rc-${actual.estado}">
              <span class="rcb-rotulo">Recorrido de la oferta</span>
              <span class="rcb-marca" aria-hidden="true">${marca}</span>
              <span class="rcb-res-t"><b>Etapa ${actual.n} de ${rec.etapas.length}: ${esc(actual.titulo)}</b> <span class="rcb-res-det">· ${esc(detDe(actual))}</span></span>
              <span class="rcb-ver"><span class="rcb-ver-abrir">Ver las etapas</span><span class="rcb-ver-cerrar">Ocultar</span>${ICON.chevD}</span>
            </summary>
            <div class="rcb-panel">
              <ol class="rcb-etapas">${etapas}</ol>
              <div class="rcb-sigue" role="status"><span class="rcb-sigue-t">${texto}</span>${cta}</div>
            </div>
          </details>
        </nav>`;
    }
    // Se pinta en cada edición (updateCalc): solo se toca el DOM si cambió
    if (el.dataset.html !== html) {
      el.dataset.html = html;
      el.innerHTML = html;
      centrarEtapaActual();
      marcarSiAvanzo(el, '.rcb-resumen', rec);
    }
  }
  /* Cuando el proyecto cambia de etapa (cotizó, se envió, se adjudicó…), la etapa nueva se resalta un
     instante en la barra y en el seguimiento: el ojo ve qué cambió. No al abrir ni en cada repintado. */
  const etapaVista = new Map();   // uid → etapa actual ya mostrada
  function marcarSiAvanzo(el, sel, rec) {
    const p = state.project;
    if (!rec || !p) return;
    const clave = `${p.uid}|${el.id}`;
    const actual = rec.etapas[rec.actual].id + (rec.siguiente.accion || rec.siguiente.corto || '');
    const antes = etapaVista.get(clave);
    etapaVista.set(clave, actual);
    if (antes === undefined || antes === actual) return;
    const x = $(sel, el);
    if (x) { x.classList.remove('rc-cambio'); void x.offsetWidth; x.classList.add('rc-cambio'); }
  }
  /* En pantallas angostas la barra se desplaza: la etapa actual queda a la vista (también al
     cambiar el tamaño de la ventana) */
  function centrarEtapaActual() {
    const act = $('#ed-recorrido .rcb-etapa[aria-current]');
    const ol = $('#ed-recorrido .rcb-etapas');
    if (!act || !ol) return;
    const x = ol.scrollWidth > ol.clientWidth ? Math.max(0, act.offsetLeft - ol.offsetLeft - 24) : 0;
    if (Math.abs(ol.scrollLeft - x) > 1) ol.scrollLeft = x;
  }
  window.addEventListener('resize', () => { if (state.project) centrarEtapaActual(); });
  /* Una oferta que ya salió de la formulación (Enviada, Adjudicada, Perdida o Descartada) se puede seguir
     editando, pero lo que cambie no cambia la cotización emitida ni lo enviado: en los pasos de la formulación
     se dice, con el camino para una revisión (2026-10-06). */
  function pintarAvisoEstado() {
    const el = $('#ed-estado');
    const p = state.project;
    if (!el || !p) return;
    const fuera = !EN_FORMULACION.includes(p.estado) && state.tab !== 'seguimiento' && !state.imprimir;
    const html = !fuera ? '' : `<div class="nota no-print" role="note"><span><strong>Esta oferta ya está «${esc(p.estado)}».</strong> Lo que cambies aquí no cambia la cotización emitida ni lo enviado a las demás herramientas. Para una revisión de la oferta, crea una nueva versión (mismo código, v${esc((parseInt(p.version, 10) || 1) + 1)}).</span>
        <span class="actions"><button type="button" class="btn btn-sm" data-act="version" data-id="${esc(p.uid)}">${ICON.version}Crear nueva versión</button></span></div>`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* Ir a donde se trabaja una etapa: el N° (1), el paso pendiente de la formulación (2) o su lugar en el seguimiento (3 a 6). */
  function irAEtapa(id) {
    if (id === 'requerimiento') { hacerSiguiente('ir-req'); return; }
    if (id === 'formulacion') {
      const ps = estadoPasos();
      const falta = ps.find((x) => x.est === 'err') || ps.find((x) => x.est === 'pend');
      const tab = falta ? (falta.n === 3 ? state.costoTab : falta.tabs[0]) : (tabInfo(state.tab).paso <= PASOS.length ? state.tab : 'evaluacion');
      if (tab !== state.tab) goTab(tab);
      return;
    }
    // Una etapa plegada en el seguimiento se abre: se pidió ver esa
    if (state.project) state.abiertos.add(claveEtapa(state.project, id));
    if (state.tab !== 'seguimiento') goTab('seguimiento');
    setTimeout(() => { const e = $('#etapa-' + id); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
  }
  /* Dónde se abre un proyecto: donde está lo que sigue (pedido del usuario, 2026-10-06). Mientras se
     formula, en el paso pendiente; sin N° de requerimiento, en los datos; después, en el seguimiento. */
  function destinoDe(p, r) {
    const s = (recorridoDe(p, r) || {}).siguiente;
    if (!s || s.accion === 'ir-req') return 'ficha';
    if (s.accion === 'ir-paso') {
      const ps = PASOS.find((x) => x.n === s.paso);
      return ps ? ps.tabs[0] : 'ficha';
    }
    return 'seguimiento';
  }
  /* Después de una acción del recorrido, el seguimiento muestra en qué quedó y qué sigue. */
  function irASeguimiento() {
    if (!state.project) return;
    if (state.tab !== 'seguimiento') goTab('seguimiento');
    else { pintarHerramientas(); pintarSigue(); }
  }

  /* Pie del paso 5 y del seguimiento: lo que sigue como botón principal. Al final de la evaluación,
     si la oferta ya no se formula más, también lleva al seguimiento; en el seguimiento sin nada que
     hacer, la salida es volver a la lista. */
  function pieSigue(s) {
    const tab = state.tab;
    if (tab === 'seguimiento') {
      // El botón principal ya está en la etapa actual, arriba: al pie va la misma acción como secundaria,
      // para no tener dos botones naranjos iguales en la vista (2026-10-14)
      if (s) return `<button type="button" class="btn" data-act="sigue" data-accion="${esc(s.accion)}">${esc(s.boton.replace(/…$/, ''))}${s.accion === 'abrir-af' ? ICON.open : ICON.arrow}</button>`;
      return '<a class="btn" href="#/">Volver a Proyectos</a>';
    }
    if (!s) return `<button type="button" class="btn btn-primario" data-act="tab" data-tab="seguimiento">Siguiente: Seguimiento${ICON.arrow}</button>`;
    const ver = s.accion === 'ir-paso' ? '' : '<button type="button" class="btn" data-act="tab" data-tab="seguimiento">Ver el seguimiento</button>';
    return `${ver}<button type="button" class="btn btn-primario" data-act="sigue" data-accion="${esc(s.accion)}">Siguiente: ${esc(s.boton.replace(/…$/, ''))}${ICON.arrow}</button>`;
  }
  function pintarPieSigue(rec) {
    const el = $('#pie-sigue');
    if (el && state.project) el.innerHTML = pieSigue(siguienteAccion(rec));
  }
  /* Al cambiar el estado de la oferta: la barra, el pie y el seguimiento se ponen al día, y se dice qué sigue. */
  function alCambiarEstado(avisada) {
    const p = state.project;
    if (!p) return;
    pintarSigue();
    pintarAvisoEstado();
    if (state.tab === 'seguimiento') pintarHerramientas(); else pintarPieSigue();
    const s = (recorridoDe(p) || {}).siguiente;
    const min = (t) => t.charAt(0).toLowerCase() + t.slice(1);
    const que = !s ? ''
      : s.fin ? (s.etapa === 'ejecucion' ? ' En ejecución: lo que sigue se registra en el tablero de Análisis Financiero.' : ' No queda nada pendiente.')
        : s.espera ? ` Ahora: ${min(s.corto)}.`
          : ` Siguiente: ${min(s.boton ? s.boton.replace(/…$/, '') : s.corto)}.`;
    toast(p.estado === 'Cerrada' ? 'Proyecto cerrado: sale de la Planificación semanal del Portal.'
      : `Oferta ${p.estado}${avisada ? ', con aviso a la Planilla de Ingreso' : ''}.${que}`, false, 6000);
    // Adjudicada: ¿la carpeta de la oferta se copia a Gestión de Proyectos? (2026-10-19). Después del cambio de
    // pestaña de «Marcar como Adjudicada», que cerraría el diálogo.
    if (p.estado === 'Adjudicada') setTimeout(() => { if (state.project && state.project.uid === p.uid) ofrecerTraslado(p.uid); }, 800);
  }
  /* Antes de marcar la oferta como Enviada desde el recorrido: si la lista de entregables tiene pendientes, se
     dicen (2026-10-27: la lista es para no olvidar ningún anexo al postular). true = seguir. */
  async function entregablesListos(p) {
    const faltan = (p.entregables || []).filter((e) => !e.listo);
    if (!faltan.length) return true;
    const uno = faltan.length === 1;
    const v = await ask({
      title: uno ? 'Falta un entregable por marcar' : `Faltan ${faltan.length} entregables por marcar`,
      body: `<p>En los entregables para postular, ${uno ? 'este no está marcado como listo' : 'estos no están marcados como listos'}:</p>
        <ul class="lista-faltan">${faltan.slice(0, 8).map((e) => `<li>${esc(e.nombre || 'Sin nombre')} <span class="muted">· ${esc(e.tipo)}</span></li>`).join('')}${faltan.length > 8 ? `<li class="muted">y ${faltan.length - 8} más</li>` : ''}</ul>
        <p>¿La oferta ya salió con todo?</p>`,
      buttons: [{ label: 'Revisar la lista', value: 'revisar' }, { label: 'Marcar como Enviada', value: 'ok', primary: true }]
    });
    if (v === 'revisar') verEntregables();
    return v === 'ok';
  }
  /* Cambia el estado desde el recorrido. Enviada, Perdida y Descartada avisan a la Planilla de Ingreso
     en el mismo clic (el recorrido lo dice); la adjudicación viaja con «Pasar a ejecución». Cerrada no
     avisa: en la planilla el proyecto sigue «Adjudicado». */
  async function marcarEstado(estado) {
    const p = state.project;
    if (!p) return false;
    if (estado === 'Enviada' && p.estado !== 'Enviada' && !(await entregablesListos(p))) return false;
    if (p.estado !== estado) {
      p.estado = estado;
      updateHeader();
      scheduleSave();
    }
    const avisada = !GANADAS.includes(estado) && !!(QH() && QH().reqDe(p)) && await avisarPlanilla(true);
    alCambiarEstado(avisada);
    return true;
  }
  /* Los botones del recorrido: la barra, el seguimiento y el pie del paso 5. Lo que cambia algo en
     otra herramienta termina en el seguimiento, que muestra en qué quedó y qué sigue. */
  async function hacerSiguiente(accion) {
    const p = state.project;
    if (!p || !accion) return;
    const s = (recorridoDe(p) || {}).siguiente || {};
    let hecho = false;
    switch (accion) {
      case 'ir-req':
        if (state.tab !== 'ficha') goTab('ficha');
        setTimeout(() => { const i = $('#f-req'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 40);
        break;
      case 'ir-paso': {
        const ps = PASOS.find((x) => x.n === s.paso) || PASOS[0];
        goTab(ps.n === 3 ? state.costoTab : ps.tabs[0]);
        break;
      }
      case 'oferta-elegir': await elegirOfertaPara(p.uid); break;
      case 'herr-cotizacion': hecho = await prepararCotizacion(); break;
      case 'herr-planilla': hecho = await avisarPlanilla(); break;
      case 'exp-planilla': hecho = await exportarAPlanilla(); break;
      case 'herr-venta': hecho = await enviarVenta(); break;
      case 'enviar-af': hecho = await enviarAF(); break;
      case 'marcar-enviada': hecho = await marcarEstado('Enviada'); break;
      case 'marcar-adjudicada': hecho = await marcarEstado('Adjudicada'); break;
      case 'marcar-perdida': hecho = await marcarEstado('Perdida'); break;
      case 'marcar-cerrada': hecho = await marcarEstado('Cerrada'); break;
      case 'reabrir': hecho = await marcarEstado('Adjudicada'); break;
      case 'abrir-af': window.open(enlaceAF(p), '_blank', 'noopener'); break;
      default: break;
    }
    if (hecho) irASeguimiento();
  }

  // ---- Seguimiento: cada etapa con su herramienta, su estado y sus acciones ----------------------
  /* Antes eran dos listas separadas al pie del paso 5 (las etapas arriba, los bloques de cada herramienta
     abajo y en otro orden). Desde el 2026-10-06 es una pestaña propia con una línea de tiempo: cada etapa
     lleva adentro lo que su herramienta hizo con el proyecto y sus botones. */
  const ESTADO_SISTEMA = {
    pendiente: { cls: 'warn', t: 'En espera' }, aplicado: { cls: 'ok', t: 'Listo' }, 'sin-cambios': { cls: 'ok', t: 'Listo' },
    descartado: { cls: 'na', t: 'Descartado' }, rechazado: { cls: 'bad', t: 'Rechazado' }, reemplazado: { cls: 'na', t: 'Reemplazado' }
  };
  const linea = (html) => `<p class="af-linea">${html}</p>`;
  const acciones = (html) => (html ? `<div class="actions">${html}</div>` : '');
  const chipEstado = (e) => { const x = ESTADO_SISTEMA[e] || ESTADO_SISTEMA.pendiente; return `<span class="chip ${x.cls}">${x.t}</span>`; };
  /* Lo que dice Mercado Público de la licitación del requerimiento (licitaciones.json, que publica el
     monitor del procesador, Sistema Intercambio/mercado_publico.py). La carpeta del equipo la puede
     editar cualquiera con acceso a la biblioteca: todo se escapa y solo se enlaza a mercadopublico.cl. */
  const RESULTADO_MP = {
    ganada: { cls: 'ok', t: 'Adjudicada a QUEMPIN' }, perdida: { cls: 'bad', t: 'Adjudicada a otro' },
    desierta: { cls: 'na', t: 'Desierta' }, revocada: { cls: 'na', t: 'Revocada' }, suspendida: { cls: 'warn', t: 'Suspendida' },
    abierta: { cls: 'info', t: 'Recibiendo ofertas' }, 'en-evaluacion': { cls: 'warn', t: 'En evaluación' },
    'compra-agil': { cls: 'info', t: 'Compra Ágil' }, 'no-encontrada': { cls: 'na', t: 'No encontrada' }
  };
  const enlaceMP = (url, texto) => (/^https:\/\/www\.mercadopublico\.cl\//.test(String(url || ''))
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(texto)}</a>` : esc(texto));
  function bloqueMercadoPublico(p, r, fila, lics) {
    if (!fila) return { html: '', boton: '' };
    const x = RESULTADO_MP[fila.resultado] || { cls: 'na', t: 'Sin resultado' };
    const cuando = (f) => esc(fechaCorta(String(f || '').slice(0, 10)));
    let det = '';
    if (fila.resultado === 'ganada') {
      det = `${fila.fechaAdjudicacion ? ` el ${cuando(fila.fechaAdjudicacion)}` : ''}${ok(fila.montoQuempin) ? ` por ${dinero(fila.montoQuempin, 'CLP')} neto` : ''}${Number.isInteger(fila.oferentes) && fila.oferentes > 1 ? `, entre ${fila.oferentes} oferentes` : ''}.`;
    } else if (fila.resultado === 'perdida') {
      const g = (fila.adjudicados || [])[0] || {};
      const propio = r && r.totals ? r.totals.precioNeto : null;
      const dif = ok(g.montoNeto) && ok(propio) && g.montoNeto > 0 ? (propio - g.montoNeto) / g.montoNeto : null;
      det = ` Ganó ${esc(g.nombre || g.rut || 'otro proveedor')}${ok(g.montoNeto) ? ` con ${dinero(g.montoNeto, 'CLP')} neto` : ''}${ok(dif) ? ` (esta formulación: ${dif > 0 ? '+' : ''}${pct(dif)})` : ''}.`;
    } else if (fila.resultado === 'en-evaluacion' && fila.fechaEstimadaAdjudicacion) {
      det = ` Adjudicación estimada para el ${cuando(fila.fechaEstimadaAdjudicacion)}.`;
    }
    const acta = fila.urlActa ? ` · ${enlaceMP(fila.urlActa, 'Acta')}` : '';
    const html = linea(`<span class="chip ${x.cls}">${x.t}</span> Mercado Público · ${enlaceMP(fila.url, fila.codigo)}${acta}.${det}`)
      + (lics && lics.consultado ? `<p class="af-nota">Revisado en Mercado Público el ${esc(fechaHora(lics.consultado))}.</p>` : '');
    // Un clic para dejar la oferta como dice Mercado Público (el estado sigue siendo de quien formula).
    const resuelta = GANADAS.includes(p.estado) || p.estado === 'Perdida' || p.estado === 'Descartada';
    const boton = fila.resultado === 'ganada' && !GANADAS.includes(p.estado)
      ? '<button type="button" class="btn" data-act="sigue" data-accion="marcar-adjudicada">Marcar como Adjudicada</button>'
      : ['perdida', 'desierta', 'revocada'].includes(fila.resultado) && !resuelta
        ? '<button type="button" class="btn" data-act="sigue" data-accion="marcar-perdida">Marcar como Perdida</button>' : '';
    return { html, boton };
  }
  /* Lo que cada etapa muestra adentro: { etapa: html }, del proyecto abierto. pulso: la línea del procesador. */
  let herrDe = { uid: null, html: {}, aviso: '', pulso: '' };

  /* El Análisis Financiero y la Planilla de Ingreso llevan pesos chilenos: un proyecto en otra
     moneda solo les manda montos de una cotización emitida en pesos (monto 0 / valor null si no hay). */
  function montoVenta(p, cots) {
    const c = cots.find((d) => d.moneda === 'CLP' && ok(d.neto) && d.neto > 0);
    if (c) return { monto: c.neto, desde: { herramienta: 'sistema-quempin', folio: c.folio, pais: c.pais, fecha: c.fecha }, texto: `de la cotización ${c.folio} del ${fechaCorta(c.fecha)}` };
    if (monedaDe(p) !== 'CLP') return { monto: 0, desde: { herramienta: 'formulador' }, texto: `el proyecto está en ${MONEDAS[monedaDe(p)].corto} y no hay una cotización emitida en pesos` };
    return { monto: cotizacion().neto, desde: { herramienta: 'formulador' }, texto: 'del precio neto del paso 4 (no hay una cotización emitida en pesos)' };
  }
  function valorConIva(p, cots) {
    const c = cots.find((d) => d.moneda === 'CLP' && ok(d.total) && d.total > 0);
    if (c) return { valor: c.total, texto: `total con IVA de la cotización ${c.folio}` };
    return monedaDe(p) === 'CLP' ? { valor: cotizacion().bruto, texto: 'total con IVA del paso 4' } : { valor: null, texto: '' };
  }
  /* ¿La fila de la planilla ya muestra el aviso? ¿Dos avisos dicen lo mismo? (estado y valor) */
  const igualCampo = (k, a, b) => (k === 'estado' ? norm(a) === norm(b) : Math.abs(num(a) - num(b)) < 1);
  // La fila ya «Cerrado» (2026-11-09) muestra lo que pide «Adjudicado»: QHerramientas.estadoCumple
  const planillaMuestra = (fila, cambios) => !!fila && Object.keys(cambios).every((k) => (k === 'estado' && QH()
    ? QH().estadoCumple(fila[k], cambios[k]) : igualCampo(k, fila[k], cambios[k])));
  const mismosCambios = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((k) => igualCampo(k, a[k], b[k]));

  /* Deja la venta del proyecto en el buzón del Análisis Financiero. q: el proyecto allá (de su lista),
     si se conoce; nuevo: lo crea el envío de costos que va en el mismo clic. */
  async function dejarVenta(p, tag, mv, q, nuevo) {
    const ven = q && q.venta;
    // If-Match: si allá está vacío (o el proyecto es nuevo), se autoriza solo sobre vacío; con un valor
    // (de aquí o a mano), decide el registro de procedencia del Análisis Financiero.
    const visto = nuevo || (ven && !ven.cargada) ? null : undefined;
    const m = QH().mensajeVenta(p, mv.monto, mv.desde, tag, visto, usuarioActual(p));
    await QH().enviar(m);
    p.vinculos = Object.assign({}, p.vinculos, { ventaAF: { ultimoEnvio: { id: m.id, fecha: m.origen.enviado, monto: m.venta.montoSinIva, folio: mv.desde.folio || '' } } });
    return m;
  }
  /* Deja el aviso a la Planilla de Ingreso. fila: la del requerimiento, para el If-Match. */
  async function dejarAviso(p, req, cambios, fila) {
    const reemplaza = {};
    Object.keys(cambios).forEach((k) => { reemplaza[k] = fila ? (fila[k] === undefined ? null : fila[k]) : null; });
    const m = QH().mensajeSugerencia(p, req, cambios, reemplaza, usuarioActual(p));
    await QH().enviar(m);
    // Sin borrar lo demás que recuerda de la planilla (el registro y la última exportación)
    p.vinculos = Object.assign({}, p.vinculos, { planilla: Object.assign({}, (p.vinculos || {}).planilla, { ultimaSugerencia: { id: m.id, fecha: m.origen.enviado, cambios } }) });
    return m;
  }

  /* Seguimiento: la línea de tiempo con las seis etapas. Lo de las demás herramientas (herrDe) llega
     después de leer la carpeta; mientras tanto cada etapa ya dice qué es. Desde el 2026-10-09 (pedido del
     usuario: que se vea fácil en qué etapa se está trabajando) la etapa actual va abierta y destacada, con
     lo que sigue adentro; las demás quedan en una línea y se despliegan para ver el detalle. */
  const claveEtapa = (p, id) => `etapa-${p.uid}-${id}`;
  function pintarRecorrido(rec) {
    const el = $('#recorrido');
    const p = state.project;
    if (!el || !rec || !p) return;
    const s = rec.siguiente;
    const e = rec.etapas[rec.actual];
    const botones = botonesSigue(s);
    const h = herrDe.uid === p.uid ? herrDe : { html: {}, aviso: '', pulso: '' };
    // conInfo: la etapa actual lleva qué es la etapa en su «i» (2026-11-05: antes, un párrafo)
    const cabeza = (x, conInfo) => `<h4 class="rcl-t">${esc(x.titulo)}</h4>${conInfo ? info(x.hace) : ''}<span class="rcl-donde">${esc(x.donde)}</span><span class="rcl-det">${esc(x.detalle)}<span class="visualmente-oculto">: ${ETIQ_ETAPA[x.estado]}</span></span>`;
    const herr = (x) => (h.html[x.id] ? `<div class="rcl-herr">${h.html[x.id]}</div>` : '');
    const etapa = (x) => {
      const marca = `<span class="rcl-marca" aria-hidden="true">${x.estado === 'hecha' ? '✓' : x.n}</span>`;
      if (x.n === e.n) {
        // data-sigue: el botón principal ya está arriba; su copia en el detalle de la herramienta se oculta (CSS)
        return `<li class="rcl rc-${x.estado} rcl-actual" id="etapa-${x.id}" aria-current="step" data-sigue="${esc(s.accion || '')}">${marca}
          <div class="rcl-cuerpo">
            <p class="rcl-ahora visualmente-oculto">Etapa actual · ${x.n} de ${rec.etapas.length}</p>
            <div class="rcl-head">${cabeza(x, true)}</div>
            <div class="rc-sigue ${s.espera ? 'espera' : s.fin ? 'fin' : ''}" role="status">
              <p class="rc-sigue-t">${rotuloSigue(s)}</p>
              <p class="rc-sigue-x">${esc(s.texto)}</p>
              ${botones ? `<div class="actions">${botones}</div>` : ''}
            </div>
            ${herr(x)}
          </div></li>`;
      }
      const k = claveEtapa(p, x.id);
      return `<li class="rcl rc-${x.estado} rcl-plegada" id="etapa-${x.id}">${marca}
          <details class="rcl-cuerpo" data-open-key="${esc(k)}" ${state.abiertos.has(k) ? 'open' : ''}>
            <summary class="rcl-head">${cabeza(x)}<span class="rcl-ver"><span class="visualmente-oculto">Ver el detalle</span>${ICON.chevD}</span></summary>
            <p class="rcl-hace">${esc(x.hace)}</p>
            ${herr(x)}
          </details></li>`;
    };
    el.innerHTML = `${h.aviso}
      <ol class="rc-linea" aria-label="Etapas del proyecto">${rec.etapas.map(etapa).join('')}</ol>
      ${h.pulso}`;
    if ($('#af-panel', el)) pintarPanelAF();
    marcarSiAvanzo(el, '.rcl[aria-current]', rec);
  }

  async function pintarHerramientas() {
    const el = $('#recorrido');
    const p = state.project;
    if (!el || !p) return;
    const r = state.result;
    const v = p.vinculos || {};
    const html = {};
    const req = QH() ? QH().reqDe(p) : null;
    // Lo que se sabe sin leer la carpeta: la formulación y el envío al Análisis Financiero
    const ps = estadoPasos();
    const falta = ps.find((x) => x.est === 'err') || ps.find((x) => x.est === 'pend');
    const vo = ofertaActiva() ? QO().vinculo(p) : null;
    // Los entregables para postular, si el proyecto lleva la lista (2026-10-27)
    const ents = p.entregables || [];
    const faltanEnt = ents.filter((x) => !x.listo).map((x) => x.nombre || 'sin nombre');
    const nombresEnt = faltanEnt.length > 3 ? `${faltanEnt.slice(0, 2).join(', ')} y ${faltanEnt.length - 2} más`
      : faltanEnt.length > 1 ? `${faltanEnt.slice(0, -1).join(', ')} y ${faltanEnt[faltanEnt.length - 1]}` : (faltanEnt[0] || '');
    // .rcl-falta: en la etapa actual con «Siguiente: ir al paso», no se repite (CSS)
    const resumenFormulacion = (falta ? (h) => `<p class="af-linea rcl-falta">${h}</p>` : linea)(`${falta ? `<span class="chip warn">Paso ${falta.n} pendiente</span> ${esc(falta.label)}: ${esc(falta.falta || 'por completar')}` : `<span class="chip ok">5 de 5 pasos</span> Precio neto <b>${dinero(r.totals.precioNeto)}</b> · margen ${pct(r.kpis.margen)}`}`)
      + (ents.length ? linea(`<span class="chip ${faltanEnt.length ? 'warn' : 'ok'}">${ents.length - faltanEnt.length} de ${ents.length}</span> entregables para postular listos${faltanEnt.length ? `: falta${faltanEnt.length === 1 ? '' : 'n'} ${esc(nombresEnt)}` : ''}. <button type="button" class="link-btn" data-act="ver-entregables">Ver la lista</button>`) : '')
      + (vo ? linea(`${ICON.folder}<span class="rcl-carpeta">Carpeta de la oferta: <b>${esc(vo.nombre)}</b> · el Excel de la formulación se mantiene al día ahí.</span>`) : '');
    const bFormulacion = falta ? `<button type="button" class="btn" data-act="sigue" data-accion="ir-paso">Ir al paso ${falta.n}${ICON.arrow}</button>` : '<button type="button" class="btn" data-act="tab" data-tab="evaluacion">Ver la evaluación</button>';
    const bloqueAF = (venta) => `<div class="herr-af"><div class="af-panel" id="af-panel"></div>${venta || ''}</div>`;
    // Sistema QUEMPIN se abre desde aquí, con o sin la carpeta del equipo (pedido del usuario, 2026-10-20)
    const bSistema = `<button type="button" class="btn" data-act="abrir-sistema">${ICON.monitor}Abrir Sistema QUEMPIN</button>`;
    const reqSinCarpeta = req ? linea(`<span class="code-badge">N° ${esc(req)}</span> en la Planilla de Ingreso.`) : '';
    // Sin N°, «Siguiente» ya lo pide con su botón (2026-11-05: sin repetirlo aquí)
    const sinReq = '';

    const pintarSin = (aviso) => {
      herrDe = { uid: p.uid, html: { requerimiento: req ? reqSinCarpeta : sinReq, formulacion: resumenFormulacion + acciones(bFormulacion), cotizacion: acciones(bSistema), ejecucion: bloqueAF() }, aviso, pulso: '' };
      pintarRecorrido(recorridoDe(p));
    };
    // Sin la carpeta, lo de las demás herramientas no se puede leer; el envío al Análisis Financiero
    // sigue disponible (se descarga para el buzón)
    if (!QI() || !QH() || !QI().disponible()) {
      pintarSin(`<div class="nota no-print"><span>Este navegador no puede abrir la carpeta del equipo: usa <strong>Chrome o Edge de escritorio</strong> para ver lo que hicieron las demás herramientas con este proyecto y preparar la cotización.</span></div>`);
      return;
    }
    if (!(await carpetaLista())) {
      pintarSin(`<div class="nota no-print"><span><strong>Conecta la carpeta del equipo</strong> para ver lo de las demás herramientas ${info('La cotización, la planilla y el Análisis Financiero de este proyecto. Si ya está conectada, el navegador pide el permiso una vez por sesión.')}</span><span class="actions"><button type="button" class="btn btn-sm" data-act="herr-actualizar">${ICON.folder}Conectar o dar permiso</button></span></div>`);
      return;
    }
    // Mientras se lee la carpeta, la línea de tiempo ya está y cada etapa dice qué es
    if (herrDe.uid !== p.uid) { herrDe = { uid: p.uid, html: { formulacion: resumenFormulacion + acciones(bFormulacion) }, aviso: '', pulso: '<p class="af-nota herr-pulso">Revisando la carpeta del equipo…</p>' }; pintarRecorrido(recorridoDe(p)); }
    const [docs, af, folios, reqs, estado, lics] = await Promise.all(['documentos-comerciales', 'analisis-financiero', 'folios', 'requerimientos', 'estado', 'licitaciones']
      .map((n) => (n === 'requerimientos' ? QH().requerimientos() : QH().publicacion(n))));
    // Lo que respondió el Excel a la última exportación a la planilla (null = todavía espera en el buzón)
    const expo = (v.planilla || {}).ultimaExportacion || null;
    const resExpo = expo ? await QI().resultadoDe(expo.archivo, expo.fecha).catch(() => null) : null;
    if (state.project !== p || !$('#recorrido')) return;
    const cots = QH().cotizacionesDe(p, docs);
    const filaReq = req ? ((reqs && reqs.requerimientos) || []).find((x) => String(x.numero) === req) || null : null;

    // 1. Requerimiento: lo que dice la planilla
    html.requerimiento = !req ? sinReq
      : filaReq ? linea(`<span class="code-badge">N° ${esc(req)}</span> ${esc(filaReq.titulo || 'Sin título')} · la planilla dice: <b>${esc(filaReq.estado || 'sin estado')}</b>${ok(filaReq.valorOfertado) ? ` · ofertado ${dinero(filaReq.valorOfertado, 'CLP')}` : ''}${ok(filaReq.valorAdjudicado) ? ` · adjudicado ${dinero(filaReq.valorAdjudicado, 'CLP')}` : ''}.`)
        : linea(`<span class="code-badge">N° ${esc(req)}</span> No está en ${enLaPlanilla(reqs)}: revisa el N°.`) + acciones('<button type="button" class="btn" data-act="sigue" data-accion="ir-req">Revisar el N°</button>');

    // 2. Formulación, con su N° del Control de Documentos (evaluación de costos, tipo 81): el número se
    //    toma solo al elegir la carpeta de la oferta, uno por versión (registrarSolo)
    const reg = registroDe(p);
    const er = reg ? QH().estadoEnSistema(docs, reg.id) : null;
    if (reg && er && er.estado === 'aplicado' && er.folio && er.folio !== reg.folio) {
      // Sistema QUEMPIN asignó otro número (el propuesto ya estaba usado): el proyecto y el
      // nombre del Excel exportado se quedan con el definitivo.
      reg.folioPropuesto = reg.folio;
      reg.nombreArchivo = String(reg.nombreArchivo || '').replace(reg.folio, er.folio);
      reg.folio = er.folio;
      scheduleSave();
    }
    const sig = siguiente81(folios, docs, PAIS_REGISTRO);
    const elSiguiente = sig ? ` (el siguiente es el <b>${esc(sig)}</b>)` : '';
    let tReg, bReg = '';
    if (reg) {
      const folio = er && er.folio ? er.folio : reg.folio;
      tReg = linea(`${chipEstado(er ? er.estado : 'pendiente')} Evaluación de costos <span class="code-badge">${esc(folio)}</span> ${er && er.estado === 'aplicado'
        ? (er.reasignado ? `(el ${esc(reg.folioPropuesto || reg.folio)} ya estaba usado: quedó como ${esc(folio)}).` : 'registrada en el Control de Documentos.')
        : er && er.estado === 'rechazado' ? esc((er.detalle || []).join(' ')) : 'en el Control de Documentos: se registra cuando Sistema QUEMPIN revise la carpeta.'}`);
    } else if (!vo) {
      tReg = linea(`Evaluación de costos ${infoTexto(`Toma su N° del Control de Documentos al elegir la carpeta de la oferta${sig ? ` (el siguiente es el ${sig})` : ''}.`)}`);
      if (ofertaActiva()) bReg = `<button type="button" class="btn" data-act="oferta-elegir">${ICON.folder}Elegir la carpeta de la oferta</button>`;
    } else {
      tReg = linea(`La versión ${esc(p.version)} todavía no tiene N° del Control de Documentos${elSiguiente}.`);
      bReg = `<button type="button" class="btn" data-act="herr-registro">${ICON.enviar}Registrar ahora</button>`;
    }
    html.formulacion = resumenFormulacion + tReg + acciones(bReg + bFormulacion);

    // 3. Cotización en Sistema QUEMPIN
    const borr = (v.sistemaQuempin || {}).ultimoBorrador;
    const eb = borr ? QH().estadoEnSistema(docs, borr.id) : null;
    const motivo = motivoDescarte(eb);
    if (borr && eb && (eb.estado !== borr.estado || (eb.folio && eb.folio !== borr.folio) || (motivo && motivo !== borr.motivo))) {
      // Lo que respondió Sistema QUEMPIN queda en el proyecto: la lista y la barra del recorrido lo
      // muestran sin leer la carpeta.
      borr.estado = eb.estado;
      if (eb.folio) borr.folio = eb.folio;
      if (motivo) borr.motivo = motivo;
      scheduleSave();
    }
    // Si la cotización es lo que sigue, el recuadro «Siguiente» de la etapa ya lo explica: no se repite
    const cotizarSigue = !borr && ((recorridoDe(p) || {}).siguiente || {}).etapa === 'cotizacion';
    let tCot = cotizarSigue ? '' : linea('Con los valores por partida del paso 4 se prepara la cotización: llega a <b>Borradores del Formulador</b> en Sistema QUEMPIN, donde se revisa y se emite con su número.');
    if (borr) {
      const espera = !(eb && (eb.estado === 'aplicado' || eb.estado === 'rechazado' || eb.estado === 'descartado'));
      const det = eb && eb.estado === 'aplicado' && eb.folio ? `Emitida como cotización <b>${esc(eb.folio)}</b>.`
        : eb && eb.estado === 'rechazado' ? esc((eb.detalle || []).join(' '))
          : eb && eb.estado === 'descartado' ? `Se descartó en Sistema QUEMPIN${motivo ? `. Motivo: <b>${esc(motivo.replace(/\.$/, ''))}</b>` : ''}.` : 'Espera en Sistema QUEMPIN a que alguien la revise y la emita.';
      tCot = linea(`${chipEstado(eb ? eb.estado : 'pendiente')} Versión ${esc(borr.version)} enviada el ${esc(fechaHora(borr.fecha))}. ${det}`)
        + (espera ? `<ol class="rcl-pasos"><li>Abre <b>Sistema QUEMPIN</b> con el botón de abajo.</li><li>En <b>Nueva Cotización</b>, usa el botón <b>Borradores del Formulador</b> y carga esta cotización.</li><li>Revísala y emítela: este proyecto verá su número solo.</li></ol>` : '');
    }
    if (cots.length) tCot += linea('Emitidas: ' + cots.slice(0, 4).map((c) => `<span class="code-badge">${esc(c.folio)}</span> ${esc(fechaCorta(c.fecha))} · neto ${MONEDAS[c.moneda === 'SOL' ? 'PEN' : c.moneda] ? dinero(c.neto, c.moneda === 'SOL' ? 'PEN' : c.moneda) : `${nf(c.neto)} ${esc(c.moneda)}`}`).join(' · '));
    html.cotizacion = tCot + acciones(`<button type="button" class="btn" data-act="herr-cotizacion" ${r.partidas.length ? '' : 'disabled'}>${ICON.enviar}${borr ? 'Preparar de nuevo…' : 'Preparar la cotización…'}</button>${bSistema}`);

    // 4. Oferta y adjudicación: el estado y el aviso a la Planilla de Ingreso
    let tPla = linea(`Estado de la oferta: <span class="estado" data-e="${esc(p.estado)}">${esc(p.estado)}</span>`), bPla = '';
    if (req) {
      const vi = valorConIva(p, cots);
      const cambios = QH().cambiosParaPlanilla(p, vi.valor);
      const ult = (v.planilla || {}).ultimaSugerencia;
      const yaEsta = !!cambios && planillaMuestra(filaReq, cambios);
      // Una exportación que ya lleva ese estado y ese valor (y no se rechazó) vale como aviso
      const exportado = !!cambios && !!expo && !(resExpo && (resExpo.estado === 'rechazado' || resExpo.estado === 'reemplazado'))
        && Object.keys(cambios).every((k) => expo.cambios && expo.cambios[k] !== undefined && igualCampo(k, expo.cambios[k], cambios[k]));
      const avisado = !!cambios && ((!!ult && mismosCambios(ult.cambios, cambios)) || exportado);
      const valor = cambios ? cambios.valorOfertado || cambios.valorAdjudicado : 0;
      tPla += (!cambios ? linea('Cuando la oferta se envíe o tenga respuesta (Adjudicada, Perdida o Descartada), se avisa el estado a la Planilla de Ingreso.')
        : yaEsta ? linea('<span class="chip ok">Al día</span> La Planilla de Ingreso ya muestra el estado de esta oferta.')
          : (avisado ? '' : linea(`Falta en la planilla: <b>${esc(cambios.estado)}</b>${valor ? ` con ${dinero(valor, 'CLP')} (${esc(vi.texto)})` : ''}.`))
            // El aviso que dejó «Marcar como…» espera a una persona; exportarlo lo escribe sin esperarla
            + (ult && !exportado ? linea(`${chipEstado('pendiente')} Aviso${(ult.cambios || {}).estado ? ` «${esc(ult.cambios.estado)}»` : ''} enviado el ${esc(fechaHora(ult.fecha))}: espera que quien lleva la planilla lo pase, o expórtalo tú.`) : ''));
      const mp = bloqueMercadoPublico(p, r, ((lics && lics.licitaciones) || []).find((x) => String(x.req) === req), lics);
      tPla += mp.html;
      bPla = mp.boton + bPla;
    } else tPla += linea(`Sin N° de requerimiento ${infoTexto('«Exportar a la Planilla» lo registra como fila nueva, con el siguiente N° libre.')}`);
    if (expo) {
      const que = `Exportado a la planilla el ${esc(fechaHora(expo.fecha))} (N° ${esc(expo.numero)}: ${esc((expo.etiquetas || []).join(', '))})`;
      tPla += linea(!resExpo ? `${chipEstado('pendiente')} ${que}: se escribe en el Excel en unos 10 minutos ${infoTexto('Lo escribe la tarea de cada 10 minutos, si el computador que la hace está encendido.')}`
        : resExpo.estado === 'aplicado' || resExpo.estado === 'sin-cambios' ? `${chipEstado(resExpo.estado)} ${que}: ya está en el Excel.`
          : `${chipEstado(resExpo.estado)} ${que}: ${esc((resExpo.detalle || []).join(' ') || 'no se escribió')}`);
    }
    // Los datos del proyecto a su fila del Excel, de verdad y no como aviso (2026-11-02)
    bPla += `<button type="button" class="btn" data-act="exp-planilla">${ICON.sheet}Exportar a la Planilla…</button>`;
    html.oferta = tPla + acciones(bPla);

    // 5. Ejecución: costos y venta al Análisis Financiero (viajan juntos al pasar a ejecución)
    const vAF = vinculoAF(p);
    let tVenta = '', bVenta = '';
    if (GANADAS.includes(p.estado) && vAF) {
      const mv = montoVenta(p, cots);
      const q = ((af && af.proyectos) || []).find((x) => x.tag === vAF.tag);
      const ven = q && q.venta;
      const ult = (v.ventaAF || {}).ultimoEnvio;
      const ev = ult && af && af.mensajes ? af.mensajes[ult.id] : null;
      tVenta = linea(mv.monto > 0 ? `Venta: se enviaría ${dinero(mv.monto, 'CLP')} sin IVA, ${esc(mv.texto)}.`
        : `El Análisis Financiero lleva pesos chilenos y ${esc(mv.texto)}: escribe la venta en su tablero, pestaña «Ingresar datos».`)
        + (ven ? linea(ven.cargada ? (ven.origen ? 'El Análisis Financiero ya tiene una venta enviada desde aquí.' : '<span class="af-aviso">El Análisis Financiero tiene un monto escrito a mano: el envío quedará esperando que lo confirmen allá.</span>') : 'El Análisis Financiero todavía no tiene el monto de venta.') : '')
        + (ult ? linea(`${chipEstado(ev ? ev.estado : 'pendiente')} Venta enviada el ${esc(fechaHora(ult.fecha))} (${dinero(ult.monto, 'CLP')}).`) : '');
      if (mv.monto > 0) bVenta = `<button type="button" class="btn" data-act="herr-venta">${ICON.enviar}${ult ? 'Volver a enviar la venta' : 'Enviar la venta'}</button>`;
    }
    const abrirAF = vAF ? `<a class="btn" href="${esc(enlaceAF(p))}" target="_blank" rel="noopener">${ICON.open}Ver la ficha en Análisis Financiero</a>` : '';
    html.ejecucion = bloqueAF(tVenta || bVenta || abrirAF ? `<div class="herr-cuerpo herr-venta">${tVenta}${acciones(bVenta + abrirAF)}</div>` : '');
    // La carpeta de la oferta: al adjudicarse, su copia en Gestión de Proyectos y el original en Adjudicadas (2026-10-19)
    const vCarpeta = GANADAS.includes(p.estado) && ofertaActiva() ? QO().vinculo(p) : null;
    if (vCarpeta) {
      const copia = QO().copiaEnGestion(vCarpeta);
      const abrirO = `<button type="button" class="btn" data-act="oferta-abrir">${ICON.folder}Abrir ${copia ? 'el original' : 'la carpeta'}</button>`;
      const copiar = `<button type="button" class="btn" data-act="oferta-trasladar">${ICON.folder}Copiar a Gestión de Proyectos…</button>`;
      html.ejecucion += `<div class="herr-cuerpo herr-carpeta">${copia
        ? linea(`${copia.copiada ? '<span class="chip ok">Al día</span> ' : ''}La carpeta <b>«${esc(vCarpeta.nombre)}»</b> tiene su copia en Gestión de Proyectos (${copia.copiada ? `copiada el ${esc(fechaHora(copia.copiada))}` : `pedida a QUEMPIN.exe el ${esc(fechaHora(copia.pedida))}`}); el original quedó en Formulación › ${esc(QO().grupoDeRuta(vCarpeta.ruta))}.`)
          + acciones(`<button type="button" class="btn" data-act="oferta-abrir-gestion">${ICON.folder}Abrir la de Gestión de Proyectos</button>${abrirO}${copia.copiada ? '' : copiar}`)
        : QO().trasladoPedido(vCarpeta)
          ? linea(`${chipEstado('pendiente')} Copia de <b>«${esc(vCarpeta.nombre)}»</b> a Gestión de Proyectos pedida el ${esc(fechaHora(vCarpeta.traslado.pedido))}: se confirma en QUEMPIN.exe.`) + acciones(abrirO + '<button type="button" class="btn btn-ghost" data-act="oferta-traslado-cancelar">Dejarlo así</button>')
          : linea(`Adjudicada la oferta, su carpeta <b>«${esc(vCarpeta.nombre)}»</b> se copia a Gestión de Proyectos, donde sigue la ejecución, y el original pasa a 0 OFERTAS ADJUDICADAS.`) + acciones(copiar + abrirO)}</div>`;
    }

    // 6. Cierre
    const qAF = vAF ? ((af && af.proyectos) || []).find((x) => x.tag === vAF.tag) : null;
    if (qAF && ok(Number(qAF.avance))) html.cierre = linea(`Avance en el Análisis Financiero: <b>${pct(Number(qAF.avance))}</b>${Number(qAF.avance) >= 1 ? ': lo gastado frente a lo presupuestado ya cuenta en el sesgo real del simulador (paso 5).' : '. Se registra en su tablero, pestaña «Ingresar datos».'}`);
    // Cerrada: el estado lo describe en todas las herramientas (2026-10-26). Se puede volver a ejecución.
    if (p.estado === 'Cerrada') {
      html.cierre = (html.cierre || '') + linea('Estado del proyecto: <span class="estado" data-e="Cerrada">Cerrada</span>. Ya no aparece en la Planificación semanal del Portal; en el Recorrido de proyectos queda en «Cierre».')
        + acciones('<button type="button" class="btn btn-ghost" data-act="sigue" data-accion="reabrir">Volver a «Adjudicada» (sigue en ejecución)</button>');
    } else if (p.estado === 'Adjudicada') {
      html.cierre = (html.cierre || '') + linea('Cuando la ejecución termine, márcalo como Cerrada: sale de la Planificación semanal y queda descrito como terminado en el Portal.')
        + acciones('<button type="button" class="btn" data-act="sigue" data-accion="marcar-cerrada">Cerrar el proyecto</button>');
    }

    const l = QH().lecturaEstado(estado);
    herrDe = { uid: p.uid, html, aviso: '', pulso: l ? `<p class="af-nota herr-pulso${l.detenido ? ' detenido' : ''}"${l.detenido ? ' role="alert"' : ''}><span class="dot ${l.nivel}" aria-hidden="true"></span> ${esc(l.texto)} <button type="button" class="link-btn" data-act="herr-actualizar">Actualizar</button></p>` : '' };
    const rec = recorridoDe(p, r, publicadoPara(p, docs, af, reqs));
    pintarRecorrido(rec);
    pintarPieSigue(rec);
    pintarSigue();
  }

  // ---- Acciones del panel -----------------------------------------------------------------
  async function prepararCotizacion() {
    const p = state.project;
    if (!p || !(await asegurarCarpeta())) return false;
    if (saveTimer) saveNow();
    const cot = cotizacion();
    if (!cot.lineas.length) { toast('El proyecto no tiene partidas.', true); return false; }
    const contrapartes = await QH().publicacion('contrapartes', true);
    const clientes = ((contrapartes && contrapartes.clientes) || []).filter((c) => c.razon_social);
    const nErr = state.result.warnings.filter((w) => w.level === 'error').length;
    const promesa = ask({
      title: 'Preparar la cotización en Sistema QUEMPIN',
      wide: true,
      body: `<p>Llega a <b>Borradores del Formulador</b> en Sistema QUEMPIN. Ahí alguien la revisa, completa los términos y la emite con su número; este proyecto verá el número.</p>
        ${nErr ? `<p class="af-linea af-aviso">Hay ${plural(nErr, 'error')} en los costos: revísalos antes de cotizar.</p>` : ''}
        <div class="fila-campos">
          <div class="campo ancho"><label for="cq-cli">Cliente (razón social)</label><div class="combo"><input class="input" id="cq-cli" autocomplete="off" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" value="${esc(p.cliente || '')}">${clientes.length ? `<button type="button" class="combo-btn" data-picker="combo" tabindex="-1" aria-label="Ver los clientes">${ICON.caret}</button>` : ''}</div>
            <span class="hint">Si el cliente ya cotizó antes, Sistema QUEMPIN usa su ficha completa.</span></div>
          <div class="campo"><label for="cq-rut">RUT <span class="opc">(opcional)</span></label><input class="input" id="cq-rut" autocomplete="off"></div>
          <div class="campo"><label for="cq-pais">País</label><select class="input" id="cq-pais"><option value="Chile">Chile</option><option value="Peru" ${monedaDe(p) === 'PEN' ? 'selected' : ''}>Perú</option></select></div>
          <div class="campo ancho"><label for="cq-ref">Referencia</label><input class="input" id="cq-ref" value="${esc(p.titulo || '')}"><span class="hint">Con ella Sistema QUEMPIN arma el nombre del PDF.</span></div>
          <div class="campo"><label for="cq-plazo">Plazo de entrega <span class="opc">(opcional)</span></label><input class="input" id="cq-plazo" placeholder="Ej.: 30 días"></div>
        </div>
        <div class="tabla-contenedor"><table class="tbl af-tabla"><thead><tr><th>Partida</th><th class="num">Cantidad</th><th class="num">Precio unitario neto</th><th class="num">Total neto</th></tr></thead>
          <tbody>${cot.lineas.map(({ pt, pu, total }) => `<tr><td>${esc(pt.code)} · ${esc(pt.descripcion || 'Sin descripción')}</td><td class="num">${nf(pt.cantidad)} ${esc(pt.unidad || '')}</td><td class="num">${pu === null ? '—' : dinero(pu)}</td><td class="num">${dinero(total)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="3">Total neto (en ${esc(MONEDAS[monedaDe(p)].corto)})</td><td class="num">${dinero(cot.neto)}</td></tr></tfoot></table></div>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Enviar a Sistema QUEMPIN', value: 'enviar', primary: true }]
    });
    combos['cq-cli'] = {
      label: 'Cliente', minWidth: 320,
      items: (texto, actual) => {
        const q = norm(String(texto || '').trim());
        return clientes.filter((c) => !q || norm(c.razon_social).includes(q) || String(c.rut || '').includes(q)).slice(0, 50)
          .map((c) => ({ value: c.razon_social, title: c.razon_social, right: c.rut || '', selected: c.razon_social === actual }));
      }
    };
    const cli = $('#cq-cli'), rut = $('#cq-rut');
    const llenarRut = () => { const c = clientes.find((x) => x.razon_social === cli.value); if (c && c.rut && !rut.value) rut.value = c.rut; };
    cli.addEventListener('change', llenarRut);
    llenarRut();
    const datos = () => ({
      pais: $('#cq-pais').value, moneda: monedaDe(p), referencia: $('#cq-ref').value, plazoEntrega: $('#cq-plazo').value.trim(),
      cliente: { razon_social: cli.value, rut: rut.value }
    });
    const btn = $('#modal .modal-foot .btn-primario');
    const validar = () => { const d = datos(); btn.disabled = !d.cliente.razon_social.trim() || !d.referencia.trim(); };
    ['#cq-cli', '#cq-ref'].forEach((sel) => $(sel).addEventListener('input', validar));
    validar();
    if (await promesa !== 'enviar') return false;
    const m = QH().mensajeBorrador(p, cot, datos(), usuarioActual(p));
    try { await QH().enviar(m); } catch (e) { toast('No se pudo enviar a Sistema QUEMPIN: ' + ((e && e.message) || e), true); return false; }
    p.vinculos = Object.assign({}, p.vinculos, { sistemaQuempin: { ultimoBorrador: { id: m.id, fecha: m.origen.enviado, version: p.version, neto: cot.neto } } });
    scheduleSave();
    QH().olvidar();
    pintarHerramientas();
    pintarSigue();
    toast('Cotización enviada a Sistema QUEMPIN: aparece en «Borradores del Formulador», donde se revisa y se emite.', false, 5000);
    return true;
  }

  async function enviarVenta() {
    const p = state.project;
    const vAF = vinculoAF(p);
    if (!p || !vAF || !(await asegurarCarpeta())) return false;
    const [docs, af] = await Promise.all([QH().publicacion('documentos-comerciales', true), QH().publicacion('analisis-financiero', true)]);
    const mv = montoVenta(p, QH().cotizacionesDe(p, docs));
    if (!(mv.monto > 0)) { toast(monedaDe(p) !== 'CLP' ? `No hay un monto de venta en pesos que enviar: ${mv.texto}.` : 'No hay un monto de venta que enviar.', true); return false; }
    const q = ((af && af.proyectos) || []).find((x) => x.tag === vAF.tag);
    const ven = q && q.venta;
    const manual = ven && ven.cargada && !ven.origen;
    const v = await ask({
      title: 'Enviar la venta al Análisis Financiero',
      body: `<p>Monto de venta <b>${dinero(mv.monto, 'CLP')} sin IVA</b> para <span class="code-badge">${esc(vAF.tag)}</span>, ${esc(mv.texto)}.</p>
        ${manual ? '<p class="af-linea af-aviso">El Análisis Financiero ya tiene un monto escrito a mano: el envío quedará esperando que lo confirmen allá.</p>' : ''}
        <p class="af-nota">Se aplica en su próxima actualización, con respaldo. Nunca reemplaza un valor escrito a mano sin que lo confirmen.</p>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Enviar', value: 'enviar', primary: true }]
    });
    if (v !== 'enviar') return false;
    try { await dejarVenta(p, vAF.tag, mv, q, false); } catch (e) { toast('No se pudo dejar el envío: ' + ((e && e.message) || e), true); return false; }
    scheduleSave();
    QH().olvidar();
    pintarHerramientas();
    pintarSigue();
    toast(`Venta enviada al Análisis Financiero (${vAF.tag})`);
    return true;
  }

  /* Avisa a la Planilla de Ingreso el estado de la oferta (y su valor, si se envió o adjudicó).
     silencio: sin el aviso de éxito (lo da quien llama). true = quedó en el buzón. */
  async function avisarPlanilla(silencio) {
    const p = state.project;
    const req = QH() && QH().reqDe(p);
    if (!p || !req || !(await asegurarCarpeta())) return false;
    const [docs, reqs] = await Promise.all([QH().publicacion('documentos-comerciales', true), QH().requerimientos(true)]);
    const vi = valorConIva(p, QH().cotizacionesDe(p, docs));
    const cambios = QH().cambiosParaPlanilla(p, vi.valor);
    if (!cambios) { toast('Se avisa cuando la oferta está Enviada, Adjudicada, Perdida o Descartada.', true); return false; }
    const r = ((reqs && reqs.requerimientos) || []).find((x) => String(x.numero) === req);
    try { await dejarAviso(p, req, cambios, r); } catch (e) { toast('No se pudo dejar el aviso: ' + ((e && e.message) || e), true); return false; }
    scheduleSave();
    QH().olvidar();
    pintarHerramientas();
    pintarSigue();
    if (silencio !== true) toast(`Aviso «${cambios.estado}» enviado a la Planilla de Ingreso: quien la lleva lo pasa a mano.`);
    return true;
  }

  /* «Exportar a la Planilla» (pedido del usuario, 2026-11-02): los datos del proyecto a su fila de la Planilla de
     Ingreso, escritos de verdad y no como sugerencia. Muestra qué casillas cambiarían, con lo que dice hoy la
     planilla, y deja en el buzón solo lo marcado (editar-requerimiento); planilla_escritura.py (Sistema
     Intercambio) lo escribe con Excel cada 10 minutos. Sin fila en la planilla, la pide (nuevo-requerimiento).
     true = quedó en el buzón. */
  async function exportarAPlanilla() {
    const p = state.project;
    if (!p || !QH() || !QI() || !(await asegurarCarpeta())) return false;
    if (saveTimer) saveNow();
    const [docs, reqs, pub, pedidos] = await Promise.all([
      QH().publicacion('documentos-comerciales', true), QH().requerimientos(true), QH().publicacion('requerimientos', true),
      QI().leerBuzon({ tipos: ['nuevo-requerimiento'] }).catch(() => [])
    ]);
    const filas = (reqs && reqs.requerimientos) || [];
    if (!filas.length) { toast('No se pudo leer la Planilla de Ingreso: sin ella no se sabe qué cambia. Prueba de nuevo en unos minutos.', true); return false; }
    const vi = valorConIva(p, QH().cotizacionesDe(p, docs));
    const par = p.parametros || {};
    // La planilla lleva pesos con IVA: el presupuesto solo si su categoría lo lleva y está en pesos con IVA
    const datos = {
      valor: vi.valor,
      presupuesto: S.conPresupuesto(p) && monedaDe(p) === 'CLP' && par.presupuestoIncluyeIva && num(par.presupuestoMaximo) > 0 ? num(par.presupuestoMaximo) : null,
      referencia: S.conId(p) ? String(p.idLicitacion || '').trim() : ''
    };
    const req = QH().reqDe(p);
    const r = req ? filas.find((x) => String(x.numero) === req) || null : null;
    if (req && !r && pedidos.some((m) => String((m.requerimiento || {}).numero) === req)) {
      toast(`El N° ${req} ya se pidió a la Planilla de Ingreso y espera a que se escriba (cada 10 minutos). Exporta de nuevo cuando aparezca.`, true, 8000);
      return false;
    }
    if (!r) return exportarFilaNueva(p, filas, pedidos, req, datos);

    // La casilla de un dato geográfico de Excel se lee vacía en el navegador: vale lo que publica el procesador
    const rp = ((pub && pub.requerimientos) || []).find((x) => String(x.numero) === req && norm(x.titulo) === norm(r.titulo)) || {};
    const fila = Object.assign({}, r);
    ['ubicacion', 'cliente'].forEach((k) => { if ((fila[k] === null || fila[k] === undefined || fila[k] === '') && rp[k]) fila[k] = rp[k]; });
    const campos = QH().camposParaExportar(p, fila, datos);
    if (!campos.length) { toast(`La Planilla de Ingreso ya dice lo mismo que el proyecto en el N° ${req}.`); return false; }
    // La fila de ese N° tiene que ser este proyecto: el 2026-11-02 la planilla volvió a numerar con fórmula y se corrieron 104 N°
    const vr = (p.vinculos && p.vinculos.requerimiento) || {};
    const mismo = coincidePlanilla(p.titulo, r.titulo) || (!!vr.titulo && norm(vr.titulo).trim() === norm(r.titulo).trim());
    const previa = ((p.vinculos || {}).planilla || {}).ultimaExportacion;
    const esperando = !!previa && await QI().enBuzon(previa.id).catch(() => false);
    const ver = (c, v) => (v === null || v === undefined || v === '' ? '<span class="xp-vacia">vacía</span>'
      : ['presupuesto', 'valorOfertado', 'valorAdjudicado'].includes(c.campo) && ok(Number(v)) ? dinero(Number(v), 'CLP') : esc(String(v)));
    const promesa = ask({
      title: 'Exportar a la Planilla de Ingreso',
      wide: true,
      // Interfaz limpia (2026-11-06): a la vista, qué fila; cómo se escribe, en el «i». Los avisos de abajo sí se ven.
      body: `<p>Fila del <b>N° ${esc(req)}</b>, «${esc(r.titulo || 'sin título')}» ${info('Lo marcado se escribe en unos 10 minutos, con Excel, con respaldo y sin tocar las demás casillas. Lo que la planilla ya tiene escrito con otro texto (un título, un cliente) parte sin marcar: pudo escribirlo alguien a propósito. Si alguien cambia esa misma casilla en el Excel mientras tanto, queda el cambio más reciente.')}</p>
        ${mismo ? '' : `<p class="af-linea af-aviso">▲ En la planilla, el N° ${esc(req)} es «${esc(r.titulo || 'sin título')}», que no parece ser este proyecto («${esc(p.titulo || 'sin título')}»). Revisa el N° antes de exportar.</p>
          <label class="check-l"><input type="checkbox" id="xp-misma"> Es la misma oferta: exportar igual</label>`}
        ${esperando ? `<p class="af-linea">La exportación del ${esc(fechaHora(previa.fecha))} todavía no se escribe: esta se suma a ella.</p>` : ''}
        <div class="tabla-contenedor"><table class="tbl xp-tabla"><thead><tr><th aria-label="Exportar"></th><th>Casilla</th><th>En la planilla</th><th>Desde el proyecto</th></tr></thead><tbody>
          ${campos.map((c, i) => `<tr><td><input type="checkbox" id="xp-${i}" data-xp="${i}" ${c.marcado ? 'checked' : ''}></td><td><label for="xp-${i}">${esc(c.etiqueta)}</label></td>
            <td>${ver(c, c.actual)}</td><td><b>${ver(c, c.nuevo)}</b>${c.campo === 'valorOfertado' || c.campo === 'valorAdjudicado' ? `<span class="hint">${esc(vi.texto)}</span>` : ''}</td></tr>`).join('')}
        </tbody></table></div>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Exportar a la Planilla', value: 'ok', primary: true }]
    });
    const v = await promesa;
    if (v !== 'ok') return false;
    if (!mismo && !($('#xp-misma') || {}).checked) { toast(`No se exportó: el N° ${req} de la planilla no parece ser este proyecto. Revisa el N° en los datos del proyecto.`, true, 8000); return false; }
    const marcados = campos.filter((c, i) => ($(`#xp-${i}`) || {}).checked);
    if (!marcados.length) { toast('No marcaste ninguna casilla: no se exportó nada.', true); return false; }
    const m = QH().mensajeEditarRequerimiento(p, req, r.titulo, marcados, usuarioActual(p));
    try { await QH().enviar(m); } catch (e) { toast('No se pudo exportar: ' + ((e && e.message) || e), true); return false; }
    recordarExportacion(p, m, req, marcados);
    scheduleSave();
    QH().olvidar();
    pintarHerramientas();
    pintarSigue();
    toast(`Exportado a la Planilla de Ingreso, N° ${req} (${marcados.map((c) => c.etiqueta).join(', ')}): queda en el Excel en unos 10 minutos.`, false, 7000);
    return true;
  }
  function recordarExportacion(p, m, numero, campos) {
    const ultimaExportacion = { id: m.id, fecha: m.origen.enviado, archivo: QI().nombreArchivo(m), numero: Number(numero), cambios: m.cambios, etiquetas: campos.map((c) => c.etiqueta) };
    p.vinculos = Object.assign({}, p.vinculos, { planilla: Object.assign({}, (p.vinculos || {}).planilla, { ultimaExportacion }) });
  }
  /* El proyecto todavía no tiene fila en la planilla (sin N°, o con un N° que no está). Desde el 2026-11-12 el Formulador
     no la pide: los requerimientos se ingresan solo en el Portal, que da el N° (plan «N° de requerimiento sin choques»,
     fase 1). Se abre «Nuevo requerimiento» con los datos del proyecto; con el N° que le dé, se elige en el paso 1. */
  async function exportarFilaNueva(p, filas, pedidos, req) {
    if (!String(p.titulo || '').trim()) { toast('Ponle nombre al proyecto antes de ingresarlo en Requerimientos.', true); return false; }
    const v = await ask({
      title: 'Ingresar en Requerimientos',
      body: `<p>${req ? `El N° <b>${esc(req)}</b> no está en Requerimientos.` : 'Este proyecto no tiene N° de requerimiento.'} Se ingresa en Requerimientos del Portal, que le da su N°. ${info('Así dos personas no toman el mismo N°. Se abre «Nuevo requerimiento» con los datos de este proyecto; al guardarlo, escribe ese N° en el paso 1 de este proyecto.')}</p>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Ingresar en Requerimientos', value: 'ok', primary: true }]
    });
    if (v === 'ok') ingresarEnPortal(datosParaPortal(p, null));
    return false;
  }

  const nombreSeguro = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _.-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  /* La evaluación de costos toma su N° del Control de Documentos sola, al elegir la carpeta de la
     oferta (pedido del usuario, 2026-10-02): al crear o duplicar el presupuesto con carpeta, al
     unirlo a una carpeta y al crear una versión nueva que la hereda. Uno por versión, y solo desde
     el navegador donde se eligió la carpeta (abrir el proyecto en otro no registra nada). */
  const PAIS_REGISTRO = 'Chile';
  const FOLIO_81 = /^81\d{4,}$/;
  const nombreRegistro = (p, folio) => `${folio}_${nombreSeguro(`${p.codigo || ''} v${p.version} ${p.titulo || ''}`)}`;
  /* El registro de la versión abierta, o null (el de otra versión no cuenta: cada una lleva el suyo). */
  function registroDe(p) {
    const r = p && p.vinculos && p.vinculos.controlDocumentos;
    if (!r || !r.folio) return null;
    if (r.version !== undefined) return String(r.version) === String(p.version) ? r : null;
    // Registros de antes del 2026-10-02: la versión solo está en el nombre del archivo
    const ver = String(p.version).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[ _])v${ver}( |$)`).test(String(r.nombreArchivo || '')) ? r : null;
  }
  /* El N° que corresponde: el siguiente del Control publicado, salvo que el equipo ya haya propuesto
     ese u otro mayor y Sistema QUEMPIN todavía no lo registre (el procesador corre cada 2 horas). */
  function siguiente81(folios, docs, pais) {
    const base = QH() && (QH().siguienteFolio(folios, '81', pais) || {}).siguiente;
    if (!FOLIO_81.test(String(base || ''))) return '';
    const anio = base.slice(2, 4);
    let n = parseInt(base.slice(4), 10);
    S.all().concat(S.trash()).forEach((x) => {
      const r = x.vinculos && x.vinculos.controlDocumentos;
      if (!r || r.pais !== pais || !FOLIO_81.test(String(r.folio || '')) || r.folio.slice(2, 4) !== anio) return;
      const e = QH().estadoEnSistema(docs, r.id);
      if (e && e.estado !== 'pendiente') return;   // ya atendido (queda en el Control) o rechazado
      n = Math.max(n, parseInt(r.folio.slice(4), 10) + 1);
    });
    return `81${anio}${String(n).padStart(2, '0')}`;
  }
  /* Las iniciales de quien registra: las del usuario (js/usuario.js); sin usuario se piden una vez y
     quedan como su usuario. '' = no las dio. */
  async function inicialesRegistro() {
    const ya = yo();
    if (ya || !QU()) return ya;
    const promesa = ask({
      title: '¿Quién registra la evaluación?',
      body: `<p>Cada evaluación de costos toma su número del Control de Documentos al elegir la carpeta de su oferta, con las iniciales de quien la registra. Elige las tuyas: quedan como tu usuario en este navegador (se cambia arriba, en la cabecera).</p>
        <div class="fila-campos tres"><div class="campo"><label for="rg-ini">Tus iniciales</label><select class="input" id="rg-ini">${opcionesUsuario('', 'Elige tus iniciales')}</select></div></div>`,
      buttons: [{ label: 'Ahora no' }, { label: 'Registrar', value: 'ok', primary: true }]
    });
    const ini = $('#rg-ini'), btn = $('#modal .modal-foot .btn-primario');
    let valor = '';
    const pintar = () => { valor = QU().valido(ini.value); btn.disabled = !valor; };
    ini.addEventListener('change', pintar);
    pintar();
    if (await promesa !== 'ok' || !valor) return '';
    return QU().elegir(valor);
  }
  const registrando = new Set();
  /* Registra la evaluación de la versión del presupuesto si todavía no tiene número. Desde el
     botón del panel (manual) puede pedir el permiso de la carpeta y avisa por qué no se pudo.
     Devuelve el N° propuesto, o '' si no se registró. */
  async function registrarSolo(uid, manual) {
    const actual = () => ((state.project && state.project.uid === uid) ? state.project : S.get(uid));
    const p = actual();
    if (!p || !QH() || registroDe(p) || registrando.has(uid)) return '';
    registrando.add(uid);
    const no = (texto) => { if (manual) toast(texto, true); return ''; };
    try {
      if (!(manual ? await asegurarCarpeta() : await carpetaLista())) return no('Sin la carpeta del equipo no se puede registrar la evaluación.');
      const [folios, docs] = await Promise.all([QH().publicacion('folios', true), QH().publicacion('documentos-comerciales', true)]);
      const folio = siguiente81(folios, docs, PAIS_REGISTRO);
      if (!folio) return no('La carpeta todavía no tiene los números del Control de Documentos: Sistema QUEMPIN los publica en su próxima vuelta.');
      const autor = await inicialesRegistro();
      if (!autor) return '';
      const q = actual();
      if (!q || registroDe(q)) return '';
      const doc = { folio, pais: PAIS_REGISTRO, fecha: X_hoy(), autor, referencia: String(q.cliente || q.titulo || q.codigo || '').trim(), nombreArchivo: nombreRegistro(q, folio) };
      const m = QH().mensajeRegistro(q, doc, usuarioActual(q));
      try { await QH().enviar(m); } catch (e) { toast('No se pudo registrar la evaluación en el Control de Documentos: ' + ((e && e.message) || e), true); return ''; }
      const r = actual() || q;
      r.vinculos = Object.assign({}, r.vinculos, { controlDocumentos: { id: m.id, folio, pais: PAIS_REGISTRO, version: r.version, fecha: m.origen.enviado, nombreArchivo: doc.nombreArchivo } });
      if (r === state.project) scheduleSave(); else { S.upsert(r); if (!state.project) refreshList(); }
      QH().olvidar();
      if (r === state.project && state.tab === 'seguimiento') pintarHerramientas();
      return folio;
    } finally { registrando.delete(uid); }
  }
  /* Después de elegir la carpeta de la oferta (o heredarla en una versión nueva). */
  async function registrarAlElegirCarpeta(uid, hecho) {
    const folio = await registrarSolo(uid, false).catch((e) => { console.warn('Registro en el Control de Documentos:', e); return ''; });
    if (folio) toast(`${hecho ? `${hecho} ` : ''}Su evaluación de costos tomó el N° ${folio} del Control de Documentos.`, false, 5000);
    else if (hecho) toast(hecho);
    return folio;
  }
  const X_hoy = () => { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };

  // ---------------------------------------------------------------------------
  //  CARPETA COMPARTIDA: proyectos del equipo por OneDrive (modo local, js/compartida.js)
  // ---------------------------------------------------------------------------
  const QC = () => window.QCompartida;
  function compartiendo() { return !!QC() && QC().activa(); }
  const BUZON_EQUIPO = 'Formulación de proyectos › .Herramientas formulación › Intercambio › buzon';
  const notaCompartida = (texto, botones) => `<div class="nota compartida-nota" role="region" aria-label="Carpeta del equipo">
      <span>${texto}</span><span class="actions">${botones}</span></div>`;
  /* Procesador del intercambio detenido (js/pulso.js): sin él, lo que se envía al Análisis Financiero,
     a la Planilla y a Sistema QUEMPIN queda esperando. Hasta el 2026-10-08 solo lo decía un punto
     ámbar en Configuración, y estuvo tres días detenido sin que nadie lo notara. */
  const notaPulso = (l) => `<div class="nota compartida-nota pulso-detenido" role="alert">
      <span><strong>Lo que envías no se está aplicando.</strong> ${esc(l.texto)}</span></div>`;
  const BTN_DESCARGAR = (id) => `<button type="button" class="btn btn-sm" data-act="${id ? 'entregar' : 'entregar-pendientes'}"${id ? ` data-id="${esc(id)}"` : ''}>${ICON.download}Descargar para el equipo</button>`;

  /* Por qué un presupuesto quedaría solo en este navegador, según la última sincronización (sin
     leer la carpeta): 'sin-api', 'sin-carpeta', 'sin-permiso', 'error'; '' si está al día; null
     mientras no se sabe. Compartir es obligatorio (pedido del usuario, 2026-09-30). */
  function problemaCompartida() {
    if (!QC() || !QI()) return '';
    if (!QI().disponible()) return 'sin-api';
    const i = QC().info();
    if (i.sinCarpeta) return 'sin-carpeta';
    if (i.sinPermiso) return 'sin-permiso';
    if (i.error) return 'error';
    return i.ultima ? '' : null;
  }
  let problemaPintado;   // para refrescar las marcas de la lista solo cuando cambia
  /* Proyectos que solo están en este navegador, mientras haya un problema con la carpeta. */
  function soloAqui(list) {
    return problemaCompartida() ? new Set(QC().sinSubir(list).map((p) => p.uid)) : new Set();
  }

  /* Lista de proyectos: aviso para conectar la carpeta del equipo, o una línea con su estado. */
  async function pintarCompartida() {
    if (!QC() || !QI()) return;
    const e = await QC().estado();
    const caja = $('#compartida'), linea = $('#compartida-linea');
    const pie = $('#footer-datos');
    if (pie) pie.textContent = compartiendo()
      ? 'Los proyectos se guardan en la carpeta del equipo'
      : 'Los proyectos se guardan solo en este navegador';
    const prob = problemaCompartida();
    if (prob !== problemaPintado) { problemaPintado = prob; if (!state.project && $('#list-body')) refreshList(); }
    if (!caja || !linea) return;
    const pend = QC().sinSubir(S.all()).length;
    const cuantos = pend ? ` ${pend === 1 ? 'Un proyecto está' : `${pend} proyectos están`} solo en este navegador.` : '';
    let html = '', txt = '';
    if (!e.disponible) {
      html = pend ? notaCompartida(`<strong>Este navegador no puede abrir la carpeta del equipo</strong> (usa Chrome o Edge de escritorio).${cuantos} Descárgalos y déjalos en <strong>${esc(BUZON_EQUIPO)}</strong>.`, BTN_DESCARGAR()) : '';
    } else if (!e.conectada) {
      html = notaCompartida(e.movida
        ? `<strong>La carpeta del equipo cambió de lugar.</strong> Vuelve a conectarla eligiendo la biblioteca <strong>Formulación de proyectos - Documentos</strong> de tu OneDrive.${cuantos}`
        : `<strong>Conecta la biblioteca Formulación de proyectos - Documentos</strong> para guardar tus proyectos y ver los de tus colegas.${cuantos}`,
        `<button type="button" class="btn btn-sm" data-act="compartir">${ICON.folder}Conectar carpeta</button>${pend ? BTN_DESCARGAR() : ''}`);
    } else if (e.permiso !== 'granted') {
      html = notaCompartida(`<strong>Proyectos sin guardar en la carpeta del equipo.</strong> El navegador pide permiso una vez por sesión para usar la carpeta «${esc(e.nombre)}».${cuantos}`,
        `<button type="button" class="btn btn-primario btn-sm" data-act="compartir">${ICON.folder}Dar permiso y sincronizar</button>`);
    } else {
      const i = QC().info();
      txt = i.error ? `<span class="dot bad" aria-hidden="true"></span>No se pudo sincronizar con la carpeta del equipo: ${esc(i.error)} <button type="button" class="link-btn" data-act="compartir-ya">Reintentar</button>`
        : i.atrasada ? `<span class="dot bad" aria-hidden="true"></span><strong>Sin revisar la carpeta del equipo desde ${i.ultima ? 'las ' + esc(horaCorta(i.ultima)) : 'que se abrió la página'}:</strong> puede que no veas los cambios de otros. Recarga la página (F5).`
        : `<span class="dot ${i.pendientes ? 'warn' : 'ok'}" aria-hidden="true"></span>Guardados en la carpeta del equipo «${esc(e.nombre)}»${i.ultima ? ` · revisada a las ${esc(new Date(i.ultima).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }))}` : ' · sincronizando…'}`;
      const pulso = QH() ? QH().lecturaEstado(await QH().publicacion('estado')) : null;
      if (pulso && pulso.detenido) html = notaPulso(pulso);
    }
    if (caja.innerHTML !== html) caja.innerHTML = html;
    linea.hidden = !txt;
    if (linea.innerHTML !== txt) linea.innerHTML = txt;
  }

  // ---------------------------------------------------------------------------
  //  PENDIENTES DEL EQUIPO (js/pendientes.js): lo que espera a una persona, arriba de la lista de
  //  proyectos (pedido del usuario, 2026-10-14). Hasta hoy lo veía solo Claude, en la bandeja de
  //  /Actualizar_Finanzas: el 14-10 había 23 sugerencias para la Planilla esperando desde el 05-10.
  //  Solo lee la Planilla y el buzón; nunca escribe la Planilla ni atiende mensajes de otros.
  // ---------------------------------------------------------------------------
  const QP = () => window.QPendientes;
  const PEND_CADA_MS = 60 * 1000;   // la carpeta se vuelve a leer a lo más una vez por minuto
  const PEND_MAX = 3;               // filas por bloque antes de «Ver todas»

  /* Lo leído (pend.crudo) cruzado con los proyectos de este navegador: se recalcula en cada pintada,
     así un proyecto recién creado deja de aparecer «sin formular» sin volver a leer la carpeta. */
  function repintarPendientes() {
    const c = pend.crudo;
    pend.datos = c ? {
      ofertar: QP().porOfertar(c.reqs, (n) => proyectosPor('req', n)),
      sugerencias: QP().sugerencias(c.buzon.filter((m) => m.destino === 'planilla-requerimientos'), (n) => pend.porNumero.get(Number(n)) || null),
      borradores: QP().borradores(c.buzon),
      planillaOrigen: c.origen
    } : null;
    pend.html = htmlPendientes(pend.datos);
    const caja = $('#pendientes');
    if (caja && caja.innerHTML !== pend.html) caja.innerHTML = pend.html;
  }

  /* Lee la Planilla y el buzón, y repinta la sección (si la lista está a la vista) y los avisos de
     cierre. Con la carpeta del equipo sin conectar no muestra nada: la lista ya pide conectarla.
     forzar: sin esperar el minuto. */
  function pintarPendientes(forzar) {
    if (!QP() || !QI() || !QH()) return Promise.resolve();
    repintarPendientes();   // lo último leído, al instante
    if (pend.enCurso) return pend.enCurso;
    if (!forzar && pend.t && Date.now() - pend.t < PEND_CADA_MS) return Promise.resolve();
    pend.enCurso = (async () => {
      try {
        const e = await QI().estado();
        if (!e.conectada || e.permiso !== 'granted') { pend.crudo = null; pend.porNumero = null; return; }
        const [pl, buzon] = await Promise.all([
          QH().requerimientos().catch(() => null),
          QI().leerBuzon({ tipos: ['actualizar-requerimiento', 'borrador-cotizacion'] }).catch(() => [])
        ]);
        const reqs = (pl && pl.requerimientos) || [];
        const firma = `${pl ? pl.actualizado : ''}|${reqs.length}`;
        const cambioPlanilla = firma !== pend.firma;
        pend.porNumero = new Map(reqs.map((r) => [Number(r.numero), r]));
        pend.firma = firma;
        pend.crudo = { reqs, buzon, origen: pl ? pl.origen : '' };
        pend.t = Date.now();
        // Los avisos «Cierra en N días» dependen de la Planilla
        if (cambioPlanilla) {
          if (state.project) updateHeader();
          else if ($('#list-body')) refreshList();
        }
      } catch (err) {
        console.warn('Pendientes del equipo:', err);
      } finally {
        pend.enCurso = null;
        repintarPendientes();
      }
    })();
    return pend.enCurso;
  }

  /* Aviso «Cierra en N días» de un proyecto que todavía se formula: la fecha de cierre de su N° en la
     Planilla. Ya enviado (o sin N°, o sin fecha) no lleva aviso. */
  function plazoDe(p) {
    if (!pend.porNumero || !QP() || !QH() || !EN_FORMULACION.includes(p.estado)) return null;
    const req = QH().reqDe(p);
    const r = req ? pend.porNumero.get(Number(req)) : null;
    const dias = r ? QP().diasHasta(r.cierre) : null;
    if (dias === null || dias < -7 || dias > 21) return null;
    return { dias, texto: QP().textoPlazo(dias), nivel: QP().nivelPlazo(dias), fecha: QP().fechaCierre(r.cierre) };
  }
  const chipPlazo = (p) => {
    const z = plazoDe(p);
    return z ? `<span class="chip ${z.nivel} chip-plazo" title="Cierre de la licitación según la Planilla de Ingreso: ${esc(z.fecha)}">${ICON.reloj}${esc(z.texto)}</span>` : '';
  };

  function htmlPendientes(d) {
    if (!d) return '';
    const P = QP();
    const bloques = [];
    const lista = (id, filas) => {
      const abiertas = pend.abiertos.has(id);
      const vis = abiertas ? filas : filas.slice(0, PEND_MAX);
      return `<ul class="pend-lista">${vis.join('')}</ul>${filas.length > PEND_MAX
        ? `<button type="button" class="link-btn pend-mas" data-act="pend-ver" data-b="${id}" aria-expanded="${abiertas}">${abiertas ? 'Ver menos' : `Ver ${filas.length === PEND_MAX + 1 ? 'la otra' : `las otras ${filas.length - PEND_MAX}`}`}</button>` : ''}`;
    };
    const bloque = (id, titulo, n, desc, cuerpo, accion, pie) => `<section class="pend-b" data-b="${id}" aria-labelledby="pend-${id}">
        <div class="pend-b-h"><h4 id="pend-${id}">${titulo}</h4><span class="pend-n" aria-label="${n} pendientes">${n}</span>${accion ? `<span class="pend-acc-h">${accion}</span>` : ''}</div>
        <p class="pend-b-d">${desc}</p>${cuerpo}${pie ? `<p class="pend-nota">${pie}</p>` : ''}</section>`;

    // 1. Por ofertar: requerimientos «En evaluación», del cierre más próximo. Los del usuario (su
    // Evaluador en la Planilla) llevan «Tuyo» (2026-10-16)
    const u = yo();
    const esTuyo = (x) => !!u && !!QU() && QU().mismo(x.evaluador, u);
    const tuyos = d.ofertar.filter(esTuyo).length;
    if (d.ofertar.length) {
      const filas = d.ofertar.map((x) => {
        const ps = x.proyectos || [];
        const pr = ps[0];
        const acc = pr
          ? `<a class="btn btn-sm" href="#/p/${esc(pr.uid)}/${destinoDe(pr)}" aria-label="Abrir ${esc(pr.codigo)}">Abrir</a>`
          : `<button type="button" class="btn btn-sm btn-acento" data-act="nuevo" data-buscar="${esc(x.numero)}" data-numero="${esc(x.numero)}">${ICON.plus}Formular</button>`;
        const sub = [x.fechaCierre ? `cierre ${x.fechaCierre}` : 'sin fecha de cierre en la planilla', x.ubicacion,
          x.evaluador ? `evaluador ${x.evaluador}` : 'sin evaluador en la planilla',
          pr ? `en el Formulador: ${pr.codigo} v${pr.version} · ${pr.estado}${ps.length > 1 ? ` (+${ps.length - 1})` : ''}` : 'sin formular'].filter(Boolean).join(' · ');
        return `<li class="pend-fila">
            <div class="pend-t">${x.dias !== null ? `<span class="chip ${x.nivel} chip-plazo">${ICON.reloj}${esc(x.plazo)}</span>` : ''}${esTuyo(x) ? '<span class="chip info chip-tuyo" title="Tú eres el Evaluador en la Planilla de Ingreso">Tuyo</span>' : ''}<b>N° ${esc(x.numero)}</b> · ${esc(x.titulo || 'Sin título')}<span class="pend-sub">${esc(sub)}</span></div>
            <div class="pend-acc">${acc}</div></li>`;
      });
      bloques.push(bloque('ofertar', 'Por ofertar', d.ofertar.length,
        `Requerimientos «En evaluación» en la Planilla de Ingreso, del cierre más próximo al más lejano.${u ? ` «Tuyo»: tú (${esc(u)}) eres el Evaluador.` : ''}`, lista('ofertar', filas)));
    }

    // 2. Pasar a la Planilla: lo que falta escribir, por N°
    const porEscribir = d.sugerencias.filter((g) => !g.alDia);
    if (porEscribir.length) {
      const planillaWeb = PLANILLA_WEB;
      const actual = (c) => (c.actual === null || c.actual === undefined || c.actual === '' ? 'vacío'
        : typeof c.actual === 'number' ? dinero(c.actual, 'CLP') : `«${c.actual}»`);
      const filas = porEscribir.map((g) => {
        const campos = g.campos.map((c) => {
          const v = P.valorParaCopiar(c);
          const ver = typeof c.valor === 'number' ? dinero(c.valor, 'CLP') : c.valor;
          return `<li><span class="pc-l">${esc(c.titulo)}:</span>
            <button type="button" class="copiar-txt" data-act="copiar" data-v="${esc(v)}" data-lbl="N° ${esc(g.numero)} · ${esc(c.titulo)}" data-tip="<b>Copiar ${esc(c.titulo)}</b>Se copia ${typeof c.valor === 'number' ? 'como número sin formato' : 'tal cual'}: ${esc(v)}">${esc(ver)}</button>
            <span class="pc-hoy">hoy ${esc(actual(c))}</span></li>`;
        }).join('');
        const fuentes = Array.from(new Map(g.campos.map((c) => [c.fuente.herramienta + c.fuente.motivo, c.fuente])).values());
        const deDonde = fuentes.map((f) => (f.herramienta === 'mercado-publico'
          ? (f.motivo || 'Monitor de Mercado Público')
          : `Formulador${f.codigo ? ` (${f.codigo})` : ''}${f.usuario ? `, ${f.usuario}` : ''}`) + ` · ${P.hace(P.diasDesde(f.enviado))}`).join(' · ');
        return `<li class="pend-fila">
            <div class="pend-t"><b>N° ${esc(g.numero)}</b>${g.titulo ? ` · ${esc(g.titulo)}` : ''}<span class="pend-sub">${g.enPlanilla ? `Planilla: ${esc(g.estadoPlanilla || 'sin estado')}` : '▲ Ese N° no está en la planilla: revisa si está bien escrito.'}</span>
              <ul class="pend-campos">${campos}</ul>
              <span class="pend-fuente">${esc(deDonde)}</span></div></li>`;
      });
      bloques.push(bloque('planilla', 'Pasar a la Planilla', porEscribir.length,
        'Estados y valores que las herramientas sugieren. Escríbelos en la Planilla de Ingreso: el aviso se cierra solo cuando la planilla los muestra.',
        lista('planilla', filas),
        planillaWeb ? `<a class="btn btn-sm" href="${esc(planillaWeb)}" target="_blank" rel="noopener">${ICON.open}Abrir la planilla</a>` : '',
        d.planillaOrigen === 'publicado' ? 'Comparado con la copia de la planilla que publica el procesador (cada 2 horas).' : ''));
    }

    // 3. Borradores que esperan en Sistema QUEMPIN
    if (d.borradores.length) {
      const filas = d.borradores.map((b) => {
        const aqui = b.uid && S.get(b.uid);
        const sub = [`enviado ${P.hace(P.diasDesde(b.enviado))}${b.usuario ? ` por ${b.usuario}` : ''}`, b.cliente].filter(Boolean).join(' · ');
        return `<li class="pend-fila">
            <div class="pend-t"><b>${esc(b.codigo || 'Cotización')}${b.version ? ` v${esc(b.version)}` : ''}</b>${b.titulo ? ` · ${esc(b.titulo)}` : ''}<span class="pend-sub">${esc(sub)}</span></div>
            ${aqui && !aqui.eliminado ? `<div class="pend-acc"><a class="btn btn-sm" href="#/p/${esc(b.uid)}/seguimiento">Ver</a></div>` : ''}</li>`;
      });
      bloques.push(bloque('sistema', 'En Sistema QUEMPIN', d.borradores.length,
        'Cotizaciones preparadas en el Formulador que nadie ha emitido.', lista('sistema', filas), '',
        'Se emiten en Sistema QUEMPIN: <b>Nueva Cotización › Borradores del Formulador</b>. El Formulador recibe el N° solo.'));
    }
    if (!bloques.length) return '';
    // Plegada queda en una línea: cuántos hay de cada cosa y el cierre más próximo, si es de esta semana
    const cuenta = (n, txt) => (n ? `<span class="pend-cnt"><b>${n}</b> ${txt}</span>` : '');
    const urge = d.ofertar.find((x) => x.nivel === 'bad' || x.nivel === 'warn');
    return `<details class="pend" id="pend-sec"${pend.abierta ? ' open' : ''}>
        <summary class="pend-sum"><span class="pend-sum-t"><span class="seccion-titulo">Pendientes del equipo</span>
          <span class="pend-res">${cuenta(d.ofertar.length, `por ofertar${tuyos ? ` (${tuyos} ${tuyos === 1 ? 'tuyo' : 'tuyos'})` : ''}`)}${cuenta(porEscribir.length, 'para la Planilla')}${cuenta(d.borradores.length, 'en Sistema QUEMPIN')}${urge
            ? `<span class="chip ${urge.nivel} chip-plazo">${ICON.reloj}${esc(urge.plazo)} · N° ${esc(urge.numero)}</span>` : ''}</span></span><span class="pl-accion" aria-hidden="true"></span></summary>
        <div class="pend-cuerpo"><p class="pend-desc">Lo que espera a alguien, según la Planilla de Ingreso y la carpeta de intercambio.</p>
          <div class="pend-grid">${bloques.join('')}</div></div></details>`;
  }

  /* Editor: aviso si el presupuesto abierto está solo en este navegador. */
  function pintarEditorCompartida() {
    const el = $('#ed-compartida');
    const p = state.project;
    if (!el || !p) return;
    const prob = problemaCompartida();
    let html = '';
    if (prob && !QC().enRepositorio(p)) {
      if (QC().entregado(p)) {
        html = notaCompartida(`<strong>Descargado para el equipo.</strong> Déjalo en <strong>${esc(BUZON_EQUIPO)}</strong>. Si lo vuelves a cambiar, descárgalo de nuevo.`, '');
      } else if (prob === 'sin-api') {
        html = notaCompartida(`<strong>Este proyecto está solo en este navegador.</strong> Este navegador no puede abrir la carpeta del equipo: descárgalo y déjalo en <strong>${esc(BUZON_EQUIPO)}</strong>.`, BTN_DESCARGAR(p.uid));
      } else if (prob === 'error') {
        html = notaCompartida(`<strong>No se pudo guardar en la carpeta del equipo:</strong> ${esc(QC().info().error)}`,
          `<button type="button" class="btn btn-sm" data-act="compartir-ya">Reintentar</button>${BTN_DESCARGAR(p.uid)}`);
      } else {
        html = notaCompartida(`<strong>Este proyecto está solo en este navegador.</strong> ${prob === 'sin-permiso' ? 'Da permiso a la carpeta del equipo para guardarlo ahí.' : 'Conecta la carpeta del equipo para guardarlo ahí.'}`,
          `<button type="button" class="btn btn-sm" data-act="compartir">${ICON.folder}${prob === 'sin-permiso' ? 'Dar permiso' : 'Conectar carpeta'}</button>${BTN_DESCARGAR(p.uid)}`);
      }
    }
    // Edición simultánea (2026-11-10): quién más tiene abierto este proyecto
    const otros = !html && compartiendo() ? QC().editando(p.uid) : [];
    if (otros.length) {
      const nombres = Array.from(new Set(otros.map((o) => o.usuario)));
      html = `<div class="nota editando-nota" role="status"><span><strong>${esc(nombres.join(', '))}</strong> también ${nombres.length === 1 ? 'tiene' : 'tienen'} abierto este proyecto ${
        info('Pueden trabajar a la vez: los cambios de cada uno se juntan solos al sincronizar (cerca de un minuto). Si los dos cambian el mismo dato, se pregunta cuál dejar.')}</span></div>`;
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* Antes de crear un presupuesto (nuevo, importado, duplicado o versión): exigir la carpeta del
     equipo. Sin la API o sin la biblioteca en el computador, se sigue y se entrega por archivo.
     true = seguir. Debe llamarse desde un clic (el permiso y el selector lo necesitan). */
  async function exigirCarpeta() {
    if (!QC() || !QI() || !QI().disponible()) return true;
    const e = await QI().estado();
    if (e.conectada && e.permiso === 'granted') return true;
    if (e.conectada && await QI().permitir()) { QC().sincronizar(); return true; }
    const v = await ask({
      title: e.movida ? 'Vuelve a conectar la biblioteca del equipo' : 'Conecta la biblioteca del equipo',
      body: `<p>Los proyectos se guardan en la biblioteca <b>Formulación de proyectos - Documentos</b> de tu OneDrive, para que todo el equipo los vea y las demás herramientas los reciban. ${e.movida ? 'Cambió de lugar: elígela de nuevo.' : 'Elígela una vez y este navegador la recordará.'}</p>
        <p class="small muted">¿No tienes esa biblioteca en este computador? Puedes trabajar sin ella y descargar el proyecto para dejarlo en «${esc(BUZON_EQUIPO)}».</p>`,
      buttons: [{ label: 'Trabajar sin la carpeta', value: 'sin', left: true }, { label: 'Cancelar' }, { label: 'Conectar la biblioteca', value: 'conectar', primary: true }]
    });
    if (v === 'sin') return true;
    if (v !== 'conectar') return false;
    try { await QC().activar(); return true; } catch (err) {
      if (!err || err.name !== 'AbortError') toast((err && err.message) || 'No se pudo abrir la carpeta.', true);
      return false;
    }
  }

  /* Carpeta del proyecto en la lista y en el encabezado. */
  function carpetaCorta(p) {
    const v = QO() && QO().vinculo(p);
    const copia = v && QO().copiaEnGestion(v) ? ' · copia en Gestión' : '';
    return v ? `<div class="proj-carpeta" title="Excel en la carpeta de la oferta: ${esc(v.ruta.join(' › '))}${copia ? '. La ejecución sigue en su copia de Gestión de Proyectos' : ''}">${ICON.folder}<span>${esc(QO().grupoDeRuta(v.ruta))} · ${esc(v.nombre)}${copia}</span></div>` : '';
  }

  // ---------------------------------------------------------------------------
  //  CARPETA DE LA OFERTA: copia en Excel del presupuesto junto a los antecedentes de su oferta
  //  (modo local, js/oferta.js). El presupuesto completo sigue en el repositorio del equipo.
  // ---------------------------------------------------------------------------
  const QO = () => window.QOferta;
  function ofertaActiva() { return !!QO() && QO().activa(); }
  const ofertaOmitida = new Set();   // presupuestos en que se eligió «Ahora no» (solo esta sesión)

  /* La planilla de ingreso (leída en la biblioteca, o la copia publicada), con el formato que usa el selector de carpetas:
     N° → { titulo, estado, ubicacion, referencia, cierre, presupuesto }. */
  async function planillaPublicada() {
    const datos = QH() ? await QH().requerimientos() : null;
    const m = new Map();
    ((datos && datos.requerimientos) || []).forEach((r) => {
      const cierre = r.cierre ? new Date(r.cierre) : null;
      m.set(String(r.numero), {
        numero: String(r.numero), estado: r.estado || '', titulo: r.titulo || '', ubicacion: r.ubicacion || '',
        referencia: r.referencia || '', cierre: cierre && !isNaN(cierre) ? cierre : null,
        presupuesto: typeof r.presupuesto === 'number' && r.presupuesto > 0 ? r.presupuesto : null,
        evaluador: r.evaluador || ''
      });
    });
    return m;
  }

  /* Elegir la carpeta de la oferta en la biblioteca de OneDrive. null = canceló;
     { ninguna: true } = sigue sin carpeta (o no hay biblioteca con permiso); { carpeta, req } = elegida. */
  async function elegirOfertaLocal(opts) {
    if (!ofertaActiva()) return { ninguna: true };
    let lista = null;
    try { lista = await QO().carpetas(true); } catch (err) { console.warn('Carpetas de oferta:', err); lista = null; }
    // Sin biblioteca (o sin permiso) no hay dónde elegir; una biblioteca sin ofertas sí: se puede crear la primera
    if (!lista) return { ninguna: true };
    return elegirCarpeta(Object.assign({
      lista, leerPlanilla: planillaPublicada, planilla: true, sinCarpeta: 'Sin carpeta por ahora',
      crear: (n, t) => QO().crearCarpeta(n, t), validarNueva: (n, t, l) => QO().nombreCarpetaNueva(n, t, l),
      iniciales: true
    }, opts));
  }

  /* «Nuevo proyecto» (pedido del usuario, 2026-10-19): primero el N° de requerimiento y el nombre, que forman
     el código «N°. Nombre», y la pregunta de si se crea la carpeta de la oferta con ese mismo nombre en la
     biblioteca «Formulación de proyectos - Documentos». Si ya hay una carpeta con ese N° o ese nombre, se
     propone usarla. «Elegir otra carpeta…» lleva al selector de siempre (elegirOfertaLocal).
     o: encabezado (título del diálogo), texto, numero y nombre (con qué abre). Devuelve { crear, carpeta,
     numero, titulo, req, iniciales }, { elegir: true, numero, titulo } o null (canceló). */
  async function dialogoNuevo(o) {
    let lista = null;     // carpetas de oferta de la biblioteca; null = sin biblioteca con permiso
    let sinNavegador = !ofertaActiva();
    if (!sinNavegador) {
      try {
        const e = await QI().estadoBiblioteca();
        if (e.recordada && e.permiso !== 'granted') await QI().permitir();
        lista = await QO().carpetas(true);
      } catch (err) { console.warn('Carpetas de oferta:', err); lista = null; }
    }
    let pl = null;
    const cargaBuzon = Promise.resolve(QI() ? QI().leerBuzon({ tipos: ['nuevo-requerimiento'] }) : []).catch(() => []);
    // Lo ingresado en Requerimientos del Portal que todavía no llega al Excel ya es un requerimiento, con N° provisorio
    // (2026-11-11, «Formular →» del Portal): se formula como una fila más. Si dos tomaron el mismo N°, el primero enviado.
    const delPortal = (m) => ((m && m.fuente) || {}).herramienta === 'portal' && !!(m.requerimiento && m.requerimiento.numero);
    const cargaPlanilla = Promise.all([planillaPublicada().catch(() => null), cargaBuzon]).then(([m, l]) => {
      const pend = (l || []).filter(delPortal).sort((a, b) => String((a.origen || {}).enviado || '').localeCompare(String((b.origen || {}).enviado || '')));
      if (!m || !pend.length) return m;
      const out = new Map(m);
      pend.forEach((x) => {
        const r = x.requerimiento, k = String(r.numero);
        if (out.has(k)) return;
        const cierre = r.cierre ? new Date(r.cierre) : null;
        out.set(k, { numero: k, estado: r.estado || '', titulo: r.titulo || '', ubicacion: r.ubicacion || '', referencia: r.referencia || '',
          cierre: cierre && !isNaN(cierre) ? cierre : null, presupuesto: typeof r.presupuesto === 'number' && r.presupuesto > 0 ? r.presupuesto : null,
          evaluador: r.evaluador || '', provisorio: true, pedido: String(x.id || '') });
      });
      return out;
    });
    // Los N° que el Formulador ya pidió a la Planilla y todavía esperan en el buzón (nuevo-requerimiento): no se repiten
    let reservas = null;      // N° → título; null = todavía no se leen
    const cargaReservas = cargaBuzon
      .then((l) => new Map((l || []).filter((m) => !delPortal(m)).map((m) => [String((m.requerimiento || {}).numero), String((m.requerimiento || {}).titulo || '')])));
    // Desde el 2026-11-12 el Formulador no pide N° a la Planilla (plan «N° de requerimiento sin choques», fase 1): un
    // requerimiento nuevo se ingresa en el Portal («Ingresar en Requerimientos»), que es el único que da N°.
    const pedirIniciales = !yo();
    let opcion = '';      // la opción elegida a mano ('crear' | 'usar' | 'ninguna'); '' = la propuesta
    let autoTit = '';
    const prom = ask({
      title: o.encabezado || 'Nuevo proyecto',
      wide: true,
      body: `${o.texto ? `<p>${o.texto}</p>` : ''}
        <div class="fila-campos np-campos">
          <div class="campo"><label for="np-num">N° de requerimiento <span class="opc">(Planilla de Ingreso)</span> ${info('El N° de requerimiento y el nombre forman el código del proyecto, «N°. Nombre», igual al nombre de la carpeta de su oferta.')}</label>
            <div class="combo"><input class="input" id="np-num" inputmode="numeric" maxlength="6" autocomplete="off" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" placeholder="Ej.: 312" value="${esc(o.numero || '')}"><button type="button" class="combo-btn" data-picker="combo" tabindex="-1" aria-label="Ver los requerimientos de la planilla">${ICON.caret}</button></div></div>
          <div class="campo"><label for="np-tit">Nombre del proyecto</label>
            <input class="input" id="np-tit" maxlength="100" autocomplete="off" placeholder="Ej.: Calefacción gimnasio municipal" value="${esc(o.nombre || '')}"></div>
        </div>
        <p class="np-codigo" id="np-codigo" aria-live="polite"></p>
        <fieldset class="np-carpeta" id="np-carpeta"><legend>¿Crear la carpeta de la oferta?</legend><div id="np-opciones"></div></fieldset>
        ${pedirIniciales ? `<div class="campo cp-ini"><label for="cp-ini">¿Quién eres?</label>
          <select class="input" id="cp-ini" aria-describedby="cp-ini-hint">${opcionesUsuario('', 'Elige tus iniciales')}</select>
          <span class="hint" id="cp-ini-hint">Quedas como responsable del proyecto y con tus iniciales se registra la evaluación de costos en el Control de Documentos. Se piden una sola vez en este navegador (después se cambian arriba, en tu usuario).</span></div>` : ''}`,
      buttons: [{ label: 'Cancelar' }, { label: 'Crear proyecto', value: 'ok', primary: true }]
    });
    const num = $('#np-num'), tit = $('#np-tit'), cod = $('#np-codigo'), ops = $('#np-opciones');
    const boton = $('#modal .modal-foot .btn-primario');
    const iniEl = $('#cp-ini');
    // El siguiente N° libre: después del mayor de la Planilla, de las carpetas, de lo que espera en el buzón y
    // de los proyectos de este navegador (así dos proyectos nuevos no toman el mismo)
    const libre = () => (pl && reservas && QH() ? QH().siguienteNumero(pl.keys(), (lista || []).map((c) => c.numero), reservas.keys(),
      S.all().map((p) => QH().reqDe(p))) : null);
    // Lo que se haría con lo escrito: el nombre (y código), la carpeta que ya existe y si se puede crear.
    // n0: el N° escrito, que es también el del proyecto (sin N°, el código es solo el nombre).
    const estado = () => {
      const n0 = num.value.trim(), t = tit.value;
      const r = pl && n0 ? pl.get(String(parseInt(n0, 10))) || null : null;
      const lib = libre();
      const reservado = n0 && reservas ? reservas.get(String(parseInt(n0, 10))) : undefined;
      const n = n0;
      const nombre = QO() ? QO().nombreOferta(n, t) : String(t || '').trim();
      const k = nfcLower(nombre);
      const existente = (lista || []).find((c) => n && c.numero === n) || (k ? (lista || []).find((c) => nfcLower(c.nombre) === k) : null) || null;
      let error = '';
      if (!existente && t.trim() && lista) { try { QO().nombreCarpetaNueva(n, t, lista); } catch (err) { error = err.message; } }
      return { n, n0, t: String(t || '').replace(/\s+/g, ' ').trim(), nombre, existente, error, r, lib, reservado };
    };
    const BTN_PORTAL = `<button class="link-btn np-portal" value="portal">Ingresar en Requerimientos</button>`;
    const radio = (valor, sel, html, dis) => `<label class="np-op${dis ? ' dis' : ''}"><input type="radio" name="np-op" value="${valor}" ${sel ? 'checked' : ''} ${dis ? 'disabled' : ''}><span>${html}</span></label>`;
    const pintar = () => {
      const e = estado();
      const codigo = e.existente ? e.existente.nombre : e.nombre;
      cod.innerHTML = codigo ? `Código del proyecto: <b class="code-badge">${esc(codigo)}</b>${e.existente ? ' <span class="muted">· el nombre de la carpeta que ya existe</span>' : ''}`
        : '<span class="muted">Escribe el nombre: con el N°, el código queda «N°. Nombre».</span>';
      let planilla = '';
      const nuevoEnPortal = info('Los requerimientos se ingresan solo en Requerimientos del Portal, que les da su N°: así dos personas no toman el mismo. Se abre «Nuevo requerimiento» con este nombre; al guardarlo, vuelve con «Formular →».');
      if (pl && e.r) planilla = `<span class="np-pl">Requerimientos, N° ${esc(e.n0)}${e.r.provisorio ? ' (recién ingresado)' : ''}: ${esc(e.r.titulo || 'sin título')}${e.r.estado ? ` · ${esc(e.r.estado)}` : ''}</span>`;
      else if (pl && e.reservado !== undefined) planilla = `<span class="np-pl err">El N° ${esc(e.n0)} ya se pidió a la Planilla de Ingreso para «${esc(e.reservado || 'otro proyecto')}» y espera que se escriba.</span>`;
      else if (pl && e.n0) planilla = `<span class="np-pl err">El N° ${esc(e.n0)} no está en Requerimientos. ${BTN_PORTAL} ${nuevoEnPortal}</span>`;
      // Un N° escrito tiene que existir en Requerimientos (o estar recién ingresado): el Formulador ya no los crea
      boton.disabled = !!(pl && e.n0 && !e.r);
      // Sin N° no se crea ninguna formulación (2026-11-12, pedido del usuario): ni con carpeta ni «sin carpeta». El botón
      // lleva a Requerimientos del Portal, igual que «Ingresar en Requerimientos».
      const sinN = !e.n0;
      boton.textContent = sinN ? 'Ingresar en Requerimientos' : 'Crear proyecto';
      let html;
      if (sinN) {
        html = `<p class="np-nota np-sin-n">Sin N° de requerimiento: primero se ingresa en Requerimientos del Portal, que le da su N°. ${nuevoEnPortal}</p>`;
      } else if (sinNavegador) {
        html = `<p class="np-nota">Este navegador no puede crear carpetas: usa Chrome o Edge de escritorio. El proyecto se crea sin carpeta y la eliges después.</p>`;
        opcion = 'ninguna';
      } else if (e.existente) {
        const usar = opcion !== 'ninguna';
        html = radio('usar', usar, `Usar la carpeta que ya existe: <b>«${esc(e.existente.nombre)}»</b> <span class="muted">(${esc(e.existente.grupo)})</span>`)
          + radio('ninguna', !usar, 'Sin carpeta por ahora');
      } else {
        const puede = !!e.t && !e.error;
        // Sin la biblioteca conectada («Trabajar sin la carpeta») se propone seguir sin carpeta
        const crear = puede && (opcion === 'crear' || (!opcion && !!lista));
        // N° provisorio (todavía en el buzón): la carpeta espera a que la Planilla lo confirme, para no nacer con un N° ajeno
        const prov = !!(e.r && e.r.provisorio);
        html = radio('crear', crear, puede ? (prov ? `Sí, crear <b>«${esc(e.nombre)}»</b> cuando la Planilla confirme el N° ${info('El N° ' + e.n + ' acaba de ingresarse en Requerimientos y aún no llega al Excel. Si otro requerimiento lo tomó antes, el Excel le da otro N°: la carpeta se crea con el N° definitivo y el código del proyecto se corrige solo.')}`
          : `Sí, crear <b>«${esc(e.nombre)}»</b> en la biblioteca <b>Formulación de proyectos</b>, junto a las ofertas en curso`) : 'Sí, crear la carpeta con el N° y el nombre', !puede)
          + radio('ninguna', !crear, 'No, sin carpeta por ahora')
          + (e.error ? `<p class="np-nota err">${esc(e.error)}</p>` : '')
          + (!lista ? '<p class="np-nota">Al crear el proyecto se pide conectar la biblioteca <b>Formulación de proyectos - Documentos</b> (una vez por navegador).</p>' : '');
      }
      ops.innerHTML = html + planilla + (sinNavegador ? '' : `<button class="link-btn np-elegir" value="elegir">${ICON.folder}Elegir otra carpeta que ya existe…</button>`);
    };
    const desdePlanilla = () => {
      const r = pl && num.value ? pl.get(String(parseInt(num.value, 10))) : null;
      if (r && r.titulo && (!tit.value.trim() || tit.value === autoTit)) { autoTit = String(r.titulo).slice(0, 100); tit.value = autoTit; }
    };
    combos['np-num'] = {
      label: 'N° de requerimiento', minWidth: 360, vacio: 'La planilla de ingreso aún no está disponible',
      items(texto, actual) {
        if (!pl) return [];
        const q = norm(String(texto || '').trim());
        const usados = new Set((lista || []).map((c) => String(c.numero || '')).filter(Boolean));
        const todos = Array.from(pl.values()).sort((a, b) => Number(b.numero) - Number(a.numero));
        const calza = (r) => !q || String(r.numero).startsWith(q) || norm(r.titulo).includes(q);
        const item = (r) => ({ value: String(r.numero), selected: String(r.numero) === actual, lead: `<span class="pcode">${esc(r.numero)}</span>`, title: r.titulo || 'Sin título', right: usados.has(String(r.numero)) ? 'ya tiene carpeta' : (r.estado || '') });
        const sin = todos.filter((r) => !usados.has(String(r.numero)) && calza(r)).slice(0, 12).map(item);
        const out = sin.length ? [{ head: 'Sin carpeta todavía' }].concat(sin) : [];
        if (q) {
          const con = todos.filter((r) => usados.has(String(r.numero)) && calza(r)).slice(0, 6).map(item);
          if (con.length) out.push(...(out.length ? [{ sep: true }] : []), { head: 'Ya tienen carpeta' }, ...con);
        }
        return out;
      }
    };
    num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, ''); opcion = ''; desdePlanilla(); pintar(); });
    tit.addEventListener('input', () => { pintar(); });
    ops.addEventListener('change', (ev) => {
      if (ev.target.name === 'np-op') opcion = ev.target.value;
    });
    // Enter crea el proyecto (sin él, el formulario lo tomaría como el primer botón: cerrar)
    $('#modal .modal-body').addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || ev.target.tagName !== 'INPUT' || (P && pop.contains(document.activeElement))) return;
      ev.preventDefault();
      if (!boton.disabled) boton.click();
    });
    // Las iniciales hacen falta con carpeta: con ellas se registra la evaluación en el Control de Documentos
    boton.addEventListener('click', (ev) => {
      const conCarpeta = ['crear', 'usar'].includes((ops.querySelector('input[name="np-op"]:checked') || {}).value);
      if (pedirIniciales && conCarpeta && !(QU() && QU().valido(iniEl.value))) {
        ev.preventDefault();
        iniEl.setAttribute('aria-invalid', 'true');
        $('#cp-ini-hint').textContent = 'Elige tus iniciales: con ellas se registra la evaluación de costos en el Control de Documentos.';
        $('#cp-ini-hint').classList.add('err');
        iniEl.focus();
      }
    });
    pintar();
    (num.value ? tit : num).focus();
    // Una Planilla vacía es una que no se pudo leer (sin la carpeta del equipo): el N° escrito no se puede revisar y se acepta
    cargaPlanilla.then((m) => { pl = m && m.size ? m : null; if (pl && $('#np-num') === num) { desdePlanilla(); pintar(); } });
    cargaReservas.then((m) => { reservas = m; if ($('#np-num') === num) pintar(); });
    const v = await prom;
    const e = estado();
    delete combos['np-num'];
    if (v === 'elegir') return { elegir: true, numero: e.n0, titulo: e.t };
    if (v === 'portal') return { portal: true, titulo: e.t };
    if (v !== 'ok') return null;
    if (!e.n0) return { portal: true, titulo: e.t };
    pl = pl || await cargaPlanilla;
    const r = pl && e.n ? pl.get(String(parseInt(e.n, 10))) || null : null;
    const iniciales = pedirIniciales && QU() ? QU().valido(iniEl.value) : '';
    if (iniciales) QU().elegir(iniciales);
    const marcada = (ops.querySelector('input[name="np-op"]:checked') || {}).value || 'ninguna';
    return {
      crear: !e.existente && marcada === 'crear' && !!e.t && !e.error,
      carpeta: e.existente && marcada === 'usar' ? e.existente : null,
      numero: e.n, titulo: e.t, req: r, iniciales
    };
  }

  /* «Ingresar en Requerimientos» (2026-11-12, plan «N° de requerimiento sin choques», fase 1). El Formulador ya no pide
     N° a la Planilla (antes: registrarEnPlanilla, mensaje nuevo-requerimiento): el requerimiento se ingresa en el Portal,
     el único que da N°, con «Nuevo requerimiento» ya llenado con lo que se sabe. Dentro del Portal se le manda un
     mensaje; abierto suelto, se abre el Portal con los datos en la dirección. Se vuelve con «Formular →». */
  const PORTAL = TABLEROS + 'portal/';
  function datosParaPortal(p, op) {
    const d = { titulo: String((p && p.titulo) || '').trim() };
    if (p && p.cliente) d.cliente = String(p.cliente);
    if (p && p.ubicacion) d.ubicacion = String(p.ubicacion);
    if (p && p.responsable && QU() && QU().valido(p.responsable)) d.evaluador = p.responsable;
    const id = p && S.conId(p) ? String(p.idLicitacion || '').trim() : '';
    if (id) { d.referencia = id; d.canal = 'Mercado Público'; }
    const par = (p && p.parametros) || {};
    if (p && S.conPresupuesto(p) && monedaDe(p) === 'CLP' && par.presupuestoIncluyeIva && num(par.presupuestoMaximo) > 0) d.presupuesto = num(par.presupuestoMaximo);
    if (op && QOp()) {
      const c = QOp().campos(op);
      Object.assign(d, { titulo: d.titulo || c.titulo || '', canal: 'Mercado Público' });
      if (c.cliente) d.cliente = c.cliente;
      if (c.ubicacion) d.ubicacion = c.ubicacion;
      if (c.idLicitacion) d.referencia = c.idLicitacion;
      if (c.presupuesto > 0) d.presupuesto = Math.round(c.presupuesto);
      if (/^\d{4}-\d{2}-\d{2}/.test(String(op.cierre || ''))) d.cierre = String(op.cierre).slice(0, 16);
    }
    const est = p && p.estado && QH() ? QH().cambiosParaPlanilla(p, 0) : null;     // Enviada → Ofertado, etc.
    if (est && est.estado) d.estado = est.estado;
    return d;
  }
  function ingresarEnPortal(datos) {
    try {
      const top = window.top;
      if (top !== window && top.location.origin === location.origin && /\/portal\//.test(top.location.pathname)) {
        top.postMessage({ tipo: 'quempin-nuevo-requerimiento', datos }, location.origin);
        toast('Ingrésalo en «Nuevo requerimiento» del Portal; después vuelve con «Formular →».', false, 7000);
        return;
      }
    } catch (e) { /* el Portal es de otro sitio: se abre aparte */ }
    window.open(PORTAL + '#/planilla?nuevo=' + encodeURIComponent(JSON.stringify(datos)), '_blank', 'noopener');
  }
  const nfcLower = (s) => String(s || '').normalize('NFC').toLowerCase();

  /* Crea el proyecto nuevo del modo local: «Nuevo proyecto», «Formular» de Pendientes del equipo y «Crear el
     proyecto» de una oportunidad de Mercado Público (op). Con la carpeta creada o elegida queda su Excel y el
     registro en el Control de Documentos, como siempre. */
  async function crearProyectoLocal(o) {
    const op = o.op || null;
    let d = await dialogoNuevo(o);
    if (!d) return;
    if (d.portal) { ingresarEnPortal(datosParaPortal({ titulo: d.titulo }, op)); return; }
    let sel;
    if (d.elegir) {
      // El selector de siempre, con lo que ya se escribió
      sel = await elegirOfertaLocal(Object.assign({
        titulo: o.encabezado || 'Nuevo proyecto', buscar: d.numero || '', porNumero: d.numero || '',
        texto: 'Elige la carpeta de la oferta, o créala aquí si todavía no existe. Ahí queda el Excel de la formulación, al día con cada cambio, y su N° une el proyecto con la Planilla de Ingreso y las demás herramientas.',
        confirmar: 'Crear proyecto', completar: true
      }, op ? opcionesOportunidad(op) : {}));
      if (!sel) return;
      d = { numero: sel.req ? String(sel.req.numero) : sel.carpeta ? '' : d.numero, titulo: sel.carpeta ? '' : d.titulo, req: sel.req || null };
      // Una carpeta sin N° de Requerimientos tampoco forma un proyecto: se ingresa primero en el Portal
      if (!d.numero) { ingresarEnPortal(datosParaPortal({ titulo: d.titulo || (sel.carpeta && (sel.carpeta.titulo || sel.carpeta.nombre)) || '' }, op)); return; }
    } else {
      let carpeta = d.carpeta;
      if (d.crear && d.req && d.req.provisorio) {
        d.diferida = true;   // se crea al confirmarse el N° (reconciliarProvisorios)
      } else if (d.crear) {
        // La carpeta «N°. Nombre» en la raíz de la biblioteca (js/oferta.js crearCarpeta: nunca toca otra)
        if (await asegurarBiblioteca()) {
          try { carpeta = Object.assign(await QO().crearCarpeta(d.numero, d.titulo), { nueva: true }); } catch (err) {
            toast(`No se pudo crear la carpeta: ${(err && err.message) || err}. El proyecto queda sin carpeta: elígela desde el aviso de arriba.`, true, 8000);
          }
        }
      }
      sel = { carpeta: carpeta || null, req: d.req };
    }
    const np = S.newProject();
    if (d.titulo) np.titulo = d.titulo;
    // El N° escrito une el proyecto con la planilla aunque no tenga carpeta
    // Con N° provisorio (todavía en el buzón, ingresado en el Portal) guarda el id del pedido: con él se sabrá el N° definitivo
    if (d.numero && /^\d{1,6}$/.test(d.numero)) np.vinculos = Object.assign({}, np.vinculos, { requerimiento: Object.assign({ numero: d.numero, titulo: (d.req && d.req.titulo) || '' },
      d.req && d.req.provisorio && d.req.pedido ? { pedido: d.req.pedido } : {},
      d.diferida ? { carpetaPendiente: { por: yo() || '' } } : {}) });
    enOfertaLocal(np, sel, { datosOferta: true });
    const hechos = op ? QOp().aplicar(np, op, monedaDe(np)) : [];
    if (op) ajustarCodigo(np, d.numero);
    S.upsert(np);
    if (sel.carpeta) guardarExcelOferta(np.uid, true);
    goProject(np, 'ficha');
    const extra = op ? ` ${textoDesdeOportunidad(hechos)}` : '';
    if (sel.carpeta) registrarAlElegirCarpeta(np.uid, `Proyecto ${np.codigo} creado ${sel.carpeta.nueva ? 'con su carpeta nueva' : 'en la carpeta'} «${sel.carpeta.nombre}».${extra}`);
    else if (d.diferida) toast(`Proyecto ${np.codigo} creado. Su carpeta se crea cuando la Planilla confirme el N° ${d.numero} (unos minutos); puedes formular desde ya.`, false, 7000);
    else toast(`Proyecto ${np.codigo} creado.${extra} Cuando tengas la carpeta de su oferta, elígela desde el aviso de arriba.`, false, 6000);
    setTimeout(() => { const t = $('[data-f="titulo"]'); if (t && !np.titulo) t.focus(); }, 60);
  }

  /* N° provisorio (2026-11-11, plan «N° de requerimiento sin choques», fase 2). Un proyecto formulado desde un requerimiento
     recién ingresado en el Portal guarda el id de su pedido (vinculos.requerimiento.pedido). Cuando el Excel lo atiende,
     su resultado (procesado/) dice el N° definitivo: si es otro (alguien tomó el mismo N° antes), se corrigen el N° y el
     código «N°. Nombre»; con el N° confirmado se crea la carpeta que esperaba (carpetaPendiente), solo en el navegador de
     quien creó el proyecto y solo con permiso ya dado (esto corre sin que nadie haga clic). Rechazado o retirado: aviso. */
  let reconciliando = null, reconciliadoEn = 0;
  function reconciliarProvisorios(forzar) {
    if (reconciliando || !QI() || (!forzar && Date.now() - reconciliadoEn < 60000)) return reconciliando;
    const ps = S.all().filter((p) => p.vinculos && p.vinculos.requerimiento && p.vinculos.requerimiento.pedido);
    if (!ps.length) return null;
    reconciliadoEn = Date.now();
    reconciliando = (async () => {
      for (const p0 of ps) {
        if (state.project && state.project.uid === p0.uid && saveTimer) continue;   // con cambios sin guardar: la vuelta siguiente
        const vr0 = p0.vinculos.requerimiento;
        const id = typeof vr0.pedido === 'string' ? vr0.pedido : String((vr0.pedido || {}).id || '');
        const r = await QI().resultadoPorId(id).catch(() => undefined);
        if (r === undefined || (r && r.estado === 'espera')) continue;
        const p = S.get(p0.uid);
        if (!p || !p.vinculos || !p.vinculos.requerimiento || !p.vinculos.requerimiento.pedido) continue;
        const v = Object.assign({}, p.vinculos.requerimiento);
        const antes = String(v.numero || '');
        const ok = r && ['aplicado', 'sin-cambios'].includes(r.estado) && Number.isInteger(r.requerimiento);
        const n = ok ? String(r.requerimiento) : '';
        delete v.pedido;
        const pendiente = v.carpetaPendiente || null;
        if (!ok) {
          delete v.carpetaPendiente;
          v.pedidoFallido = r ? String(r.estado || 'rechazado') : 'retirado';
        } else v.numero = n;
        p.vinculos = Object.assign({}, p.vinculos, { requerimiento: v });
        const cambio = ok && n !== antes;
        if (cambio) ajustarCodigo(p, n);
        S.upsert(p);
        if (state.project && state.project.uid === p.uid) recargarProyecto(S.get(p.uid));
        if (cambio) toast(`«${p.titulo || p.codigo}»: el N° ${antes} quedó como N° ${n} en la Planilla (otro requerimiento llegó antes). El código ya se corrigió.`, false, 10000);
        else if (!ok) toast(`«${p.titulo || p.codigo}»: el requerimiento N° ${antes} ${r ? 'no se registró en la Planilla' : 'se retiró en el Portal'}. Revisa su N° en los datos del proyecto.`, true, 10000);
        if (ok && pendiente && (!pendiente.por || pendiente.por === yo())) await crearCarpetaConfirmada(p.uid, n);
      }
    })().catch((e) => console.warn('N° provisorios:', e)).finally(() => { reconciliando = null; });
    return reconciliando;
  }
  async function crearCarpetaConfirmada(uid, n) {
    const p = S.get(uid);
    if (!p || !QO() || QO().vinculo(p) || !ofertaActiva()) return false;
    const e = await QI().estadoBiblioteca().catch(() => ({}));
    if (!(e.recordada && e.permiso === 'granted')) return false;   // sin permiso no se pregunta en segundo plano: queda pendiente
    let c;
    try { c = Object.assign(await QO().crearCarpeta(n, p.titulo), { nueva: true }); } catch (err) {
      toast(`No se pudo crear la carpeta del N° ${n}: ${(err && err.message) || err}. Elígela desde el aviso del proyecto.`, true, 9000);
      c = null;
    }
    const q = S.get(uid);
    if (!q) return false;
    const v = Object.assign({}, q.vinculos.requerimiento);
    delete v.carpetaPendiente;
    q.vinculos = Object.assign({}, q.vinculos, { requerimiento: v });
    if (c) enOfertaLocal(q, { carpeta: c, req: null });
    S.upsert(q);
    if (state.project && state.project.uid === uid) recargarProyecto(S.get(uid));
    if (!c) return false;
    guardarExcelOferta(uid, true);
    registrarAlElegirCarpeta(uid, `N° ${n} confirmado: carpeta «${c.nombre}» creada.`);
    return true;
  }

  /* Deja el presupuesto unido a la carpeta elegida. Con datosOferta (presupuesto nuevo), trae
     además de la planilla el título, la ubicación y el presupuesto si están vacíos. */
  function enOfertaLocal(p, sel, opts) {
    const c = sel.carpeta, r = sel.req;
    // Sin carpeta («Nuevo proyecto» → «Sin carpeta por ahora») quedan igual el N° y los datos de la planilla
    const v = Object.assign({}, p.vinculos, c ? { carpetaOferta: QO().nuevoVinculo(c) } : {});
    // La planilla confirma que es la misma oferta: su N° pasa a ser el N° de requerimiento
    if (r && !(v.requerimiento && v.requerimiento.numero)) v.requerimiento = { numero: r.numero, titulo: r.titulo || '' };
    p.vinculos = v;
    if (opts && opts.datosOferta) {
      // El responsable es el Evaluador que la Planilla le asignó a ese N°, si es del equipo; si no,
      // queda el usuario con que se creó (2026-10-16)
      const ev = r && QU() ? QU().valido(r.evaluador) : '';
      if (ev) p.responsable = ev;
      if (!String(p.titulo || '').trim()) p.titulo = (r && r.titulo) || (c && c.titulo) || '';
      if (r && r.ubicacion && !String(p.ubicacion || '').trim()) p.ubicacion = r.ubicacion;
      if (r && r.referencia && S.conId(p) && !String(p.idLicitacion || '').trim()) p.idLicitacion = String(r.referencia);
      if (r && r.presupuesto && S.conPresupuesto(p) && !(num(p.parametros.presupuestoMaximo) > 0)) {
        p.parametros.presupuestoMaximo = r.presupuesto;
        p.parametros.presupuestoIncluyeIva = true;
      }
      if (r && !String(p.descripcion || '').trim()) {
        const partes = [r.referencia ? `Referencia ${r.referencia}` : '', r.cierre ? `cierre ${fechaUTC(r.cierre)}` : ''].filter(Boolean);
        if (partes.length) p.descripcion = partes.join(' · ') + '.';
      }
    }
    // El código queda igual al nombre de la carpeta (2026-10-19), si no se escribió a mano
    ajustarCodigo(p, r && r.numero);
    return p;
  }

  function textoEstadoOferta(i) {
    const hora = i.hora ? new Date(i.hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '';
    switch (i.estado) {
      case 'guardado': return `Excel al día en la carpeta de la oferta${hora ? ` (guardado a las ${hora})` : ''}.`;
      case 'guardando': return 'Guardando el Excel en la carpeta de la oferta…';
      case 'pendiente': return 'El Excel de la carpeta de la oferta se actualiza en unos segundos.';
      case 'error': return `No se pudo guardar el Excel: ${i.error}`;
      case 'trasladando': return 'La carpeta se está copiando a Gestión de Proyectos: el Excel se actualiza al terminar.';
      default: return 'El Excel de la carpeta de la oferta se actualiza cada vez que se cambia el proyecto.';
    }
  }

  /* Guarda ya el Excel del presupuesto y lo avisa. */
  async function guardarExcelOferta(uid, silencio) {
    try {
      const w = await QO().guardar(uid);
      if (!silencio) toast(`Excel guardado en la carpeta de la oferta: ${w.archivo}`);
      return true;
    } catch (err) {
      toast(`No se pudo guardar el Excel en la carpeta de la oferta: ${(err && err.message) || err}`, true);
      return false;
    }
  }

  /* Une el presupuesto (abierto o de la lista) con una carpeta y escribe su Excel. */
  async function vincularOferta(uid, sel) {
    const abierto = state.project && state.project.uid === uid;
    if (abierto && saveTimer) saveNow();
    const p = abierto ? state.project : S.get(uid);
    if (!p) return;
    enOfertaLocal(p, sel, {});
    ofertaOmitida.delete(uid);
    if (abierto) { saveNow(); updateHeader(); if (state.tab === 'ficha') renderTab(); } else { S.upsert(p); refreshList(); }
    const ok = await guardarExcelOferta(uid, true);
    const folio = await registrarSolo(uid, false).catch((e) => { console.warn('Registro en el Control de Documentos:', e); return ''; });
    if (ok) toast(`Listo: el Excel de ${p.codigo} v${p.version} queda en «${sel.carpeta.nombre}» y se actualiza solo.${folio ? ` Evaluación de costos N° ${folio} enviada al Control de Documentos.` : ''}`);
    else if (folio) toast(`Evaluación de costos N° ${folio} enviada al Control de Documentos.`);
    pintarEditorOferta();
    // Con la carpeta, la formulación queda completa: el aviso y el recorrido pasan a lo que sigue
    pintarSigue();
    if (state.project && state.project.uid === uid && state.tab === 'seguimiento') pintarHerramientas();
  }

  async function elegirOfertaPara(uid) {
    const p = (state.project && state.project.uid === uid) ? state.project : S.get(uid);
    if (!p) return;
    if (!(await asegurarBiblioteca())) return;
    const v = QO().vinculo(p);
    const req = QH() && QH().reqDe(p);
    const sel = await elegirOfertaLocal({
      titulo: 'Carpeta de la oferta',
      texto: `Elige la carpeta de la oferta de <b>${esc(p.codigo)} v${esc(p.version)}</b> en la biblioteca <b>Formulación de proyectos - Documentos</b>, o créala aquí.`,
      actual: v ? v.ruta.join('/') : '', buscar: v ? '' : req || '', sinCarpeta: '', confirmar: 'Usar esta carpeta'
    });
    if (!sel || !sel.carpeta) return;
    await vincularOferta(uid, sel);
  }

  /* Para llegar a la carpeta de cada oferta hace falta la biblioteca completa, con permiso. Desde
     un clic: la pide si falta (o pide de nuevo el permiso de la sesión). true = lista. */
  async function asegurarBiblioteca() {
    if (!ofertaActiva()) { toast('Este navegador no puede abrir carpetas: usa Chrome o Edge de escritorio.', true); return false; }
    let e = await QI().estadoBiblioteca();
    if (e.recordada && e.permiso !== 'granted') {
      await QI().permitir();
      e = await QI().estadoBiblioteca();
    }
    if (e.recordada && e.permiso === 'granted') return true;
    const v = await ask({
      title: 'Conectar la biblioteca completa',
      body: `<p>Para guardar el Excel en la carpeta de la oferta, elige la biblioteca <b>Formulación de proyectos - Documentos</b> de tu OneDrive${e.conectada ? ' (ahora está conectada solo la carpeta de herramientas)' : ''}.</p>
        <p class="small muted">El Formulador solo escribe su propio Excel («Formulación … .xlsx») en la carpeta de oferta que elijas; no toca nada más.</p>`,
      buttons: [{ label: 'Cancelar' }, { label: 'Elegir la biblioteca', value: 'elegir', primary: true }]
    });
    if (v !== 'elegir') return false;
    try { await QI().conectar(); } catch (err) {
      if (!err || err.name !== 'AbortError') toast((err && err.message) || 'No se pudo abrir la carpeta.', true);
      return false;
    }
    QH().olvidar();
    if (QC()) QC().sincronizar();
    e = await QI().estadoBiblioteca();
    if (!e.recordada) { toast('Elige la biblioteca completa «Formulación de proyectos - Documentos», no una carpeta de adentro.', true); return false; }
    return e.permiso === 'granted';
  }

  const notaOferta = (texto, botones) => `<div class="nota compartida-nota" role="region" aria-label="Carpeta de la oferta">
      <span>${texto}</span><span class="actions">${botones}</span></div>`;

  /* Editor: aviso para elegir la carpeta de la oferta, o el error del último guardado del Excel. */
  /* La carpeta de la oferta cambió de nombre en la biblioteca (le pusieron o le corrigieron el N°, 2026-10-26):
     el vínculo la sigue, y con él el código «N°. Nombre» (si es automático) y el N° de requerimiento. Se
     revisa al pintar el editor; si la carpeta no aparece por ningún lado (eso recorre la biblioteca), a lo más
     una vez por minuto. true = cambió. */
  const renombresSinCarpeta = new Map();   // uid|ruta → hora en que no se encontró
  const renombresEnCurso = new Set();
  async function seguirCarpetaRenombrada(abierto) {
    const v0 = QO().vinculo(abierto);
    if (!v0 || QO().trasladoPedido(v0)) return false;
    const k = abierto.uid + '|' + v0.ruta.join('/');
    if (renombresEnCurso.has(k) || Date.now() - (renombresSinCarpeta.get(k) || 0) < 60000) return false;
    renombresEnCurso.add(k);
    let c = false;
    try { c = await QO().renombrada(v0); } catch (e) { c = false; } finally { renombresEnCurso.delete(k); }
    if (c === null) renombresSinCarpeta.set(k, Date.now());
    // Mientras se recorre la biblioteca el proyecto abierto puede volver a cargarse (otra pestaña, la carpeta
    // del equipo): se sigue con el que está abierto ahora, si es el mismo y su vínculo no cambió
    const p = state.project;
    const v = p && p.uid === abierto.uid ? QO().vinculo(p) : null;
    if (!c || !v || v.ruta.join('/') !== v0.ruta.join('/')) return false;
    const auto = codigoAutomatico(p.codigo, p);
    const antes = v.nombre;
    p.vinculos = Object.assign({}, p.vinculos, { carpetaOferta: Object.assign({}, v, { nombre: c.nombre, ruta: c.ruta, numero: c.numero }) });
    if (c.numero && QH() && QH().reqDe(p) !== c.numero) p.vinculos.requerimiento = { numero: c.numero, titulo: '' };
    // Vacío es automático para ajustarCodigo: así toma el nombre nuevo aunque el anterior no llevara N°
    if (auto && p.codigo !== c.nombre) { const previo = p.codigo; p.codigo = ''; if (!ajustarCodigo(p, c.numero)) p.codigo = previo; }
    saveNow();
    updateHeader();
    toast(`La carpeta «${antes}» ahora se llama «${c.nombre}»: el proyecto la sigue${auto ? ', con ese código' : ''}${c.numero ? ` y el N° ${c.numero}` : ''}.`, false, 7000);
    return true;
  }

  async function pintarEditorOferta() {
    const el = $('#ed-oferta');
    const p = state.project;
    if (!el || !p) return;
    let html = '';
    if (ofertaActiva()) {
      const v = QO().vinculo(p);
      const eb = await QI().estadoBiblioteca();
      if (state.project !== p) return;
      if (v && eb.permiso === 'granted' && await seguirCarpetaRenombrada(p)) { pintarEditorOferta(); return; }
      if (!v && eb.conectada && !ofertaOmitida.has(p.uid)) {
        const omitir = `<button type="button" class="btn btn-ghost btn-sm" data-act="oferta-omitir">Ahora no</button>`;
        if (!eb.recordada) {
          html = notaOferta('<strong>Guarda el Excel en la carpeta de la oferta.</strong> Para llegar a las carpetas de las ofertas, conecta la biblioteca <strong>Formulación de proyectos - Documentos</strong> completa.',
            `<button type="button" class="btn btn-primario btn-sm" data-act="oferta-elegir">${ICON.folder}Conectar la biblioteca</button>${omitir}`);
        } else if (eb.permiso === 'granted') {
          const sug = await QO().sugerencias(p).catch(() => []);
          if (state.project !== p) return;
          const una = sug.length === 1 ? sug[0] : null;
          html = notaOferta(una
            ? `<strong>¿La carpeta de esta oferta es «${esc(una.nombre)}»?</strong> ${info('Ahí queda una copia en Excel del presupuesto, al día con cada cambio.')}`
            : `<strong>Guarda el Excel en la carpeta de la oferta.</strong> ${info('El proyecto ya queda en el repositorio del equipo; elige la carpeta de su oferta y ahí quedará una copia en Excel, al día con cada cambio.')}`,
          (una ? `<button type="button" class="btn btn-primario btn-sm" data-act="oferta-usar" data-ruta="${esc(una.id)}">${ICON.folder}Usar esa carpeta</button><button type="button" class="btn btn-sm" data-act="oferta-elegir">Elegir otra</button>`
            : `<button type="button" class="btn btn-primario btn-sm" data-act="oferta-elegir">${ICON.folder}Elegir carpeta</button>`) + omitir);
        }
      } else if (v && QO().trasladoPedido(v)) {
        // Copia a Gestión de Proyectos pedida a QUEMPIN.exe: ¿terminó?
        const e = eb.permiso === 'granted' ? await estadoTraslado(v) : { estado: null };
        if (state.project !== p) return;
        if (e.estado === 'hecho' || e.estado === 'pedida') { cerrarTraslado(v.nombre, e.ruta, e.estado === 'hecho'); return; }
        const dejar = '<button type="button" class="btn btn-ghost btn-sm" data-act="oferta-traslado-cancelar">Dejarlo así</button>';
        html = e.estado === 'no-se-hizo'
          ? notaOferta(`<strong>La carpeta «${esc(v.nombre)}» no pasó a Gestión de Proyectos.</strong> Sigue donde estaba: ¿se canceló en QUEMPIN.exe, o falta abrir una vez la versión 1.3.10 en este computador?`,
            `<button type="button" class="btn btn-primario btn-sm" data-act="oferta-trasladar">${ICON.folder}Intentar de nuevo</button>${dejar}`)
          : notaOferta(`<strong>Copiando «${esc(v.nombre)}» a Gestión de Proyectos.</strong> Confirma en la ventana de QUEMPIN.exe; mientras tanto el Excel de la formulación espera.`, dejar);
      } else if (v) {
        const i = QO().info(p);
        if (i.estado === 'error') {
          html = notaOferta(`<strong>No se pudo guardar el Excel en «${esc(v.nombre)}»:</strong> ${esc(i.error)}`,
            `<button type="button" class="btn btn-sm" data-act="oferta-guardar">Reintentar</button><button type="button" class="btn btn-sm" data-act="oferta-elegir">Cambiar carpeta</button>`);
        } else if (eb.conectada && !eb.recordada) {
          html = notaOferta(`<strong>El Excel de este proyecto va en «${esc(v.nombre)}».</strong> Para guardarlo ahí desde este navegador, conecta la biblioteca <strong>Formulación de proyectos - Documentos</strong> completa.`,
            `<button type="button" class="btn btn-sm" data-act="oferta-elegir">${ICON.folder}Conectar la biblioteca</button>`);
        }
      }
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* Detalle del Excel de la carpeta de la oferta (botón de la carpeta en el encabezado). */
  async function dialogoOferta(uid) {
    const p = proyectoDe(uid);
    const v = p && QO().vinculo(p);
    if (!v) { await elegirOfertaPara(uid); return; }
    const i = QO().info(p);
    const trasladando = QO().trasladoPedido(v);
    const copia = QO().copiaEnGestion(v);
    const eb = await QI().estadoBiblioteca();
    const falta = trasladando ? '' : !eb.recordada ? 'Para guardarlo desde este navegador, conecta la biblioteca completa («Guardar ahora» la pide).'
      : eb.permiso !== 'granted' ? 'Falta el permiso de esta sesión para la biblioteca: se guarda al darlo («Guardar ahora» lo pide).' : '';
    const r = await ask({
      title: 'Excel en la carpeta de la oferta',
      body: `<p>Una copia en Excel de este proyecto queda en la carpeta de su oferta, junto a sus antecedentes, y se actualiza sola cada vez que se cambia.</p>
        <dl class="oferta-dl">
          <dt>Carpeta</dt><dd>Formulación de proyectos › ${esc(i.ruta.join(' › '))}</dd>
          ${copia ? `<dt>Ejecución</dt><dd>Gestión de Proyectos › ${esc(v.nombre)} <span class="muted">(${copia.copiada ? `copiada el ${esc(fechaHora(copia.copiada))}` : `copia pedida el ${esc(fechaHora(copia.pedida))}`})</span></dd>` : ''}
          <dt>Archivo</dt><dd>${esc(i.archivo)}</dd>
          <dt>Estado</dt><dd>${esc(falta || textoEstadoOferta(i))}</dd>
        </dl>
        <p class="oferta-acc"><button class="btn btn-sm" value="abrir">${ICON.folder}Abrir en el Explorador</button>${copia ? `<button class="btn btn-sm" value="abrir-gestion">${ICON.folder}Abrir la de Gestión de Proyectos</button>` : ''}${trasladando
          ? '<button class="btn btn-sm" value="no-trasladar">Dejarlo así</button>'
          : copia && copia.copiada ? '' : '<button class="btn btn-sm" value="trasladar">Copiar a Gestión de Proyectos…</button>'}</p>
        <p class="small muted">El Excel es para consultar o imprimir: lo que se cambie en él se reemplaza en la siguiente actualización. El proyecto completo, el que se vuelve a abrir aquí, queda en el repositorio del equipo (.Herramientas formulación › Intercambio › publicado › formulador).</p>`,
      buttons: [{ label: 'Dejar de guardarlo aquí', value: 'quitar', left: true }, { label: 'Cambiar carpeta', value: 'cambiar' }, trasladando ? { label: 'Cerrar' } : { label: 'Guardar ahora', value: 'guardar', primary: true }]
    });
    if (r === 'guardar') { if (await asegurarBiblioteca()) await guardarExcelOferta(uid); }
    else if (r === 'abrir') abrirCarpetaOferta(uid);
    else if (r === 'abrir-gestion') abrirCarpetaOferta(uid, true);
    else if (r === 'trasladar') await ofrecerTraslado(uid, true);
    else if (r === 'no-trasladar') cancelarTraslado(uid);
    else if (r === 'cambiar') await elegirOfertaPara(uid);
    else if (r === 'quitar') {
      const abierto = state.project && state.project.uid === uid;
      const x = abierto ? state.project : S.get(uid);
      const vin = Object.assign({}, x.vinculos);
      delete vin.carpetaOferta;
      x.vinculos = vin;
      ofertaOmitida.add(uid);
      if (abierto) { saveNow(); updateHeader(); } else S.upsert(x);
      toast('El Excel ya no se actualiza en esa carpeta. El que ya estaba ahí se queda.');
      pintarEditorOferta();
    }
  }

  // ---- La carpeta en el Explorador y su copia en Gestión de Proyectos (pedido del usuario, 2026-10-19) ----
  /* El navegador no abre carpetas del computador ni copia o mueve archivos: lo hace QUEMPIN.exe 1.3.10 con
     las direcciones quempin://carpeta y quempin://trasladar (js/oferta.js; Sistema QUEMPIN app/carpetas.py).
     Windows solo las abre desde un clic de la persona, así que se piden en el mismo clic. Al adjudicarse, la
     carpeta se copia a Gestión de Proyectos y el original pasa a «0 OFERTAS ADJUDICADAS» (lo eligió el
     usuario, como lo hacía el equipo a mano). Desde QUEMPIN.exe 1.3.15 (2026-10-28) la carpeta de Gestión trae
     «Formulación», con la copia; el procesador le agrega «Facturas del proyecto», el acceso directo web a su
     carpeta del Centro de Costos (2026-10-29). El
     vínculo sigue en el original, con su Excel al día. */
  const proyectoDe = (uid) => ((state.project && state.project.uid === uid) ? state.project : S.get(uid));
  const SIN_EXE = 'Si no se abre, abre una vez QUEMPIN.exe 1.3.10 o más nuevo (en «Cotizaciones y OC - Documentos») y vuelve a intentarlo.';
  function abrirEnlace(url) {
    const a = document.createElement('a');
    a.href = url;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  /* Sistema QUEMPIN en «Nueva Cotización», con la misma dirección que usa el Portal (QUEMPIN.exe 1.3.8 o más
     nuevo; si ya está abierto, va a esa ventana). */
  function abrirSistemaQuempin() {
    abrirEnlace('quempin://cotizacion');
    toast(`Abriendo Sistema QUEMPIN en «Nueva Cotización». ${SIN_EXE}`, false, 7000);
  }
  /* enGestion: la copia de Gestión de Proyectos, donde sigue la ejecución */
  function abrirCarpetaOferta(uid, enGestion) {
    const p = proyectoDe(uid);
    const v = p && QO().vinculo(p);
    if (!v) return;
    abrirEnlace(QO().enlaceCarpeta(v, !!enGestion));
    toast(`Abriendo «${v.nombre}»${enGestion ? ' de Gestión de Proyectos' : ''} en el Explorador de archivos. ${SIN_EXE}`, false, 7000);
  }
  /* Cambia el vínculo con la carpeta en todos los presupuestos de esa carpeta (sus versiones). */
  function cambiarVinculoCarpeta(nombre, fn) {
    const k = nfcLower(nombre);
    S.all().forEach((x) => {
      const abierto = !!state.project && state.project.uid === x.uid;
      const y = abierto ? state.project : x;
      const v = QO().vinculo(y);
      if (!v || nfcLower(v.nombre) !== k) return;
      y.vinculos = Object.assign({}, y.vinculos, { carpetaOferta: fn(v) });
      if (abierto) saveNow(); else S.upsert(y);
    });
    if (state.project) { updateHeader(); pintarEditorOferta(); if (state.tab === 'seguimiento') pintarHerramientas(); }
    else if ($('#list-body')) refreshList();
  }
  const trasladoOmitido = new Set();   // «Ahora no» al adjudicar (solo esta sesión)
  /* ¿Copiar la carpeta de la oferta a Gestión de Proyectos? Se pregunta al quedar Adjudicada; directo = lo
     pidió la persona (menú, carpeta del encabezado, Seguimiento), y entonces se pregunta aunque antes dijo
     «Ahora no». */
  async function ofrecerTraslado(uid, directo) {
    if (!ofertaActiva()) return;
    const p = proyectoDe(uid);
    const v = p && QO().vinculo(p);
    if (!v) return;
    if (!directo && (QO().copiaEnGestion(v) || trasladoOmitido.has(uid) || QO().trasladoPedido(v) || $('#modal').open)) return;
    // El Excel en su última versión se escribe mientras se decide; y se anota dónde está la carpeta ahora
    if (saveTimer && state.project && state.project.uid === uid) saveNow();
    const eb = await QI().estadoBiblioteca().catch(() => ({}));
    const listo = QO().escribible(v) && eb.permiso === 'granted'
      ? QO().guardar(uid).catch((e) => console.warn('Excel antes de la copia:', e)) : Promise.resolve();
    const desde = eb.permiso === 'granted' ? await QO().rutaActual(v).catch(() => null) : null;
    const r = await ask({
      title: 'Copiar la carpeta a Gestión de Proyectos',
      body: `<p>${p.estado === 'Adjudicada' ? 'La oferta quedó <b>Adjudicada</b>. ' : ''}¿Pasar su carpeta <b>«${esc(v.nombre)}»</b> a <b>Gestión de Proyectos</b>, donde sigue el trabajo de ejecución?</p>
        <ul class="np-lista">
          <li>En «Gestión de Proyectos - Documentos» se crea la carpeta del proyecto con <b>«Formulación»</b>, la copia completa de esta carpeta. En unas horas aparece a su lado <b>«Facturas del proyecto»</b>, el acceso directo a su carpeta de facturas del Centro de Costos. Al lado se pueden crear las demás carpetas que necesite el proyecto.</li>
          <li>Si allá ya hay una carpeta con ese nombre, se le agrega lo que falta sin tocar lo que tiene.</li>
          <li>El original pasa a «Formulación de proyectos › 0 OFERTAS ADJUDICADAS», con el Excel de la formulación, que sigue al día ahí.</li>
          <li>Lo hace QUEMPIN.exe (1.3.16 o más nuevo) en este computador: pregunta otra vez, muestra el avance y al terminar abre la carpeta de Gestión.</li>
        </ul>`,
      buttons: [{ label: 'Ahora no' }, { label: 'Copiar la carpeta', value: 'si', primary: true }]
    });
    if (r !== 'si') {
      trasladoOmitido.add(uid);
      if (!directo) toast('La carpeta sigue donde estaba. Puedes copiarla a Gestión de Proyectos después, desde la carpeta del encabezado o desde Seguimiento.', false, 6000);
      return;
    }
    // En el mismo clic: QUEMPIN.exe, y mientras trabaja el Excel espera (escribir durante la copia la impediría)
    abrirEnlace(QO().enlaceTraslado(v));
    cambiarVinculoCarpeta(v.nombre, (x) => QO().pedirTraslado(x, yo(), desde && desde.length ? desde : x.ruta));
    toast(`Copiando «${v.nombre}» a Gestión de Proyectos: confirma en la ventana de QUEMPIN.exe. ${SIN_EXE}`, false, 9000);
    await listo;
    vigilarTraslado(v.nombre);
  }
  /* ¿Terminó QUEMPIN.exe? 'hecho' cuando el original aparece en Adjudicadas (estaba en otra parte); si ya
     estaba ahí no hay cómo verlo y, pasado un minuto, queda 'pedida'; 'no-se-hizo' a los 3 minutos sin
     cambios; 'esperando' mientras tanto; null sin biblioteca con permiso. */
  async function estadoTraslado(v) {
    const ruta = await QO().rutaActual(v).catch(() => null);
    if (!ruta) return { estado: null };
    const desde = (v.traslado && v.traslado.desde) || v.ruta;
    const t = Date.now() - Date.parse(v.traslado.pedido);
    const igual = (a, b) => a.length === b.length && a.every((n, i) => nfcLower(n) === nfcLower(b[i]));
    if (ruta.length && QO().enAdjudicadas(ruta) && !igual(ruta, desde)) return { estado: 'hecho', ruta };
    if (QO().enAdjudicadas(desde) && t > 60000) return { estado: 'pedida', ruta: ruta.length ? ruta : desde };
    return { estado: t > 180000 ? 'no-se-hizo' : 'esperando', ruta };
  }
  /* Después de pedirlo se revisa cada 3 segundos durante 3 minutos; después lo revisa el aviso del editor. */
  const vigilados = new Set();
  function vigilarTraslado(nombre) {
    const k = nfcLower(nombre);
    if (vigilados.has(k)) return;
    vigilados.add(k);
    let n = 0;
    const revisar = async () => {
      n += 1;
      const x = S.all().find((y) => { const v = QO().vinculo(y); return !!v && nfcLower(v.nombre) === k && QO().trasladoPedido(v); });
      const e = x ? await estadoTraslado(QO().vinculo(x)) : { estado: null };
      if (x && (e.estado === 'hecho' || e.estado === 'pedida')) { vigilados.delete(k); cerrarTraslado(nombre, e.ruta, e.estado === 'hecho'); return; }
      if (!x || n >= 62) { vigilados.delete(k); if (state.project) pintarEditorOferta(); return; }
      setTimeout(revisar, 3000);
    };
    setTimeout(revisar, 3000);
  }
  function cerrarTraslado(nombre, ruta, confirmada) {
    cambiarVinculoCarpeta(nombre, (v) => (QO().trasladoPedido(v) ? QO().conCopiaEnGestion(v, ruta, confirmada) : v));
    if (confirmada) toast(`Listo: «${nombre}» quedó en Gestión de Proyectos, con «Formulación», y el original en 0 OFERTAS ADJUDICADAS.`, false, 7000);
  }
  function cancelarTraslado(uid) {
    const p = proyectoDe(uid);
    const v = p && QO().vinculo(p);
    if (!v) return;
    cambiarVinculoCarpeta(v.nombre, (x) => QO().sinTraslado(x));
    toast('Listo: el Excel vuelve a actualizarse en la carpeta de la oferta.');
  }

  // ---------------------------------------------------------------------------
  //  OPORTUNIDADES DE MERCADO PÚBLICO: «Llevar al Formulador» del tablero (2026-10-16, js/oportunidad.js).
  //  El proyecto nuevo nace con el nombre, el organismo, el ID, la ubicación, el monto y el cierre.
  // ---------------------------------------------------------------------------
  const QOp = () => window.QOportunidad;
  const CLAVE_OP = 'qpn.formulacion.oportunidad';   // solo esta pestaña (sessionStorage)
  function guardarOportunidad(op) {
    state.oportunidad = op;
    try { sessionStorage.setItem(CLAVE_OP, JSON.stringify(op)); } catch (e) { /* sin almacenamiento: queda en memoria */ }
  }
  function oportunidadGuardada(codigo) {
    let op = state.oportunidad;
    if (!op) { try { op = JSON.parse(sessionStorage.getItem(CLAVE_OP) || 'null'); } catch (e) { op = null; } }
    if (!op || op.codigo !== codigo) return null;
    state.oportunidad = op;
    return op;
  }

  /* #/oportunidad/<código>: si la licitación ya tiene proyecto, lo abre; si no, la lista con el aviso y,
     cuando la biblioteca ya tiene permiso, «Nuevo proyecto» abierto. true = se fue a otra ruta. */
  function rutaOportunidad(parte) {
    let codigo = '';
    try { codigo = decodeURIComponent(parte).trim().toUpperCase(); } catch (e) { codigo = ''; }
    if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(codigo)) {
      toast('No se pudo leer la oportunidad de ese enlace. Vuelve a usar «Llevar al Formulador» en el tablero.', true);
      location.replace('#/');
      return true;
    }
    const op = oportunidadGuardada(codigo);
    const porReq = (x) => !!(op && op.req && QH() && QH().reqDe(x) === op.req);
    const ps = S.all().filter((x) => QOp().esDe(x, codigo) || porReq(x))
      .sort((a, b) => (parseInt(b.version, 10) || 0) - (parseInt(a.version, 10) || 0) || String(b.modificado || '').localeCompare(String(a.modificado || '')));
    if (ps.length && new Set(ps.map((x) => x.codigo)).size === 1) {
      toast(`La licitación ${codigo} ya está en el Formulador: se abrió ${ps[0].codigo} v${ps[0].version}.`);
      location.replace(`#/p/${ps[0].uid}/${destinoDe(ps[0])}`);
      return true;
    }
    state.project = null;
    state.list.q = !ps.length ? '' : ps.some((x) => QOp().esDe(x, codigo)) ? codigo : op.req;
    state.avisoLista = { tipo: 'oportunidad', clave: codigo, n: ps.length, op };
    renderList();
    if (!ps.length && op && !op.ofrecida) { op.ofrecida = true; ofrecerOportunidad(); }
    return false;
  }

  /* Abre «Nuevo proyecto» sin esperar otro clic solo si el formulario de carpetas se puede mostrar ya:
     pedir permiso a la biblioteca exige un clic, y sin biblioteca el proyecto se crearía sin preguntar.
     En esos casos queda el botón del aviso. */
  async function ofrecerOportunidad() {
    let listo = false;
    if (ofertaActiva() && QI() && QI().disponible()) {
      const e = await QI().estado().catch(() => ({}));
      listo = !!(e.conectada && e.permiso === 'granted' && e.biblioteca);
    }
    if (listo && location.hash.startsWith('#/oportunidad/') && !$('#modal').open) doAct('nuevo-op', {});
  }

  function avisoOportunidad(a) {
    const op = a.op;
    const verTodos = '<button type="button" class="btn btn-ghost btn-sm" data-act="limpiar-filtros">Ver todos</button>';
    if (a.n > 1) return `<div class="nota" role="status"><span>Llegaste desde Oportunidades: hay ${a.n} proyectos de la licitación <b>${esc(a.clave)}</b>. Elige cuál abrir.</span><span class="actions">${verTodos}</span></div>`;
    if (!op) return `<div class="nota" role="status"><span>Llegaste desde Oportunidades con la licitación <b>${esc(a.clave)}</b>, pero sus datos ya no están en esta pestaña. Vuelve a usar «Llevar al Formulador» en el tablero.</span><span class="actions">${verTodos}</span></div>`;
    const c = QOp().campos(op);
    const moneda = monedaDe({ parametros: S.getConfig().parametros });
    const cerro = op.cierre && new Date(op.cierre) < new Date();
    const datos = [
      ['Título', c.titulo], ['Cliente', c.cliente], ['Categoría', c.categoria], [op.compraAgil ? 'ID de la compra ágil' : 'ID de licitación', c.idLicitacion], ['Ubicación', c.ubicacion],
      ['Presupuesto', !c.presupuesto ? 'no publicado' : moneda !== 'CLP' ? `no se lleva: los proyectos nuevos son en ${MONEDAS[moneda].corto}` : `${dinero(c.presupuesto, 'CLP')} con IVA`],
      ['Cierre', op.cierre ? QOp().fechaHora(op.cierre) + (cerro ? ' (ya cerró)' : '') : ''],
      ['Planilla de Ingreso', op.req ? `N° ${op.req}: sus datos mandan` : '']
    ].filter((x) => x[1]);
    return `<div class="nota nota-op" role="status">
      <span><strong>Desde Oportunidades de Mercado Público${op.compraAgil ? ' (compra ágil)' : ''}.</strong> El proyecto nuevo nace con estos datos; la descripción lleva el alcance, el cierre, la visita y la duración.
        <dl class="op-datos">${datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></span>
      <span class="actions"><button type="button" class="btn btn-primario btn-sm" data-act="nuevo-op">${ICON.plus}Crear el proyecto</button>${verTodos}</span></div>`;
  }

  /* Opciones del formulario de carpetas: la del N° de la planilla elegida o, sin N°, «Nueva carpeta»
     con el nombre de la licitación */
  function opcionesOportunidad(op) {
    return {
      titulo: 'Nuevo proyecto desde Mercado Público',
      texto: `Elige la carpeta de la oferta de <b>${esc(op.codigo)}</b>, o créala aquí${op.req ? '' : ': «Nueva carpeta» ya trae el nombre de la licitación (agrégale el N° de requerimiento si ya está en la planilla)'}. El proyecto toma de Mercado Público el título, el cliente, el ID de licitación, la ubicación, el presupuesto y el cierre.`,
      porNumero: op.req || '', nueva: op.req ? '' : QOp().nombreCarpeta(op), confirmar: 'Crear proyecto'
    };
  }
  const textoDesdeOportunidad = (hechos) => (hechos.length ? `Desde Mercado Público: ${hechos.join(', ')}.` : 'Los datos ya venían de la Planilla de Ingreso.');

  /* «Crear el proyecto» del aviso: el mismo camino que «Nuevo proyecto», y después los datos de la
     oportunidad en lo que la planilla y la carpeta dejaron vacío */
  async function nuevoDesdeOportunidad() {
    const op = state.oportunidad;
    if (!op) { toast('Los datos de la oportunidad ya no están en esta pestaña. Vuelve a usar «Llevar al Formulador» en el tablero.', true); return; }
    if (!(await exigirCarpeta())) return;
    await crearProyectoLocal({
      op, encabezado: 'Nuevo proyecto desde Mercado Público', numero: op.req || '', nombre: op.req ? '' : QOp().nombreCarpeta(op),
      texto: `El proyecto toma de Mercado Público el título, el cliente, el ID de licitación <b>${esc(op.codigo)}</b>, la ubicación, el presupuesto y el cierre. El N° de requerimiento y el nombre forman su código, «N°. Nombre», igual al nombre de la carpeta de la oferta${op.req ? '' : ' (agrégale el N° si la licitación ya está en la planilla)'}.`
    });
  }

  // ---- Tema claro / oscuro (botón igual al de las demás herramientas QUEMPIN) ------------
  const themeBtn = $('#themeToggle');
  function isDarkNow() {
    const t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' || (t !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function syncThemeBtn() {
    const t = isDarkNow() ? 'Modo claro' : 'Modo oscuro';
    themeBtn.innerHTML = `${isDarkNow() ? ICON.sol : ICON.luna}<span class="hb-t">${t}</span>`;
    themeBtn.setAttribute('aria-label', t);
  }
  function toggleTheme() {
    const next = isDarkNow() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('quempin_fp_theme', next); } catch (e) { /* sin almacenamiento */ }
    syncThemeBtn();
  }
  syncThemeBtn();
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', syncThemeBtn);
  }

  // Usuario: se pinta al abrir y cada vez que cambia, aquí, en el Portal QUEMPIN o en otra pestaña.
  // La lista (Mis proyectos, Pendientes) se vuelve a armar; un proyecto abierto no cambia.
  pintarUsuario();
  if (QU()) QU().alCambiar(() => {
    pintarUsuario();
    if (!state.project && $('#list-body, #app .hub-grid')) renderList();
  });

  // Arranque: los proyectos se comparten por la carpeta de OneDrive si este navegador lo activó,
  // y el Excel de cada uno se mantiene al día en la carpeta de su oferta.
  if (QC()) { QC().iniciar(); QC().alAbrir(() => (state.project ? state.project.uid : null)); }
  if (QO()) QO().iniciar();
  route();
  // N° provisorios: al abrir y cada minuto (además de cada vuelta de la carpeta compartida)
  setTimeout(() => reconciliarProvisorios(true), 1500);
  setInterval(() => { if (document.visibilityState === 'visible') reconciliarProvisorios(); }, 60000);
})();
