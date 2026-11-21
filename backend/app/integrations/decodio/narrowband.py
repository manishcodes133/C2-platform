"""Decoder for the observed 36-byte, float32 I/Q narrowband stream format."""
import asyncio
import re
import struct
import numpy as np


def streaming_port(value: object) -> int:
    # Only use a port advertised by the cached carrier, on the configured device.
    match = re.fullmatch(r"[^:/\s]*:(\d{1,5})", str(value or ""))
    if not match or not 1 <= int(match[1]) <= 65535:
        raise ValueError("This carrier has no usable network sample output")
    return int(match[1])


async def read_packet(reader: asyncio.StreamReader) -> bytes:
    header = await asyncio.wait_for(reader.readexactly(36), 8)
    size = struct.unpack_from("<I", header)[0]
    if not 44 <= size <= 4_000_036 or (size - 36) % 8:
        raise ValueError("Unsupported narrowband packet length")
    return header + await asyncio.wait_for(reader.readexactly(size - 36), 8)


class NarrowbandDecoder:
    def __init__(self, mode: str):
        self.mode = mode.upper()
        self.previous = None
        self.tail = np.zeros(128)
        self.phase = 0.0
        self.rate = None
        self.dc = 0.0

    def decode(self, packet: bytes) -> dict:
        if len(packet) < 44:
            raise ValueError("Incomplete narrowband packet")
        size, sequence, rate, _, center_frequency, _, _, device_id, format_bits = struct.unpack_from("<9I", packet)
        # Offset 28 identifies the source device; it is not a channel count.
        # The final two uint16 fields describe 32-bit complex samples.
        if size != len(packet) or format_bits != (32 | (2 << 16)) or not 8000 <= rate <= 4_000_000:
            raise ValueError("Unsupported sample format; expected float32 I/Q")
        samples = np.frombuffer(packet[36:], dtype="<f4")
        if samples.size % 2 or not np.all(np.isfinite(samples)):
            raise ValueError("Invalid I/Q samples")
        iq = samples[0::2].astype(np.float64) + 1j * samples[1::2]
        peak = float(np.max(np.abs(iq.real))) or 1.0
        waveform = (iq.real[::max(1, len(iq) // 512)] / peak).clip(-1, 1).tolist()
        result = {"waveform": waveform, "input_sample_rate": rate, "audio": [], "sample_rate": 24000, "mode": self.mode, "device_id": device_id, "sequence": sequence, "center_frequency": center_frequency}
        if self.mode not in {"WFM", "NFM", "FM", "AM"}:
            return result
        if self.rate != rate:
            self.tail = np.zeros(128); self.phase = 0.0; self.previous = None; self.rate = rate
        if self.mode == "AM":
            envelope = np.abs(iq)
            self.dc = 0.95 * self.dc + 0.05 * float(np.mean(envelope))
            audio = envelope - self.dc
        else:
            previous = iq[0] if self.previous is None else self.previous
            audio = np.angle(iq * np.conj(np.r_[previous, iq[:-1]])) * rate / (2 * np.pi * (75000 if self.mode == "WFM" else 5000))
            self.previous = iq[-1]
        # Low-pass before resampling; retain filter history and fractional phase.
        cutoff = min(10000 / rate, 0.4)
        taps = np.sinc(2 * cutoff * (np.arange(129) - 64)) * np.hanning(129)
        taps /= taps.sum()
        joined = np.r_[self.tail, audio]
        filtered = np.convolve(joined, taps, mode="valid")
        self.tail = joined[-128:]
        positions = np.arange(self.phase, len(filtered), rate / 24000)
        output = np.interp(positions, np.arange(len(filtered)), filtered)
        self.phase = (positions[-1] + rate / 24000 - len(filtered)) if len(positions) else self.phase - len(filtered)
        result["audio"] = output.clip(-1, 1).tolist()
        return result
