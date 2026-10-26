import assert from 'node:assert/strict';
import test from 'node:test';
import {createLicenseRequest, parseLicenseRequest, MAX_REQUEST_BYTES} from '../src/licensing/licenseRequest.ts';

const id = 'sha256:' + 'a'.repeat(64);
test('C2 request round trip carries only format, version and machine ID', () => {
  const serialized = createLicenseRequest(id);
  assert.equal(parseLicenseRequest(serialized), id);
  assert.deepEqual(Object.keys(JSON.parse(serialized)).sort(), ['format','machine_id','version']);
});
test('invalid export identity is rejected', () => {
  for (const value of ['', '*', 'sha256:'+'A'.repeat(64), id+'x']) assert.throws(() => createLicenseRequest(value));
});
test('invalid JSON and wrong document types are rejected', () => {
  for (const value of ['', '{', 'null', '[]', '1', '"text"']) assert.throws(() => parseLicenseRequest(value));
});
test('unknown format/version, missing and extra fields are rejected', () => {
  const request = JSON.parse(createLicenseRequest(id));
  for (const change of [{format:'license'}, {version:2}, {version:'1'}, {machine_id:'*'}, {machine_id:null}, {features:['users']}, {signature:'not-a-license'}]) {
    assert.throws(() => parseLicenseRequest(JSON.stringify({...request,...change})));
  }
  delete request.machine_id;
  assert.throws(() => parseLicenseRequest(JSON.stringify(request)));
});
test('oversized UTF-8 requests are rejected before parsing', () => {
  assert.throws(() => parseLicenseRequest(' '.repeat(MAX_REQUEST_BYTES + 1)));
  assert.throws(() => parseLicenseRequest('é'.repeat(MAX_REQUEST_BYTES)));
});
test('request identity is preserved exactly without assigning entitlements', () => {
  const other = 'sha256:' + 'b'.repeat(64);
  assert.equal(parseLicenseRequest(createLicenseRequest(other)), other);
});
