// The operation clock's Agents' events (cells/{cellId}/clock_events):
// Only me (priv) or the Cell's; each Agent writes only their own.
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, setDoc, getDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';
const env = await initializeTestEnvironment({ projectId: 'demo-dg', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 } });
await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'cells/c1'), { name: 'Osiris', member_codes: ['AAA', 'BBB'] }); });
const A = env.authenticatedContext('ua', { agentCode: 'AAA' }).firestore();
const B = env.authenticatedContext('ub', { agentCode: 'BBB' }).firestore();
const C = env.authenticatedContext('uc', { agentCode: 'CCC' }).firestore();
const HH = env.authenticatedContext('uh', { handler: true }).firestore();
const P = 'cells/c1/clock_events';
const ev = (by, priv, extra) => Object.assign({ op: 'op1', by, name: by, title: 'Meet the landlord', at: 1000, allDay: false, priv, created_at: 1 }, extra || {});
let ok = 0, bad = 0;
async function t(name, p) { try { await p; ok++; console.log('PASS', name); } catch (e) { bad++; console.log('FAIL', name, e.message); } }
await t('A adds a Cell event', assertSucceeds(setDoc(doc(A, P + '/e1'), ev('AAA', false))));
await t('A adds a private event', assertSucceeds(setDoc(doc(A, P + '/e2'), ev('AAA', true))));
await t('a non-member cannot add one', assertFails(setDoc(doc(C, P + '/e3'), ev('CCC', false))));
await t('A cannot write one as B', assertFails(setDoc(doc(A, P + '/e4'), ev('BBB', false))));
await t('extra fields are refused', assertFails(setDoc(doc(A, P + '/e5'), ev('AAA', false, { who: 'handler' }))));
await t('an empty title is refused', assertFails(setDoc(doc(A, P + '/e6'), ev('AAA', false, { title: '' }))));
await t('B reads the Cell event', assertSucceeds(getDoc(doc(B, P + '/e1'))));
await t('B cannot read A\'s private one', assertFails(getDoc(doc(B, P + '/e2'))));
await t('the Handler reads A\'s private one', assertSucceeds(getDoc(doc(HH, P + '/e2'))));
await t('B: query op + priv == false', assertSucceeds(getDocs(query(collection(B, P), where('op', '==', 'op1'), where('priv', '==', false)))));
await t('B: query op + by == BBB', assertSucceeds(getDocs(query(collection(B, P), where('op', '==', 'op1'), where('by', '==', 'BBB')))));
await t('B: query every event is refused', assertFails(getDocs(query(collection(B, P), where('op', '==', 'op1')))));
await t('the Handler: query every event', assertSucceeds(getDocs(query(collection(HH, P), where('op', '==', 'op1')))));
await t('B cannot change A\'s event', assertFails(setDoc(doc(B, P + '/e1'), ev('BBB', false))));
await t('B cannot delete A\'s event', assertFails(deleteDoc(doc(B, P + '/e1'))));
await t('A changes their own', assertSucceeds(setDoc(doc(A, P + '/e1'), ev('AAA', true, { title: 'Landlord, Thursday' }))));
await t('A deletes their own', assertSucceeds(deleteDoc(doc(A, P + '/e2'))));
await t('a non-member reads nothing', assertFails(getDoc(doc(C, P + '/e1'))));
console.log(ok + ' passed, ' + bad + ' failed');
await env.cleanup();
process.exit(bad ? 1 : 0);
