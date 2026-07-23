
import struct

def parse_header(packet: bytes):      
    if len(packet) < 56:
        raise ValueError("Packet smaller than FFT header")

    return {
        "packet_length": struct.unpack_from("<I", packet, 0)[0],
        "header_length": struct.unpack_from("<I", packet, 4)[0],
        "header_id": struct.unpack_from("<I", packet, 8)[0],
        "packet_version": struct.unpack_from("<I", packet, 12)[0],
        "device_id": struct.unpack_from("<I", packet, 16)[0],
        "series_id": struct.unpack_from("<I", packet, 20)[0],
        "mean": struct.unpack_from("<f", packet, 24)[0],
        "range": struct.unpack_from("<f", packet, 28)[0],
        "timestamp": struct.unpack_from("<q", packet, 32)[0],
        "sample_rate": struct.unpack_from("<I", packet, 40)[0],
        "center_frequency": struct.unpack_from("<q", packet, 44)[0],
        "visible_bandwidth": struct.unpack_from("<I", packet, 52)[0],
    }

# """
# DECODIO-RED Binary FFT Packet Parser
# """

# from datetime import datetime, timezone
# import struct
# import zlib
# from typing import Any, Dict, List

# HEADER_SIZE = 56


# def parse_header(packet: bytes) -> Dict[str, Any]:
#     if len(packet) < HEADER_SIZE:
#         raise ValueError("Packet smaller than FFT header")

#     return {
#         "packet_length": struct.unpack_from("<I", packet, 0)[0],
#         "header_length": struct.unpack_from("<I", packet, 4)[0],
#         "header_id": struct.unpack_from("<I", packet, 8)[0],
#         "packet_version": struct.unpack_from("<I", packet, 12)[0],
#         "device_id": struct.unpack_from("<I", packet, 16)[0],
#         "series_id": struct.unpack_from("<I", packet, 20)[0],
#         "mean": struct.unpack_from("<f", packet, 24)[0],
#         "range": struct.unpack_from("<f", packet, 28)[0],
#         "timestamp": struct.unpack_from("<q", packet, 32)[0],
#         "sample_rate": struct.unpack_from("<I", packet, 40)[0],
#         "center_frequency": struct.unpack_from("<q", packet, 44)[0],
#         "visible_bandwidth": struct.unpack_from("<I", packet, 52)[0],
#     }


# def decompress_payload(compressed_data: bytes) -> bytes:
#     if not compressed_data:
#         return b""
#     try:
#         return zlib.decompress(compressed_data)
#     except zlib.error:
#         return compressed_data


# def calculate_frequency_axis(center_frequency: float, visible_bandwidth: float, num_bins: int) -> List[float]:
#     if num_bins <= 0:
#         return []
#     if num_bins == 1:
#         return [float(center_frequency)]

#     half_bw = visible_bandwidth / 2.0
#     start_freq = center_frequency - half_bw
#     step = visible_bandwidth / (num_bins - 1)

#     return [round(start_freq + i * step, 2) for i in range(num_bins)]


# def scale_int8_powers(raw_bins: bytes, mean: float, range_val: float) -> List[float]:
#     signed_vals = struct.unpack(f"{len(raw_bins)}b", raw_bins)
#     return [round(mean + (val / 128.0) * range_val, 2) for val in signed_vals]


# def parse_decodio_fft_packet(packet: bytes) -> Dict[str, Any]:
#     """
#     Main parser entry point for raw Decodio-RED binary FFT packets.
#     """
#     header = parse_header(packet)

#     header_len = max(header["header_length"], HEADER_SIZE)
#     packet_len = header["packet_length"]

#     compressed_payload = packet[header_len:packet_len] if packet_len > header_len else packet[header_len:]
#     raw_bins = decompress_payload(compressed_payload)

#     powers = scale_int8_powers(raw_bins, header["mean"], header["range"])
#     frequencies = calculate_frequency_axis(
#         center_frequency=float(header["center_frequency"]),
#         visible_bandwidth=float(header["visible_bandwidth"]),
#         num_bins=len(powers),
#     )

#     ts_raw = header["timestamp"]
#     if ts_raw > 1e12:
#         ts_sec = ts_raw / 1000.0 if ts_raw < 1e15 else ts_raw / 1000000.0
#     else:
#         ts_sec = float(ts_raw)

#     try:
#         formatted_ts = datetime.fromtimestamp(ts_sec, timezone.utc).isoformat()
#     except (OverflowError, OSError, ValueError):
#         formatted_ts = datetime.now(timezone.utc).isoformat()

#     return {
#         "device_id": header["device_id"],
#         "series_id": header["series_id"],
#         "timestamp": formatted_ts,
#         "center_frequency": header["center_frequency"],
#         "visible_bandwidth": header["visible_bandwidth"],
#         "sample_rate": header["sample_rate"],
#         "mean": header["mean"],
#         "range": header["range"],
#         "frequencies": frequencies,
#         "powers": powers,
#     }
