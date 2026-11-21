import test from 'node:test';
import assert from 'node:assert/strict';
import {carrierMatchesFilters} from '../src/modules/signal-analyzer/carrierFilters.ts';
import {cropSpectrum} from '../src/modules/signal-analyzer/spectrumView.ts';
import {quickTimeWindow} from '../src/modules/signal-analyzer/filterTime.ts';
import {signalFeedStatus,controlFeedActive} from '../src/modules/signal-analyzer/feedStatus.ts';

test('live control data stays distinct from an unavailable FFT spectrum', () => {
 const now = Date.parse('2026-11-20T08:00:00Z');
 assert.equal(controlFeedActive(true, '2026-11-20T07:59:55Z', now), true);
 assert.equal(controlFeedActive(false, '2026-11-20T07:59:55Z', now), false);
 assert.equal(controlFeedActive(true, '2026-11-20T07:58:00Z', now), false);
 assert.equal(controlFeedActive(true, null, now), false);
 assert.equal(controlFeedActive(true, 'invalid', now), false);
 assert.equal(signalFeedStatus(true, true, false, true), 'waiting');
});
const filters={minFrequencyMhz:100,maxFrequencyMhz:110,bands:['VHF'],protocols:['FM'],signalTypes:['FM'],modulation:'All',signalStrength:-120,location:'All Locations',startTime:'',endTime:''};
const carrier={StreamId:1,Frequency:101300000,Protocol:'FM',Power:-73};
test('server connection never implies live device data',()=>{
 assert.equal(signalFeedStatus(true,false,true,false),'offline');
 assert.equal(signalFeedStatus(true,true,false,false),'waiting');
 assert.equal(signalFeedStatus(true,true,true,true),'stale');
 assert.equal(signalFeedStatus(false,true,true,false),'server-disconnected');
 assert.equal(signalFeedStatus(true,true,true,false),'live');
});
test('quick time windows preserve local time and round-trip to UTC in IST',()=>{
 const previous = process.env.TZ;
 process.env.TZ = 'Asia/Kolkata';
 try {
   const range = quickTimeWindow(1, new Date('2026-11-19T12:25:00Z'));
   assert.deepEqual(range, {startTime:'2026-11-19T16:55',endTime:'2026-11-19T17:55'});
   assert.equal(new Date(range.startTime).toISOString(),'2026-11-19T11:25:00.000Z');
   assert.equal(new Date(range.endTime).toISOString(),'2026-11-19T12:25:00.000Z');
 } finally {
   if (previous === undefined) delete process.env.TZ;
   else process.env.TZ = previous;
 }
});
test('frequency range and band exclusions apply to live carriers',()=>{
 assert.equal(carrierMatchesFilters(carrier,filters,'FM'),true);
 assert.equal(carrierMatchesFilters({...carrier,Frequency:455000000},filters,'FM'),false);
 assert.equal(carrierMatchesFilters(carrier,{...filters,bands:[]},'FM'),false);
 assert.equal(carrierMatchesFilters(carrier,{...filters,protocols:[]},'FM'),false);
});
test('zero power, unknown power, and strength thresholds remain distinct',()=>{
 assert.equal(carrierMatchesFilters({...carrier,Power:0},{...filters,signalStrength:-20},'FM'),true);
 assert.equal(carrierMatchesFilters({...carrier,Power:null},{...filters,signalStrength:-80},'FM'),false);
 assert.equal(carrierMatchesFilters(carrier,{...filters,signalStrength:-60},'FM'),false);
});
test('historical time and receiver location filters apply',()=>{
 const c={...carrier,TimeStamp:'2026-11-19T10:00:30Z',Location:'Itanagar'};
 assert.equal(carrierMatchesFilters(c,{...filters,startTime:'2026-11-19T10:00:00Z',endTime:'2026-11-19T10:00:00Z',location:'Itanagar'},'FM'),true);
 assert.equal(carrierMatchesFilters(c,{...filters,endTime:'2026-11-19T09:59:00Z'},'FM'),false);
 assert.equal(carrierMatchesFilters(c,{...filters,location:'Tezu'},'FM'),false);
});
test('view crops preserve real frequency/power pairs and never relabel an unrelated band',()=>{
 const data={frequencies:[100e6,101e6,102e6,103e6,104e6],power:[-90,-80,-70,-60,-50],sampleRate:1};
 assert.deepEqual(cropSpectrum(data,102,2).power,[-80,-70,-60]);
 assert.deepEqual(cropSpectrum(data,455,2).power,[]);
});
