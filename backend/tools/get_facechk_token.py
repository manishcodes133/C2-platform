import sys
import asyncio
from pathlib import Path

# Add backend directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.modules.access_control.client import FaceChkClient, FaceChkError

async def main():
    if len(sys.argv) < 3:
        print("Usage: py -3 backend/tools/get_facechk_token.py <USERNAME> <PASSWORD>")
        sys.exit(1)

    username = sys.argv[1]
    password = sys.argv[2]

    print(f"Logging into FaceChk as '{username}'...")
    async with FaceChkClient() as client:
        try:
            token = await client.login(username, password)
            print("\n✅ LOGIN SUCCESSFUL!")
            print(f"\nFACECHK_TOKEN={token}\n")
            print("You can copy the line above into backend/.env!")
        except FaceChkError as e:
            print(f"\n❌ LOGIN FAILED: {e}")

if __name__ == "__main__":
    asyncio.run(main())
