import test from 'node:test';
import assert from 'node:assert/strict';
import { carrierSignal } from '../src/modules/signal-analyzer/carrierSignal.ts';
import { readHiddenPanels, visibleDockZones } from '../src/modules/signal-analyzer/dockLayout.ts';

test('retuning a selected carrier refreshes labels without changing its stream identity', () => {
  const carrier = {StreamId: 1, Frequency: 101301000, Label:'Rec', Power:-60, Demodulator:'WFM'};
  const before = carrierSignal(carrier);
  const after = carrierSignal({...carrier, Frequency:91095000, Power:-72});
  assert.equal(after.id, before.id);
  assert.equal(after.frequency, '91.095 MHz');
  assert.equal(after.strength, '-72.0 dBm');
  assert.equal(after.modulation, 'WFM');
});
test('unavailable measurements are never replaced by plausible defaults', () => {
  const signal = carrierSignal({StreamId:0});
  assert.equal(signal.id, '0');
  assert.equal(signal.frequency, 'Not supplied');
  assert.equal(signal.bandwidth, 'Not supplied');
  assert.equal(signal.strength, 'Not supplied');
  assert.ok(Number.isNaN(signal.strengthDbm));
});
test('saved hidden tabs round-trip and release space after reload', () => {
  const hidden = readHiddenPanels('["Signal Filters","Signal Filters",null,42,"Location List"]');
  const restored = readHiddenPanels(JSON.stringify([...hidden]));
  assert.deepEqual([...restored], ['Signal Filters','Location List']);
  assert.deepEqual([...visibleDockZones([{title:'Signal Filters',zone:'left'},{title:'Spectrum',zone:'center'}],restored,new Set(['Signal Filters','Spectrum']))], ['center']);
  assert.equal(readHiddenPanels('broken').size, 0);
});
