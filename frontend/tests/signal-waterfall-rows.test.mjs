import test from 'node:test';
import assert from 'node:assert/strict';
import {cropSpectrum, cropRows} from '../src/modules/signal-analyzer/spectrumView.ts';

const frequencies = Array.from({length: 11}, (_, i) => 15e6 + i * 0.5e6); // 15..20 MHz
const row = n => frequencies.map((_, i) => -90 + i + n);
const perRow = (rows, center, span) => rows.map(power => cropSpectrum({frequencies, power, sampleRate: 1}, center, span).power);

test('waterfall rows are cropped exactly like cropping each row separately', () => {
  const rows = [row(0), row(1), row(2)];
  for (const [center, span] of [[17.5, 5], [17.5, 2], [16, 1], [19.5, 1], [17.5, 0.2], [30, 1]]) {
    assert.deepEqual(cropRows(rows, frequencies, center, span), perRow(rows, center, span), `${center}/${span}`);
  }
});

test('waterfall rows that cover the whole view are passed through unchanged', () => {
  const rows = [row(0), row(1)];
  const cropped = cropRows(rows, frequencies, 17.5, 5);
  assert.equal(cropped[0], rows[0]);
  assert.equal(cropped[1], rows[1]);
});

test('a cropped row is reused while the view stays the same and recomputed when it changes', () => {
  const rows = [row(0), row(1)];
  const first = cropRows(rows, frequencies, 17.5, 2);
  const again = cropRows([row(5), ...rows], frequencies, 17.5, 2);
  assert.equal(again[1], first[0]);
  assert.equal(again[2], first[1]);
  const moved = cropRows(rows, frequencies, 16, 1);
  assert.notEqual(moved[0], first[0]);
  assert.deepEqual(moved, perRow(rows, 16, 1));
});

test('waterfall rows with another length or without frequencies are left untouched, as before', () => {
  const odd = [1, 2, 3];
  assert.deepEqual(cropRows([odd, row(0)], frequencies, 17.5, 2), [odd, perRow([row(0)], 17.5, 2)[0]]);
  assert.deepEqual(cropRows([row(0)], [], 17.5, 2), [row(0)]);
  assert.deepEqual(cropRows([], frequencies, 17.5, 2), []);
});
