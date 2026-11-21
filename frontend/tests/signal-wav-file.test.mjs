import test from 'node:test';
import assert from 'node:assert/strict';
import { wavCenterFrequencyMhz } from '../src/modules/signal-analyzer/wavFile.ts';
test('Gqrx RF frequency never comes from the recording date or sample rate', () => {
  assert.equal(wavCenterFrequencyMhz('gqrx_20240101_433500000_2400000.wav'), '433.5');
  assert.equal(wavCenterFrequencyMhz('gqrx_20261120_123456_101300000_2400000.wav'), '101.3');
  assert.equal(wavCenterFrequencyMhz('test_20240101_recording.wav'), null);
  assert.equal(wavCenterFrequencyMhz('tone.wav'), null);
});
