#!/usr/bin/env node
/*
 * Kontrola obsahu před nasazením / Pre-deploy content check.
 *
 * Netlify spouští tento skript při každém publikování z administrace.
 * Když něco nesedí, build spadne a na webu zůstane poslední funkční verze.
 * Nic se tedy nerozbije — jen se nová verze nenasadí.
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

/* ---------- 1. content.json parses ---------- */
let data;
try {
  data = JSON.parse(read('content.json'));
} catch (e) {
  console.error('content.json nelze přečíst (poškozený JSON): ' + e.message);
  process.exit(1);
}

/* ---------- 2. gallery ---------- */
if (!Array.isArray(data.galerie) || data.galerie.length === 0) {
  fail('galerie: chybí nebo je prázdná');
} else {
  data.galerie.forEach((f, i) => {
    const at = 'galerie[' + (i + 1) + ']';
    if (!filled(f.soubor)) fail(at + ': chybí obrázek');
    else if (!exists(f.soubor)) fail(at + ': obrázek neexistuje – ' + f.soubor);
    ['popis', 'popis_de', 'popis_en'].forEach((k) => {
      if (!filled(f[k])) fail(at + ': chybí ' + k);
    });
    if (f.velikost && !['normal', 'large', 'wide'].includes(f.velikost)) {
      fail(at + ': neznámá velikost – ' + f.velikost);
    }
  });
}

/* ---------- 3. award counters ---------- */
if (!Array.isArray(data.vystavni_vysledky)) {
  fail('vystavni_vysledky: musí být seznam');
} else {
  data.vystavni_vysledky.forEach((r, i) => {
    const at = 'vystavni_vysledky[' + (i + 1) + ']';
    if (!filled(r.nazev)) fail(at + ': chybí název');
    if (!Number.isInteger(r.pocet) || r.pocet < 0) {
      fail(at + ' (' + (r.nazev || '?') + '): počet musí být celé číslo 0 nebo vyšší');
    }
  });
}

/* ---------- 4. titles ---------- */
if (!Array.isArray(data.tituly)) {
  fail('tituly: musí být seznam');
} else {
  data.tituly.forEach((t, i) => {
    const at = 'tituly[' + (i + 1) + '] (' + (t.nazev || '?') + ')';
    ['nazev', 'nazev_de', 'nazev_en', 'organizace'].forEach((k) => {
      if (!filled(t[k])) fail(at + ': chybí ' + k);
    });
    if (!['gold', 'silver'].includes(t.stupen)) fail(at + ': stupeň musí být gold nebo silver');
    if (filled(t.diplom) && !exists(t.diplom)) fail(at + ': diplom neexistuje – ' + t.diplom);
  });
}

/* ---------- 5. text blocks ---------- */
if (!data.texty || typeof data.texty !== 'object') {
  fail('texty: chybí');
} else {
  Object.keys(data.texty).forEach((k) => {
    ['cs', 'de', 'en'].forEach((l) => {
      if (!filled(data.texty[k][l])) fail('texty.' + k + ': chybí ' + l);
    });
  });
}

/* ---------- 6. pedigree ---------- */
const rod = (data.rodokmen && data.rodokmen.url) || '';
if (filled(rod) && !exists(rod)) fail('rodokmen: soubor neexistuje – ' + rod);

/* ---------- 7. every data-i18n key exists in all three languages ---------- */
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
      if (!dict[l] || !filled(dict[l][k])) fail('překlad: chybí ' + l + '.' + k + ' (app.js)');
    });
  });
} catch (e) {
  warn.push('kontrolu překladů nešlo spustit: ' + e.message);
}

/* ---------- report ---------- */
warn.forEach((w) => console.warn('VAROVÁNÍ: ' + w));
if (errors.length) {
  console.error('\nObsah nelze nasadit. Najdi tyto položky v administraci a oprav je:\n');
  errors.forEach((e) => console.error('  • ' + e));
  console.error('\nWeb zatím zůstává v poslední funkční verzi.\n');
  process.exit(1);
}
console.log('Obsah v pořádku: ' +
  data.galerie.length + ' fotek, ' +
  data.vystavni_vysledky.length + ' počtů, ' +
  data.tituly.length + ' titulů.');
