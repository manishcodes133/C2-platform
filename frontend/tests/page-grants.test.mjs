import test from 'node:test';
import assert from 'node:assert/strict';
import {licensedPageAllowed, pageFeatures, pageAliases} from '../src/licensing/pageGrants.ts';
import {readFileSync} from 'node:fs';

test('every active application route has a license policy', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const exempt = new Set(['/', '/login', '/forbidden', '/license', '/admin/license', '/admin/database', '*']);
  for (const [, path] of app.matchAll(/<Route\s+path="([^"]+)"/g)) {
    const page = pageAliases[path] || path.replace('/:ruleId', '');
    assert.ok(exempt.has(page) || pageFeatures[page], `Missing license policy: ${path}`);
  }
});

test('legacy radar URLs use only the canonical page and feature grants', () => {
  for (const alias of Object.keys(pageAliases)) {
    assert.equal(pageFeatures[alias], undefined);
    assert.equal(licensedPageAllowed({features:['radar'], pages:['/operator/radar']}, alias), true);
    assert.equal(licensedPageAllowed({features:['radar'], pages:['/operator/radar']}, alias + '/'), true);
    assert.equal(licensedPageAllowed({features:['radar'], pages:[]}, alias), false);
    assert.equal(licensedPageAllowed({features:[], pages:['/operator/radar']}, alias), false);
    assert.equal(licensedPageAllowed({features:['radar','tracking','anti_drone'], pages:[alias]}, alias), false);
    assert.equal(licensedPageAllowed({features:['radar'], pages:['/operator/radar']}, alias + '/unknown'), false);
  }
});

test('all dedicated screens share Radar workspace licensing', () => {
  for (const page of ['/screen/radar','/screen/map','/screen/events','/screen/threat']) {
    assert.equal(pageFeatures[page], undefined);
    assert.equal(licensedPageAllowed({features:['radar'], pages:['/operator/radar']}, page), true);
    assert.equal(licensedPageAllowed({features:['radar','tactical','alerts','anti_drone'], pages:[page]}, page), false);
    assert.equal(licensedPageAllowed(undefined, page), false);
  }
});

test('audit, rules and admin reporting require explicit grants', () => {
  for (const page of ['/admin/audit-logs', '/admin/rules', '/admin/rule-builder', '/admin/alerts', '/admin/alert-management', '/admin/reporting', '/admin/reporting/create']) {
    const feature = pageFeatures[page];
    assert.equal(licensedPageAllowed(undefined, page), false);
    assert.equal(licensedPageAllowed({features:[feature], pages:[]}, page), false);
    assert.equal(licensedPageAllowed({features:[], pages:[page]}, page), false);
    assert.equal(licensedPageAllowed({features:[feature], pages:[page]}, page), true);
  }
  const grants = {features:['rule_engine'], pages:['/admin/rule-builder']};
  assert.equal(licensedPageAllowed(grants, '/admin/rule-builder/123'), true);
  assert.equal(licensedPageAllowed(grants, '/admin/rule-builder-extra'), false);
});

test('existing alerts grants retain alert configuration access', () => {
  assert.equal(licensedPageAllowed({features:['alerts'], pages:['/admin/alerts']}, '/admin/alert-management'), true);
});
test('page and primary feature are both required',()=>{
  assert.equal(licensedPageAllowed({features:[],pages:['/admin/users']},'/admin/users'),false);
  assert.equal(licensedPageAllowed({features:['users'],pages:[]},'/admin/users'),false);
  assert.equal(licensedPageAllowed({features:['users'],pages:['/admin/users']},'/admin/users/'),true);
});
test('VMS legacy live grant opens workspace without unlocking other modes',()=>{
  const license={features:['vms'],pages:['/vms/dashboard']};
  assert.equal(licensedPageAllowed(license,'/vms'),true);
  assert.equal(licensedPageAllowed(license,'/vms/dashboard'),true);
  assert.equal(licensedPageAllowed(license,'/vms/playback'),false);
  assert.equal(licensedPageAllowed(license,'/vms/bookmarks'),false);
});
test('playback-only licenses can reach workspace without live mode',()=>{
  const license={features:['vms'],pages:['/vms/playback']};
  assert.equal(licensedPageAllowed(license,'/vms'),true);
  assert.equal(licensedPageAllowed(license,'/vms/dashboard'),false);
});
test('unknown paths and absent licenses fail closed',()=>{
  assert.equal(licensedPageAllowed(undefined,'/admin'),false);
  assert.equal(licensedPageAllowed({features:['unknown'],pages:['/unknown']},'/unknown'),false);
});
