import test from 'node:test';
import assert from 'node:assert/strict';
import {licensedPageAllowed} from '../src/licensing/pageGrants.ts';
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
