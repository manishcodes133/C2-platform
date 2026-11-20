import struct
import asyncio
import unittest
import numpy as np
from app.integrations.decodio.narrowband import NarrowbandDecoder, streaming_port, read_packet


def packet(iq, rate=200000, device_id=1, bits=(32 | (2 << 16))):
    interleaved = np.empty(len(iq) * 2, dtype="<f4")
    interleaved[0::2], interleaved[1::2] = np.real(iq), np.imag(iq)
    return struct.pack("<9I", 36 + interleaved.nbytes, 0, rate, 160000, 101300644, 0, 0, device_id, bits) + interleaved.tobytes()


class NarrowbandTests(unittest.TestCase):
    def test_advertised_port_does_not_accept_urls_or_invalid_values(self):
        self.assertEqual(streaming_port(":12379"), 12379)
        for value in (None, "http://example.com:80", ":0", ":65536", "12379"):
            with self.assertRaises(ValueError): streaming_port(value)

    def test_fm_demodulation_preserves_known_tone_and_output_rate(self):
        rate = 200000
        time = np.arange(20000) / rate
        phase = 2 * np.pi * 10000 / rate * np.cumsum(np.sin(2 * np.pi * 1000 * time))
        decoder = NarrowbandDecoder("WFM")
        audio = []
        for iq in np.array_split(np.exp(1j * phase), 10):
            result = decoder.decode(packet(iq))
            audio.extend(result["audio"])
            self.assertLessEqual(len(result["waveform"]), 700)
            self.assertEqual(result["sample_rate"], 24000)
        self.assertEqual(len(audio), 2400)
        spectrum = np.abs(np.fft.rfft(audio))
        peak = np.fft.rfftfreq(len(audio), 1 / 24000)[np.argmax(spectrum)]
        self.assertAlmostEqual(peak, 1000, delta=20)

    def test_unknown_modes_provide_waveform_without_fabricating_audio(self):
        result = NarrowbandDecoder("TETRA").decode(packet(np.ones(2000, dtype=complex)))
        self.assertTrue(result["waveform"])
        self.assertEqual(result["audio"], [])

    def test_invalid_or_nonfinite_samples_are_rejected(self):
        for value in (b"short", packet(np.ones(20), bits=16), packet(np.array([complex(float('nan'), 0)]))):
            with self.assertRaises(ValueError): NarrowbandDecoder("WFM").decode(value)

    def test_live_device_identifiers_do_not_change_sample_layout(self):
        for device_id in (0, 1, 2, 7):
            result = NarrowbandDecoder('WFM').decode(packet(np.ones(2000, dtype=complex), device_id=device_id))
            self.assertEqual(result['device_id'], device_id)
            self.assertEqual(result['center_frequency'], 101300644)
            self.assertEqual(len(result['audio']), 240)


class NarrowbandReadTests(unittest.IsolatedAsyncioTestCase):
    async def test_fragmented_tcp_chunks_form_one_complete_packet(self):
        data = packet(np.ones(100, dtype=complex))
        reader = asyncio.StreamReader()
        async def feed():
            for start in range(0, len(data), 7):
                reader.feed_data(data[start:start + 7])
                await asyncio.sleep(0)
            reader.feed_eof()
        feeder = asyncio.create_task(feed())
        self.assertEqual(await read_packet(reader), data)
        await feeder

    async def test_truncated_payload_ends_instead_of_returning_partial_samples(self):
        reader = asyncio.StreamReader()
        reader.feed_data(packet(np.ones(100, dtype=complex))[:-4])
        reader.feed_eof()
        with self.assertRaises(asyncio.IncompleteReadError): await read_packet(reader)

    async def test_invalid_header_size_is_rejected_before_reading_payload(self):
        reader = asyncio.StreamReader()
        reader.feed_data(struct.pack('<9I', 4_000_044, *([0] * 8)))
        with self.assertRaises(ValueError): await read_packet(reader)
