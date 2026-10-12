"""Apply licensing schema explicitly; no app startup or operational imports."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import create_engine, text
from app.config import settings

url = settings.SYNC_DATABASE_URL or settings.DATABASE_URL.replace('+asyncpg', '+psycopg2')
engine = create_engine(url)
with engine.begin() as connection:
    connection.execute(text((Path(__file__).resolve().parents[1] / 'app/licensing/schema.sql').read_text()))
engine.dispose()
print('Licensing schema and quota triggers installed.')
