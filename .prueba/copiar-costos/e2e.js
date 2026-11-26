// Prueba de «Copiar costos a otro proyecto» (pedido del usuario, 2026-11-26): se seleccionan filas de
// costo, «Copiar» (o Ctrl+C) y en otro proyecto «Pegar N copiadas» (o Ctrl+V). Por omisión cada fila va
// a la partida que se llama igual que la de origen; las que no calzan quedan sin partida.
// Datos FICTICIOS: el proyecto de ejemplo del repo (A) y una copia con otros uid y una partida renombrada (B).
// Uso: servir el repo en http://127.0.0.1:8799 y correr  node .prueba/copiar-costos/e2e.js
'use strict';
const path = require('path');
const fs = require('fs');
const PW = process.env.PW || path.join(process.env.LOCALAPPDATA || '', 'quempin-pruebas');
const { chromium } = require(path.join(PW, 'node_modules', 'playwright-core'));

const BASE = process.env.BASE || 'http://127.0.0.1:8799/index.html';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const EJ = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'ejemplos', 'QPN-EJEMPLO_medidores-gn.json'), 'utf8'));
// B: mismas partidas con otros uid; la de 1 1/2" se llama distinto (no calza por nombre)
const B = JSON.parse(JSON.stringify(EJ));
B.uid = 'proyectob001'; B.codigo = 'QPN-OTRO'; B.titulo = 'Otro proyecto de prueba';
B.partidas = EJ.partidas.map((pt, i) => Object.assign({}, pt, { uid: 'ptb00000000' + i }));
B.partidas[2].descripcion = 'Partida con otro nombre';
B.materiales = []; B.equipos = []; B.manoObra = []; B.otros = [];
const KEY = 'qpn.formulacion.proyectos.v1';
const CLAVE = 'quempin_fp_costos_copiados';
const M = EJ.materiales; // M1 → P1 (2"), M2 → P3 (1 1/2"), M3 → P2 (1")
const results = [];
const errores = [];
const check = (n, c, x) => results.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== undefined && !c ? ' → ' + JSON.stringify(x).slice(0, 300) : ''}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'es-CL' });
  await ctx.addInitScript(([ej, b, key]) => {
    if (sessionStorage.getItem('sembrado')) return;
    sessionStorage.setItem('sembrado', '1');
    localStorage.setItem('quempin_formulador_unlocked', '1');
    localStorage.setItem(key, JSON.stringify({ schema: 'quempin-formulacion/v1', proyectos: [ej, b] }));
  }, [EJ, B, KEY]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push('consola: ' + m.text()); });
  const proyecto = (u) => page.evaluate(([k, u]) => JSON.parse(localStorage.getItem(k)).proyectos.find((p) => p.uid === u), [KEY, u]);
  const copiados = () => page.evaluate((c) => JSON.parse(localStorage.getItem(c) || 'null'), CLAVE);
  const sinFoco = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
  try {
    // 1. En A: seleccionar M1 y M2, «Copiar»
    await page.goto(`${BASE}#/p/${EJ.uid}/materiales`);
    await page.waitForSelector('#tab-body input[data-sel="materiales"]');
    check('sin nada copiado no hay botón «Pegar»', !(await page.$('[data-act="pegar-copiados"]')));
    await page.click(`input[data-sel="materiales"][data-uid="${M[0].uid}"]`);
    await page.click(`input[data-sel="materiales"][data-uid="${M[1].uid}"]`);
    check('la barra de selección ofrece «Copiar»', await page.isVisible('#sel-barra [data-act="copiar-sel"]'));
    await page.screenshot({ path: path.join(SHOTS, 'barra-copiar.png') });
    await page.click('#sel-barra [data-act="copiar-sel"]');
    await wait(300);
    let c = await copiados();
    check('quedan copiadas 2 filas de materiales', c && c.list === 'materiales' && c.filas.length === 2, c);
    check('cada fila lleva el nombre de su partida', c && c.filas[0]._partidas[0] === EJ.partidas[0].descripcion, c && c.filas[0]);
    check('avisa que se copiaron', /Copiadas 2 filas/.test(await page.textContent('#toast')), await page.textContent('#toast'));

    // 2. En B (pestaña Equipos): el botón dice qué hay; lleva a Materiales y pega por nombre de partida
    await page.goto(`${BASE}#/p/${B.uid}/equipos`);
    await page.waitForSelector('[data-act="pegar-copiados"]');
    const txt = await page.textContent('[data-act="pegar-copiados"]');
    check('en otra pestaña el botón dice «Pegar 2 copiadas (materiales)»', /Pegar 2 copiadas \(materiales\)/.test(txt), txt);
    await page.click('[data-act="pegar-copiados"]');
    await page.waitForSelector('#modal[open]');
    check('el diálogo dice de dónde vienen', (await page.textContent('#modal .modal-body')).includes('QPN-EJEMPLO'));
    check('por omisión: la partida que se llama igual (1 de 2 calzan)', /1 de 2 calzan/.test(await page.$eval('#pc-partida', (s) => s.selectedOptions[0].textContent)), await page.$eval('#pc-partida', (s) => s.selectedOptions[0].textContent));
    await page.screenshot({ path: path.join(SHOTS, 'dialogo-pegar.png') });
    await page.click('#modal .modal-foot .btn-primario');
    await wait(800);
    check('lleva a la pestaña Materiales', /\/materiales$/.test(page.url()), page.url());
    let b = await proyecto(B.uid);
    check('B tiene las 2 filas pegadas', b.materiales.length === 2, b.materiales.length);
    const f1 = b.materiales.find((x) => x.descripcion === M[0].descripcion);
    const f2 = b.materiales.find((x) => x.descripcion === M[1].descripcion);
    check('M1 va a la partida de B con el mismo nombre', f1 && f1.partida === B.partidas[0].uid, f1);
    check('M2 queda sin partida (su partida no calza)', f2 && f2.partida === '', f2);
    check('conservan cantidad y costo, con uid nuevo', f1 && f1.cantidad === M[0].cantidad && f1.costoUnitario === M[0].costoUnitario && f1.uid !== M[0].uid && !('_partidas' in f1), f1);
    check('el aviso dice cuántas quedan sin partida', /1 sin partida/.test(await page.textContent('#toast')), await page.textContent('#toast'));
    check('A no cambia', (await proyecto(EJ.uid)).materiales.length === 3);

    // 3. Ctrl+Z deshace el pegado
    await sinFoco();
    await page.keyboard.press('Control+z');
    await wait(700);
    check('Ctrl+Z quita lo pegado', (await proyecto(B.uid)).materiales.length === 0);

    // 4. Ctrl+V pega otra vez; eligiendo una partida, todas van a ella
    await sinFoco();
    await page.keyboard.press('Control+v');
    await page.waitForSelector('#modal[open]');
    await page.selectOption('#pc-partida', B.partidas[1].uid);
    await page.click('#modal .modal-foot .btn-primario');
    await wait(800);
    b = await proyecto(B.uid);
    check('Ctrl+V pega; con una partida elegida, todas van a ella', b.materiales.length === 2 && b.materiales.every((x) => x.partida === B.partidas[1].uid), b.materiales.map((x) => x.partida));

    // 5. Ctrl+V dentro de un campo de texto no abre el diálogo
    await page.click(`#tab-body [data-list="materiales"][data-k="descripcion"]`);
    await page.keyboard.press('Control+v');
    await wait(300);
    check('Ctrl+V en un campo no abre el diálogo', !(await page.$eval('#modal', (d) => d.open)));

    // 6. «Olvidar lo copiado»
    await page.click('[data-act="pegar-copiados"]');
    await page.waitForSelector('#modal[open]');
    await page.click('#modal .modal-foot .btn.izq');
    await wait(500);
    check('«Olvidar lo copiado» lo borra y quita el botón', !(await copiados()) && !(await page.$('[data-act="pegar-copiados"]')));

    // 7. Desde el menú ⋯ de una fila y con Ctrl+C en mano de obra
    await page.goto(`${BASE}#/p/${EJ.uid}/manoObra`);
    await page.waitForSelector('#tab-body input[data-sel="manoObra"]');
    const H = EJ.manoObra;
    await page.click(`[data-menu="fila"][data-uid="${H[0].uid}"]`);
    await page.waitForSelector('#pop .pop-item');
    await page.locator('#pop .pop-item', { hasText: 'Copiar para otro proyecto' }).click();
    await wait(300);
    c = await copiados();
    check('el menú ⋯ copia una fila', c && c.list === 'manoObra' && c.filas.length === 1 && c.filas[0].n3p === H[0].n3p, c);
    await page.click(`input[data-sel="manoObra"][data-uid="${H[1].uid}"]`);
    await page.click(`input[data-sel="manoObra"][data-uid="${H[2].uid}"]`);
    await page.keyboard.press('Control+c');
    await wait(300);
    c = await copiados();
    check('Ctrl+C con filas seleccionadas las copia', c && c.filas.length === 2, c && c.filas.length);
    await page.goto(`${BASE}#/p/${B.uid}/manoObra`);
    await page.waitForSelector('[data-act="pegar-copiados"]');
    await page.click('[data-act="pegar-copiados"]');
    await page.waitForSelector('#modal[open]');
    await page.click('#modal .modal-foot .btn-primario');
    await wait(800);
    b = await proyecto(B.uid);
    check('mano de obra se pega con personas y días', b.manoObra.length === 2 && b.manoObra.every((x) => typeof x.n1p === 'number'), b.manoObra);
    check('sin desplazamiento horizontal en la barra', await page.$eval('.tbl-toolbar', (t) => t.scrollWidth <= t.clientWidth + 1));
  } catch (e) {
    check('sin excepciones en la prueba', false, String(e && e.stack || e));
  }
  check('sin errores de la página', errores.length === 0, errores);
  await browser.close();
  console.log(results.join('\n'));
  const fallas = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - fallas}/${results.length} OK`);
  process.exit(fallas ? 1 : 0);
})();
