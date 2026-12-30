// Prueba: dentro del Portal, la lista muestra los proyectos del año elegido en su cabecera (2026-12-30).
// Datos FICTICIOS (el proyecto de ejemplo del repo) y un Portal de mentira que contiene al Formulador.
// Uso: servir el repo en http://127.0.0.1:8799 y correr  node .prueba/anio/e2e.js
'use strict';
const path = require('path');
const fs = require('fs');
const PW = process.env.PW || path.join(process.env.LOCALAPPDATA || '', 'quempin-pruebas');
const { chromium } = require(path.join(PW, 'node_modules', 'playwright-core'));
const BASE = process.env.BASE || 'http://127.0.0.1:8799/index.html';
const EJ = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'ejemplos', 'QPN-EJEMPLO_medidores-gn.json'), 'utf8'));
const results = [], errores = [];
const check = (n, c, x) => results.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== undefined && !c ? ' → ' + JSON.stringify(x).slice(0, 300) : ''}`);
const proyecto = (uid, creado, req) => Object.assign(JSON.parse(JSON.stringify(EJ)), { uid, codigo: uid, creado, fecha: creado.slice(0, 10) },
  req ? { vinculos: { requerimiento: { numero: req } } } : {});
const PS = [proyecto('de2025', '2025-05-10T12:00:00'), proyecto('de2026', '2026-05-10T12:00:00'), proyecto('conN27', '2026-12-20T12:00:00', 27001)];
const PORTAL = `<!DOCTYPE html><meta charset="utf-8"><button id="btnAnio"></button><iframe id="m" src="${BASE}#/" width="1300" height="800"></iframe><script>
let elegidos = [2026]; function anVista() { return elegidos; }
function anElegir(a) { elegidos = a; document.getElementById('m').contentWindow.QuempinAnio.cambiar(a); }</script>`;

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'es-CL' });
  await ctx.addInitScript((ps) => {
    localStorage.setItem('quempin_formulador_unlocked', '1');
    localStorage.setItem('qpn.formulacion.proyectos.v1', JSON.stringify({ schema: 'quempin-formulacion/v1', proyectos: ps }));
  }, PS);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  try {
    await page.route('**/portal-de-prueba.html', (r) => r.fulfill({ contentType: 'text/html', body: PORTAL }));
    await page.goto(new URL('/portal-de-prueba.html', BASE).href);
    const f = page.frameLocator('#m');
    const filas = () => f.locator('#list-body tr[data-open]').evaluateAll((trs) => trs.map((t) => t.dataset.open).sort());
    const nota = async () => (await f.locator('#quempinAnioNota').count()) ? f.locator('#quempinAnioNota').innerText() : '';
    await f.locator('#list-body tr').first().waitFor();
    check('solo los proyectos del año', JSON.stringify(await filas()) === '["de2026"]', await filas());
    check('la línea dice lo que queda fuera', /1 proyecto de 2027, 1 de 2025 no se ven por el año elegido/.test(await nota()), await nota());
    check('el pie cuenta los del año', /1 de 1 proyecto/.test(await f.locator('#list-foot').innerText()), await f.locator('#list-foot').innerText());
    await page.evaluate(() => anElegir([2027]));
    check('un N° 27001 es de 2027 aunque se creó en 2026', JSON.stringify(await filas()) === '["conN27"]', await filas());
    await page.evaluate(() => anElegir([2028]));
    check('un año sin proyectos deja la lista vacía, no la bienvenida', (await filas()).length === 0 && await f.locator('#list-kpis').count() === 1);
    await f.locator('#quempinAnioNota button').click();
    check('«Ver todos los años» los muestra', (await filas()).length === 3 && (await nota()) === '', await filas());
    await page.goto(BASE + '#/');
    await page.waitForSelector('#list-body tr[data-open]');
    check('fuera del Portal no se filtra', await page.locator('#list-body tr[data-open]').count() === 3 && await page.locator('#quempinAnioNota').count() === 0);
  } catch (e) { check('sin excepciones en la prueba', false, String(e && e.stack || e)); }
  check('sin errores de la página', errores.length === 0, errores);
  await browser.close();
  const malas = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(results.join('\n'));
  console.log(`${results.length - malas}/${results.length} OK`);
  process.exit(malas ? 1 : 0);
})();
