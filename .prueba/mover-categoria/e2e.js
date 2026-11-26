// Prueba de «Mover a otra categoría» (pedido del usuario, 2026-11-26): el menú ⋯ de una fila de costo
// la pasa a Materiales, Equipos, Mano de obra u Otros; la barra de selección mueve varias a la vez.
// Mano de obra → otra: su costo por unidad de partida queda como costo unitario. Otra → mano de obra:
// pide confirmar (el costo unitario no pasa). Ctrl+Z lo deshace.
// Datos FICTICIOS (el proyecto de ejemplo del repo).
// Uso: servir el repo en http://127.0.0.1:8799 y correr  node .prueba/mover-categoria/e2e.js
'use strict';
const path = require('path');
const fs = require('fs');
const PW = process.env.PW || path.join(process.env.LOCALAPPDATA || '', 'quempin-pruebas');
const { chromium } = require(path.join(PW, 'node_modules', 'playwright-core'));

const BASE = process.env.BASE || 'http://127.0.0.1:8799/index.html';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const EJ = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'ejemplos', 'QPN-EJEMPLO_medidores-gn.json'), 'utf8'));
const KEY = 'qpn.formulacion.proyectos.v1';
const UID = EJ.uid;
const M1 = EJ.materiales[0];
const H1 = EJ.manoObra[0];
const results = [];
const errores = [];
const check = (n, c, x) => results.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== undefined && !c ? ' → ' + JSON.stringify(x).slice(0, 300) : ''}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'es-CL' });
  await ctx.addInitScript(([ej, key]) => {
    if (sessionStorage.getItem('sembrado')) return;
    sessionStorage.setItem('sembrado', '1');
    localStorage.setItem('quempin_formulador_unlocked', '1');
    localStorage.setItem(key, JSON.stringify({ schema: 'quempin-formulacion/v1', proyectos: [ej] }));
  }, [EJ, KEY]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push('consola: ' + m.text()); });
  const guardado = () => page.evaluate(([k, u]) => JSON.parse(localStorage.getItem(k)).proyectos.find((p) => p.uid === u), [KEY, UID]);
  const opcion = (txt) => page.locator('#pop .pop-item', { has: page.locator('.pi-title', { hasText: new RegExp(`^${txt}$`) }) });
  const filas = () => page.$$eval('#tab-body tr[data-row]', (t) => t.length);
  try {
    // 1. Material → Equipos, desde el menú ⋯
    await page.goto(`${BASE}#/p/${UID}/materiales`);
    await page.waitForSelector(`[data-menu="fila"][data-uid="${M1.uid}"]`);
    await page.click(`[data-menu="fila"][data-uid="${M1.uid}"]`);
    await page.waitForSelector('#pop .pop-item');
    const titulos = await page.$$eval('#pop .pi-title', (t) => t.map((x) => x.textContent));
    check('el menú ofrece las otras 3 categorías', ['Equipos', 'Mano de obra', 'Otros'].every((t) => titulos.includes(t)) && !titulos.includes('Materiales'), titulos);
    check('el menú tiene el encabezado «Mover a otra categoría»', (await page.textContent('#pop')).includes('Mover a otra categoría'));
    await page.screenshot({ path: path.join(SHOTS, 'menu-fila.png') });
    await opcion('Equipos').click();
    await wait(700);
    let g = await guardado();
    check('el material sale de Materiales', !g.materiales.some((x) => x.uid === M1.uid) && g.materiales.length === EJ.materiales.length - 1);
    const e = g.equipos.find((x) => x.uid === M1.uid);
    check('llega a Equipos con todos sus datos', e && e.descripcion === M1.descripcion && e.cantidad === M1.cantidad && e.costoUnitario === M1.costoUnitario && e.partida === M1.partida, e);
    check('avisa con un mensaje', /Movida a Equipos/.test(await page.textContent('#toast')), await page.textContent('#toast'));

    // 2. Ctrl+Z lo deshace
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await wait(700);
    g = await guardado();
    check('Ctrl+Z lo devuelve a Materiales', g.materiales.some((x) => x.uid === M1.uid) && !g.equipos.some((x) => x.uid === M1.uid));

    // 3. Mano de obra → Otros: su costo pasa como costo unitario (2 personas × 2 días × $75.000 = $300.000)
    await page.goto(`${BASE}#/p/${UID}/manoObra`);
    await page.waitForSelector(`[data-menu="fila"][data-uid="${H1.uid}"]`);
    const antes = await page.evaluate(([k, u]) => JSON.parse(localStorage.getItem(k)).proyectos.find((p) => p.uid === u), [KEY, UID]);
    await page.click(`[data-menu="fila"][data-uid="${H1.uid}"]`);
    await page.waitForSelector('#pop .pop-item');
    await opcion('Otros').click();
    await wait(700);
    g = await guardado();
    const o = g.otros.find((x) => x.uid === H1.uid);
    check('la tarea llega a Otros con su costo como costo unitario', o && o.costoUnitario === 300000 && o.cantidad === 1 && o.unidad === 'Un.' && !('n3p' in o), o);
    check('sale de Mano de obra', !g.manoObra.some((x) => x.uid === H1.uid));
    check('antes estaba en Mano de obra', antes.manoObra.some((x) => x.uid === H1.uid));

    // 4. Otros → Mano de obra: pide confirmar; Cancelar no mueve
    await page.goto(`${BASE}#/p/${UID}/otros`);
    await page.waitForSelector(`[data-menu="fila"][data-uid="${H1.uid}"]`);
    await page.click(`[data-menu="fila"][data-uid="${H1.uid}"]`);
    await page.waitForSelector('#pop .pop-item');
    await opcion('Mano de obra').click();
    await page.waitForSelector('#modal[open]');
    check('a Mano de obra pide confirmar', /Mover a Mano de obra/.test(await page.textContent('#modal h2')));
    await page.click('#modal .modal-foot .btn.izq');
    await wait(400);
    g = await guardado();
    check('Cancelar no mueve nada', g.otros.some((x) => x.uid === H1.uid));
    await page.click(`[data-menu="fila"][data-uid="${H1.uid}"]`);
    await page.waitForSelector('#pop .pop-item');
    await opcion('Mano de obra').click();
    await page.waitForSelector('#modal[open]');
    await page.click('#modal .modal-foot .btn:not(.izq)');
    await wait(700);
    g = await guardado();
    const h = g.manoObra.find((x) => x.uid === H1.uid);
    check('confirmado, llega a Mano de obra con personas y días en 0', h && h.descripcion === H1.descripcion && h.n1p === 0 && h.n3d === 0 && !('costoUnitario' in h), h);

    // 5. Varias a la vez desde la barra de selección: 2 de Otros → Materiales
    await page.goto(`${BASE}#/p/${UID}/otros`);
    await page.waitForSelector('#tab-body input[data-sel="otros"]');
    const n0 = await filas();
    const cas = await page.$$('#tab-body input[data-sel="otros"]');
    await cas[0].click(); await cas[1].click();
    check('la barra ofrece «Mover a…»', await page.isVisible('#sel-barra [data-menu="mover-sel"]'));
    await page.click('#sel-barra [data-menu="mover-sel"]');
    await page.waitForSelector('#pop .pop-item');
    await page.screenshot({ path: path.join(SHOTS, 'menu-seleccion.png') });
    await opcion('Materiales').click();
    await wait(700);
    check('las 2 filas salen de Otros', (await filas()) === n0 - 2, await filas());
    g = await guardado();
    check('y llegan a Materiales', g.materiales.length === EJ.materiales.length + 2, g.materiales.length);
    check('la barra de selección se va', !(await page.isVisible('#sel-barra')));
    check('avisa «2 filas movidas»', /2 filas movidas a Materiales/.test(await page.textContent('#toast')), await page.textContent('#toast'));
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
