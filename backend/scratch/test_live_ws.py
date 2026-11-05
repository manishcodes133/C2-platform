import asyncio
import json
import websockets

async def check_stream():
    url = "ws://127.0.0.1:8000/anti-drone/ws/multi-radar"
    print(f"Connecting to {url}...")
    try:
        async with websockets.connect(url) as ws:
            print("Connected to WebSocket successfully!")
            for i in range(3):
                msg = await asyncio.wait_for(ws.recv(), timeout=5.0)
                data = json.loads(msg)
                data = json.loads(msg)
                msg_type = data.get("type")
                total = data.get("total_targets", 0)
                data_map = data.get("data", {})
                print(f"[WS] Message {i+1}: type={msg_type}, total_targets={total}, keys={list(data_map.keys())}")
                for k, v in data_map.items():
                    if v:
                        print(f"     Radar '{k}': {len(v)} targets (sample: {v[0].get('track_id')}, lat={v[0].get('lat')}, lon={v[0].get('lon')})")
    except Exception as e:
        print("WS Error:", e)

if __name__ == "__main__":
    asyncio.run(check_stream())
