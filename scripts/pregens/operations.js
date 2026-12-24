#!/usr/bin/env node
/* Friendly pregens, step 3 (2026-12-24): an operation's own pregens.

     node scripts/pregens/operations.js [-o friendly/pregens.json]

   A published scenario's pregens aren't DD Form 315 fill-ins (extract.py
   can't read them): their numbers are typed into
   scripts/pregens/operations/<scenario>.json by hand, with the sheet's
   blurb, physical description and education in our own words (this repo
   is public -- no verbatim scenario text, except the sanity cards' short
   lines, kept as printed at the Handler's request), Bond names and Motivations
   generated. This expands each into the shape build.js writes (every
   base skill, ×5, stat features), in the group "Operations" with its
   `operation` name, and puts them into friendly/pregens.json in place of
   any earlier copy (same id). Run it after build.js. Bump CACHE_NAME. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const out = path.resolve(ROOT, args[args.indexOf('-o') + 1] && args.indexOf('-o') !== -1 ? args[args.indexOf('-o') + 1] : 'friendly/pregens.json');

// The same descriptors build.js gives a stat.
const DESCRIPTORS = {
  STR: [[3, 'Feeble'], [5, 'Weak'], [9, 'Average'], [13, 'Muscular'], [17, 'Huge']],
  DEX: [[3, 'Barely mobile'], [5, 'Clumsy'], [9, 'Average'], [13, 'Nimble'], [17, 'Acrobatic']],
  CON: [[3, 'Bedridden'], [5, 'Sickly'], [9, 'Average'], [13, 'Perfect health'], [17, 'Indefatigable']],
  INT: [[3, 'Imbecilic'], [5, 'Slow'], [9, 'Average'], [13, 'Perceptive'], [17, 'Brilliant']],
  POW: [[3, 'Spineless'], [5, 'Nervous'], [9, 'Average'], [13, 'Strong willed'], [17, 'Indomitable']],
  CHA: [[3, 'Unbearable'], [5, 'Awkward'], [9, 'Average'], [13, 'Charming'], [17, 'Magnetic']],
};
function descriptor(stat, v) { let d = ''; DESCRIPTORS[stat].forEach(([min, t]) => { if (v >= min) d = t; }); return d; }
// Every pregen lists these, 0% too (as build.js does); specialties only when held.
const BASE = ['Accounting', 'Alertness', 'Anthropology', 'Archeology', 'Artillery', 'Athletics', 'Bureaucracy', 'Computer Science',
  'Criminology', 'Demolitions', 'Disguise', 'Dodge', 'Drive', 'Firearms', 'First Aid', 'Forensics', 'Heavy Machinery', 'Heavy Weapons',
  'History', 'HUMINT', 'Law', 'Medicine', 'Melee Weapons', 'Navigate', 'Occult', 'Persuade', 'Pharmacy', 'Psychotherapy', 'Ride',
  'Search', 'SIGINT', 'Stealth', 'Surgery', 'Survival', 'Swim', 'Unarmed Combat', 'Unnatural'];

function expand(op, s) {
  const stats = {};
  ['STR', 'CON', 'DEX', 'INT', 'POW', 'CHA'].forEach(k => { const v = s.stats[k]; stats[k] = { value: v, x5: v * 5, feature: descriptor(k, v) }; });
  Object.keys(s.skills).forEach(n => { if (BASE.indexOf(n) === -1 && !/ \(.+\)$/.test(n)) throw new Error(s.id + ': unknown skill ' + n); });
  const skills = BASE.concat(Object.keys(s.skills).filter(n => BASE.indexOf(n) === -1))
    .map(n => ({ name: n, value: s.skills[n] || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const where = s.base || 'Platte AFB';
  return {
    id: s.id, title: where + ' - ' + s.job, group: 'Operations', operation: op.operation,
    profession: s.rank + ' (USAF), ' + s.job, employer: where, name: s.name, sex: s.sex, age: s.age,
    dob: String(op.year - s.age), nationality: s.nationality || 'American', education: s.education, physical: s.physical,
    quote: s.quote, remark: s.remark || '', stats,
    derived: { hp: s.derived.hp, wp: s.derived.wp, san: s.derived.san, san_max: 99, bp: s.derived.bp },
    skills,
    bonds: s.bonds.map(b => ({ name: b[0], relationship: b[1], score: b[2] })),
    motivations: s.motivations.slice(),
    weapons: s.weapons.map(w => Object.assign({}, w)),
    gear: [], special_training: [],
    // The scenario's Sanity Loss handouts, as printed: they go with the
    // Agent made from this Friendly (agent-sheet.js pregenToState).
    san_cards: s.san_cards ? { operation: op.operation, tag: s.san_cards.tag, symptoms: s.san_cards.symptoms, temporary: s.san_cards.temporary, permanent: s.san_cards.permanent } : undefined,
    generated: ['bond_names', 'motivations', 'features'],
    filled: [], chose: [], fixes: [], hp_rule: Math.ceil((s.stats.STR + s.stats.CON) / 2)
  };
}

const data = JSON.parse(fs.readFileSync(out, 'utf8'));
const dir = path.join(__dirname, 'operations');
const added = [];
fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().forEach(f => {
  const op = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  op.pregens.forEach(s => added.push(expand(op, s)));
});
const ids = added.map(p => p.id);
data.pregens = data.pregens.filter(p => ids.indexOf(p.id) === -1).concat(added);
// One pregen per line, like build.js writes it.
fs.writeFileSync(out, '{"version":' + JSON.stringify(data.version) + ',"pending":' + JSON.stringify(data.pending) + ',"pregens":[\n' +
  data.pregens.map(p => JSON.stringify(p)).join(',\n') + '\n]}\n');
console.log('operations: ' + added.length + ' pregens (' + ids.join(', ') + ') -> ' + path.relative(ROOT, out));
