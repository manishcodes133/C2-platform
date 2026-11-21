import asyncio
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import uuid
import wave
import numpy as np

from app.services import signal_audio_recordings as recordings


class RecordingTests(unittest.IsolatedAsyncioTestCase):
    def database(self, record):
        db = MagicMock()
        db.get = AsyncMock(return_value=record)
        db.commit = AsyncMock()
        session = MagicMock()
        session.__aenter__ = AsyncMock(return_value=db)
        session.__aexit__ = AsyncMock(return_value=None)
        return session, db

    async def test_retune_saves_valid_wav_bound_to_original_record(self):
        recording_id = uuid.uuid4()
        record = SimpleNamespace(signal_id=None, status='recording', stream_id='1', frequency_hz=101300000)
        first = {'center_frequency':101300000, 'device_id':1, 'audio':[0,0.5,-0.5] * 100}
        changed = {**first, 'center_frequency':91095000}
        decoder = MagicMock(); decoder.decode.return_value = changed
        writer = MagicMock(); writer.wait_closed = AsyncMock()
        session, db = self.database(record)
        with tempfile.TemporaryDirectory() as root, patch.object(recordings,'ROOT',Path(root)), patch.object(recordings,'AsyncSessionLocal',return_value=session), patch.object(recordings,'read_packet',new_callable=AsyncMock):
            await recordings._capture(recording_id, MagicMock(), writer, decoder, first)
            with wave.open(str(recordings.wav_path(recording_id)), 'rb') as audio:
                self.assertEqual(audio.getnframes(), 300)
                self.assertEqual(audio.getframerate(), 24000)
                self.assertEqual(audio.getnchannels(), 1)
            self.assertEqual(record.status,'partial')
            self.assertEqual(record.frequency_hz,101300000)
            self.assertEqual(record.stream_id,'1')
            self.assertEqual(record.duration_ms,12.5)
            db.commit.assert_awaited_once()
        writer.close.assert_called_once()

    async def test_stop_finalizes_audio_already_captured(self):
        recording_id = uuid.uuid4()
        record = SimpleNamespace(signal_id=None, status='recording')
        first = {'center_frequency':101300000,'device_id':1,'audio':[0.25]*2400}
        writer = MagicMock(); writer.wait_closed = AsyncMock()
        waiting = asyncio.Event()
        async def hold(_):
            waiting.set(); await asyncio.Event().wait()
        session, _ = self.database(record)
        with tempfile.TemporaryDirectory() as root, patch.object(recordings,'ROOT',Path(root)), patch.object(recordings,'AsyncSessionLocal',return_value=session), patch.object(recordings,'read_packet',side_effect=hold):
            task = asyncio.create_task(recordings._capture(recording_id,MagicMock(),writer,MagicMock(),first))
            recordings.tasks[recording_id] = task
            await waiting.wait()
            await recordings.stop_recording(recording_id)
            self.assertEqual(record.status,'saved')
            self.assertEqual(record.duration_ms,100)
            self.assertNotIn(recording_id,recordings.tasks)
            with wave.open(str(recordings.wav_path(recording_id)), 'rb') as audio:self.assertEqual(audio.getnframes(),2400)

    def test_pcm_clips_and_rejects_invalid_values(self):
        pcm = recordings.pcm16([-2, -1, 0, 1, 2])
        self.assertEqual(struct.unpack('<5h',pcm),(-32767,-32767,0,32767,32767))
        with self.assertRaises(ValueError):recordings.pcm16([np.nan])
