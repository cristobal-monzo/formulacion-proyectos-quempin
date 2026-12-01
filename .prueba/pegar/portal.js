// La cotización del carrito del Cotizador Histórico que trae el Portal (2026-10-30): el mensaje
// 'quempin-costos-cotizacion' abre un solo diálogo con las filas y la categoría de cada una, solo si es el
// proyecto abierto y sin otro diálogo encima. Cada fila va a la tabla de su categoría. Proyecto de ejemplo, datos de mentira.
// Uso: servir el repo en http://127.0.0.1:8798 y  node .prueba/pegar/portal.js
'use strict';
const path = require('path');
const R = require(path.join(__dirname, '..', 'ux', 'recorrido.js'));
const { BASE, wait, foto, texto, hay, contexto, chromium, errores } = R;

const results = [];
const check = (n, c, x) => { results.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== undefined && !c ? ' → ' + JSON.stringify(x).slice(0, 300) : ''}`); };

// Lo que arma el Portal con las líneas del carrito, ya con la categoría de cada una
const FILAS = [
  { descripcion: 'Codo de cobre 1/2" (ficticio)', unidad: 'Un.', cantidad: 10, costoUnitario: 1190, lista: 'materiales' },
  { descripcion: 'Taladro <b>percutor</b> (ficticio)', unidad: 'Un.', cantidad: 1, costoUnitario: 9000, lista: 'equipos' },
  { descripcion: 'Flete (ficticio)', unidad: 'gl', cantidad: 2, costoUnitario: 8500, lista: 'otros' }
];
const ORIGEN = 'Costos del Cotizador Histórico: lo que QUEMPIN pagó, actualizado por UF (la del 26-10-2026).';

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const { page } = await contexto(browser, { width: 1366, height: 900 });
  const mandar = (m) => page.evaluate((m) => window.postMessage(Object.assign({ tipo: 'quempin-costos-cotizacion' }, m), location.origin), m);
  const abierto = () => page.evaluate(() => document.getElementById('modal').open);
  const cats = () => page.$$eval('#modal .ct-cat', (s) => s.map((x) => x.value));
  const proyecto = (uid) => page.evaluate((uid) => { const p = window.QStore.get(uid); return { mat: p.materiales.length, eq: p.equipos.length, otros: p.otros.length, partidas: p.partidas.map((x) => ({ uid: x.uid, base: !!x.base })) }; }, uid);
  try {
    await page.goto(BASE + '#/');
    await page.waitForSelector('[data-act="ejemplo"]');
    await page.click('[data-act="ejemplo"]');
    await page.waitForSelector('#tab-body');
    await wait(800);
    const uid = await page.evaluate(() => location.hash.split('/')[2]);
    const antes = await proyecto(uid);
    await page.goto(`${BASE}#/p/${uid}/materiales`);
    await page.waitForSelector('[data-act="pegar-filas"][data-list="materiales"]');

    // De otro proyecto, sin filas o con filas que no sirven: no se abre nada
    await mandar({ proyecto: 'otro-uid', filas: FILAS, origen: ORIGEN });
    await mandar({ proyecto: uid, filas: [], origen: ORIGEN });
    await mandar({ proyecto: uid, filas: 'texto', origen: ORIGEN });
    await mandar({ proyecto: uid, filas: [{ descripcion: '   ', costoUnitario: 5 }], origen: ORIGEN });
    await wait(300);
    check('otro proyecto o sin filas: no abre nada', !(await abierto()));

    await mandar({ proyecto: uid, filas: FILAS, origen: ORIGEN });
    await page.waitForSelector('#modal[open] .ct-cat');
    check('un solo diálogo, con su título', /Agregar 3 costos al proyecto/.test(await texto(page, '#modal h2')));
    check('dice de dónde vienen', (await texto(page, '#modal .pg-origen')).startsWith(ORIGEN), await texto(page, '#modal .pg-origen'));
    check('cada fila con su categoría', JSON.stringify(await cats()) === JSON.stringify(['materiales', 'equipos', 'otros']), await cats());
    check('el foco queda en la partida', await page.evaluate(() => document.activeElement && document.activeElement.id === 'ct-partida'));
    check('propone la primera partida que se cotiza, no la base', (await page.$eval('#ct-partida', (s) => s.value)) === (antes.partidas.find((x) => !x.base) || {}).uid);
    check('la descripción va escapada', !(await hay(page, '#modal .pg-tabla b')) && /<b>percutor<\/b>/.test(await texto(page, '#modal .pg-tabla')));
    check('el botón dice cuántas', /Agregar 3 filas/.test(await texto(page, '#modal .modal-foot .btn-primario')));
    // Con el diálogo abierto, otro mensaje no lo reemplaza
    await mandar({ proyecto: uid, filas: FILAS.slice(0, 1), origen: ORIGEN });
    await wait(300);
    check('con un diálogo abierto, otro mensaje no lo reemplaza', (await cats()).length === 3);
    await foto(page, 'costos-desde-portal');

    // La categoría se cambia aquí, fila por fila
    await page.selectOption('#modal tbody tr:nth-child(3) .ct-cat', 'equipos');
    await page.selectOption('#ct-partida', antes.partidas[1].uid);
    await page.click('#modal .modal-foot .btn-primario');
    await wait(700);
    const d = await proyecto(uid);
    check('a cada tabla lo suyo', d.mat === antes.mat + 1 && d.eq === antes.eq + 2 && d.otros === antes.otros, d);
    const nuevas = await page.evaluate((uid) => { const p = window.QStore.get(uid); return { m: p.materiales.slice(-1)[0], e: p.equipos.slice(-2) }; }, uid);
    check('con su partida, cantidad, unidad y costo neto',
      /Codo/.test(nuevas.m.descripcion) && nuevas.m.cantidad === 10 && nuevas.m.costoUnitario === 1190 && nuevas.m.unidad === 'Un.' && nuevas.m.partida === antes.partidas[1].uid
        && nuevas.e[0].costoUnitario === 9000 && nuevas.e[1].costoUnitario === 8500 && nuevas.e[1].unidad === 'gl' && nuevas.e.every((x) => x.partida === antes.partidas[1].uid), nuevas);
    check('sigue en la primera tabla que recibió algo', (await page.evaluate(() => location.hash)).endsWith('/materiales'));
    check('la fila nueva se ve', await hay(page, `#tab-body tr[data-row="${nuevas.m.uid}"]`));
    check('el aviso dice cuántas fueron a cada tabla', /3 filas agregadas: 1 en materiales, 2 en equipos/.test(await texto(page, '#toast')), await texto(page, '#toast'));

    // Se deshace de una vez: fue un solo paso
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await wait(500);
    const sinNada = await proyecto(uid);
    check('Ctrl+Z las quita todas', sinNada.mat === antes.mat && sinNada.eq === antes.eq, sinNada);

    // Sin nada en la tabla abierta: va a la primera que recibe algo, y ahí sigue el Deshacer
    await mandar({ proyecto: uid, filas: FILAS.slice(1, 2), origen: ORIGEN });
    await page.waitForSelector('#modal[open] .ct-cat');
    await page.click('#modal .modal-foot .btn-primario');
    await page.waitForSelector('[data-act="pegar-filas"][data-list="equipos"]');
    check('abre la tabla que recibió la fila', (await page.evaluate(() => location.hash)).endsWith('/equipos'));
    check('el aviso nombra esa tabla', /1 fila agregada a equipos/.test(await texto(page, '#toast')), await texto(page, '#toast'));
    await page.keyboard.press('Control+z');
    await wait(500);
    check('Ctrl+Z la quita aunque se haya cambiado de tabla', (await proyecto(uid)).eq === antes.eq);

    // Cancelar no agrega nada
    await mandar({ proyecto: uid, filas: FILAS, origen: ORIGEN });
    await page.waitForSelector('#modal[open] .ct-cat');
    await page.click('#modal .modal-foot .btn:not(.btn-primario)');
    await wait(300);
    const fin = await proyecto(uid);
    check('cancelar no agrega nada', fin.mat === antes.mat && fin.eq === antes.eq && fin.otros === antes.otros, fin);
    check('«Pegar desde Excel» sigue', await hay(page, '[data-act="pegar-filas"]'));
    await page.click('[data-act="pegar-filas"]');
    await page.waitForSelector('#modal[open] #pg-texto');
    check('«Pegar desde Excel» abre vacío', (await page.$eval('#pg-texto', (t) => t.value)) === '');
    await page.click('#modal .modal-foot .btn:not(.btn-primario)');
  } catch (e) {
    check('sin excepción', false, String(e && e.stack || e));
  } finally {
    check('sin errores de JavaScript', !errores.length, errores);
    await browser.close();
    results.forEach((r) => console.log(r));
    const fallas = results.filter((r) => r.startsWith('FAIL')).length;
    console.log(`\n${results.length - fallas}/${results.length} OK`);
    process.exit(fallas ? 1 : 0);
  }
})();
