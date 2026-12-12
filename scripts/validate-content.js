#!/usr/bin/env node
/*
 * Kontrola obsahu před nasazením.
 *
 * Netlify spustí tento skript při každém publikování z administrace.
 * Když něco nesedí, nasazení se zastaví a na webu zůstane poslední
 * funkční verze. Nic se nerozbije, jen se nová verze nenasadí.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const errors = [];
const warn = [];
const fail = (m) => errors.push(m);

const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => {
  const clean = String(p || '').trim().replace(/^\//, '').split('?')[0];
  return clean !== '' && fs.existsSync(path.join(root, clean));
};
const filled = (v) => typeof v === 'string' && v.trim() !== '';

function load(file) {
  try {
    return JSON.parse(read(file));
  } catch (e) {
    console.error('Soubor ' + file + ' nelze přečíst: ' + e.message);
    process.exit(1);
  }
}

const galerie  = load('data/galerie.json').polozky;
const vysledky = load('data/vysledky.json').polozky;
const tituly   = load('data/tituly.json').polozky;
const texty    = load('data/texty.json');
const rodokmen = load('data/rodokmen.json');

/* ---------- fotky ---------- */
if (!Array.isArray(galerie) || galerie.length === 0) {
  fail('Fotky: seznam je prázdný.');
} else {
  galerie.forEach((f, i) => {
    const at = 'Fotka č. ' + (i + 1);
    if (!filled(f.soubor)) fail(at + ': chybí obrázek.');
    else if (!exists(f.soubor)) fail(at + ': obrázek neexistuje (' + f.soubor + ').');
    if (!filled(f.popis))    fail(at + ': chybí popisek česky.');
    if (!filled(f.popis_de)) fail(at + ' („' + (f.popis || '?') + '“): chybí popisek německy.');
    if (!filled(f.popis_en)) fail(at + ' („' + (f.popis || '?') + '“): chybí popisek anglicky.');
    if (f.velikost && !['normal', 'large', 'wide'].includes(f.velikost)) {
      fail(at + ': neznámá velikost dlaždice (' + f.velikost + ').');
    }
  });
}

/* ---------- počty ocenění ---------- */
if (!Array.isArray(vysledky)) {
  fail('Počty ocenění: chybí seznam.');
} else {
  vysledky.forEach((r, i) => {
    const at = 'Ocenění č. ' + (i + 1) + ' („' + (r.nazev || '?') + '“)';
    if (!filled(r.nazev)) fail(at + ': chybí název.');
    if (!Number.isInteger(r.pocet) || r.pocet < 0) {
      fail(at + ': počet musí být celé číslo 0 nebo vyšší.');
    }
  });
}

/* ---------- tituly ---------- */
if (!Array.isArray(tituly)) {
  fail('Tituly: chybí seznam.');
} else {
  tituly.forEach((t, i) => {
    const at = 'Titul č. ' + (i + 1) + ' („' + (t.nazev || '?') + '“)';
    if (!filled(t.nazev))      fail(at + ': chybí název česky.');
    if (!filled(t.nazev_de))   fail(at + ': chybí název německy.');
    if (!filled(t.nazev_en))   fail(at + ': chybí název anglicky.');
    if (!filled(t.organizace)) fail(at + ': chybí organizace.');
    if (!['gold', 'silver'].includes(t.stupen)) fail(at + ': stupeň musí být zlatý nebo stříbrný.');
    if (filled(t.diplom) && !exists(t.diplom)) fail(at + ': diplom neexistuje (' + t.diplom + ').');
  });
}

/* ---------- texty ---------- */
if (!texty || typeof texty !== 'object') {
  fail('Texty: chybí.');
} else {
  Object.keys(texty).forEach((k) => {
    const names = { cs: 'česky', de: 'německy', en: 'anglicky' };
    ['cs', 'de', 'en'].forEach((l) => {
      if (!filled(texty[k][l])) fail('Text „' + k + '“: chybí verze ' + names[l] + '.');
    });
  });
}

/* ---------- rodokmen ---------- */
const rod = (rodokmen && rodokmen.url) || '';
if (filled(rod) && !exists(rod)) fail('Rodokmen: soubor neexistuje (' + rod + ').');

/* ---------- překlady v index.html ---------- */
try {
  const js = read('app.js');
  const open = js.indexOf('const i18n = {');
  const brace = js.indexOf('{', open);
  let depth = 0, end = -1;
  for (let i = brace; i < js.length; i++) {
    if (js[i] === '{') depth++;
    else if (js[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  if (open === -1 || end === -1) throw new Error('slovník i18n nenalezen');
  // eslint-disable-next-line no-new-func
  const dict = new Function('return ' + js.slice(brace, end))();
  const html = read('index.html');
  const keys = [...html.matchAll(/data-(?:i18n|placeholder)="([^"]+)"/g)].map((m) => m[1]);
  [...new Set(keys)].forEach((k) => {
    ['cs', 'de', 'en'].forEach((l) => {
      if (!dict[l] || !filled(dict[l][k])) fail('Překlad: chybí ' + l + '.' + k + ' v app.js.');
    });
  });
} catch (e) {
  warn.push('kontrolu překladů nešlo spustit: ' + e.message);
}

/* ---------- výsledek ---------- */
warn.forEach((w) => console.warn('VAROVÁNÍ: ' + w));
if (errors.length) {
  console.error('\nNová verze webu se nenasadila. Oprav v administraci tyto věci:\n');
  errors.forEach((e) => console.error('  • ' + e));
  console.error('\nNa webu zatím zůstává poslední funkční verze.\n');
  process.exit(1);
}
console.log('Obsah v pořádku: ' + galerie.length + ' fotek, ' +
  vysledky.length + ' počtů, ' + tituly.length + ' titulů.');
