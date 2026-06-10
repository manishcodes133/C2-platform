"""Fix alembic_version table to point to the only existing migration."""
import psycopg2

conn = psycopg2.connect(host='localhost', port=5432, dbname='c2db', user='c2user', password='postgres')
conn.autocommit = True
cur = conn.cursor()

cur.execute("SELECT * FROM alembic_version")
print("Before:", cur.fetchall())

cur.execute("TRUNCATE alembic_version")
cur.execute("INSERT INTO alembic_version (version_num) VALUES ('72a5331106cc')")

cur.execute("SELECT * FROM alembic_version")
print("After:", cur.fetchall())

conn.close()
print("Done.")
