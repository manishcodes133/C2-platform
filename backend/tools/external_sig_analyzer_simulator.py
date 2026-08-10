# import asyncio
# import json
# import logging
# from datetime import datetime, timezone

# logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
# logger = logging.getLogger("external_simulator")

# import sys

# HOST = "127.0.0.1"
# PORT = 12345
# if len(sys.argv) > 1:
#     try:
#         PORT = int(sys.argv[1])
#     except ValueError:
#         pass

# DELIMITER = b"\xfe\xff"


# async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
#     addr = writer.get_extra_info('peername')
#     logger.info(f"Client connected: {addr}")
#     try:
#         stream_id = 100
#         while True:
#             # 1. Send modifyStream
#             modify_payload = {
#                 "command": "modifyStream",
#                 "StreamId": stream_id,
#                 "DeviceId": 1,
#                 "Frequency": 433000000 + (stream_id % 5) * 100000,
#                 "ModeId": 1,  # TETRA
#                 "SR": 250000,
#                 "BW": 200000,
#                 "ChannelStatus": "ACTIVE",
#                 "Power": -50.0 - (stream_id % 10),
#                 "Running": True,
#                 "Label": f"Simulated Tetra Stream {stream_id}",
#                 "TimeStamp": datetime.now(timezone.utc).isoformat()
#             }
#             logger.info(f"Sending modifyStream for StreamId={stream_id}")
#             writer.write(json.dumps(modify_payload).encode("utf-8") + DELIMITER)
#             await writer.drain()

#             await asyncio.sleep(0.5)

#             # 2. Send callInfo to enrich
#             call_payload = {
#                 "command": "callInfo",
#                 "StreamId": stream_id,
#                 "DeviceId": 1,
#                 "Frequency": 433000000 + (stream_id % 5) * 100000,
#                 "Label": f"Enriched Tetra Call {stream_id}",
#                 "TimeStamp": datetime.now(timezone.utc).isoformat(),
#                 "Status": "ACTIVE",
#                 "Source": "12345",
#                 "Destination": "67890",
#                 "Encryption": "NONE",
#                 "Length": "00:05.120"
#             }
#             logger.info(f"Sending callInfo for StreamId={stream_id}")
#             writer.write(json.dumps(call_payload).encode("utf-8") + DELIMITER)
#             await writer.drain()

#             # Cycle stream ID
#             stream_id = (stream_id + 1) if stream_id < 105 else 100
#             await asyncio.sleep(2.0)
#     except (ConnectionResetError, BrokenPipeError):
#         logger.info(f"Client disconnected: {addr}")
#     except Exception as exc:
#         logger.error(f"Error handling client {addr}: {exc}")
#     finally:
#         writer.close()
#         try:
#             await writer.wait_closed()
#         except Exception:
#             pass


# async def main():
#     server = await asyncio.start_server(handle_client, HOST, PORT)
#     logger.info(f"External Signal Analyzer Simulator running on {HOST}:{PORT}")
#     async with server:
#         await server.serve_forever()


# if __name__ == "__main__":
#     try:
#         asyncio.run(main())
#     except KeyboardInterrupt:
#         logger.info("Simulator stopped.")
