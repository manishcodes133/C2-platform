import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDockZone, moveDockPanel, readDockLayout, visibleDockZones, resizeDockPair } from '../src/modules/signal-analyzer/dockLayout.ts';

test('column resizing transfers width without overflow or unusable columns', () => {
  assert.deepEqual(resizeDockPair(300, 600, 100), [400, 500]);
  assert.deepEqual(resizeDockPair(300, 600, -1000), [160, 740]);
  assert.deepEqual(resizeDockPair(300, 600, 1000), [740, 160]);
});

test('hidden and unmounted panels reserve no docking columns; restore returns the zone', () => {
  const items = [{title:'Filters',zone:'left'},{title:'Spectrum',zone:'center'},{title:'Map',zone:'right'},{title:'Removed',zone:'bottom'}];
  const mounted = new Set(['Filters','Spectrum','Map']);
  assert.deepEqual([...visibleDockZones(items, new Set(['Filters','Map']), mounted)], ['center']);
  assert.deepEqual([...visibleDockZones(items, new Set(['Filters']), mounted)], ['center','right']);
  assert.equal(visibleDockZones(items, new Set(mounted), mounted).size, 0);
});

test('docking moves one panel and preserves the remaining order', () => {
  const initial = [{title:'A',zone:'left'},{title:'B',zone:'center'},{title:'C',zone:'center'}];
  const next = moveDockPanel(initial, 'A', 'center', 'C');
  assert.deepEqual(next, [{title:'B',zone:'center'},{title:'A',zone:'center'},{title:'C',zone:'center'}]);
  assert.equal(initial[0].zone, 'left');
  assert.equal(next.filter(item => item.title === 'A').length, 1);
});
test('dropping in an empty zone remains restorable after reload', () => {
  const next = moveDockPanel([{title:'Signal Source',zone:'bottom'}], 'Signal Source', 'left');
  assert.deepEqual(readDockLayout(JSON.stringify(next)), next);
  assert.equal(defaultDockZone('Signal Source'), 'bottom');
  assert.equal(defaultDockZone('Signal Filters'), 'left');
});
test('invalid saved layouts and duplicate panels are ignored', () => {
  assert.deepEqual(readDockLayout('broken'), []);
  assert.deepEqual(readDockLayout('{}'), []);
  assert.deepEqual(readDockLayout('[null,{"title":"A","zone":"left"},{"title":"A","zone":"right"},{"title":"B","zone":"bad"}]'), [{title:'A',zone:'left'}]);
});
