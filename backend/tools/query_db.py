import asyncio
import httpx
from httpx import AsyncClient
from app.main import app

async def main():
    print("=" * 80)
    print("Verifying /api/receiver-locations endpoint via test client")
    print("-" * 80)
    
    async with AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/api/receiver-locations")
        print(f"Status Code: {res.status_code}")
        if res.status_code == 200:
            print("Successfully retrieved receiver locations:")
            data = res.json()
            for item in data:
                print(f"  Name: {item.get('name')}, Type: {item.get('receiver_type')}, Status: {item.get('status')}, Lat: {item.get('latitude')}, Lng: {item.get('longitude')}")
        else:
            print(f"Failed to fetch receiver locations: {res.text}")
            
    print("=" * 80)

if __name__ == "__main__":
    asyncio.run(main())
