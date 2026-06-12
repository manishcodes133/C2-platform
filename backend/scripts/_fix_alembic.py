import psycopg2
conn = psycopg2.connect(host='localhost', port=5432, dbname='c2db', user='c2user', password='postgres')
conn.autocommit = True
cur = conn.cursor()
cur.execute("TRUNCATE alembic_version")
cur.execute("INSERT INTO alembic_version (version_num) VALUES ('b2c3d4e5f6a7')")
cur.execute("SELECT * FROM alembic_version")
print("Fixed:", cur.fetchall())
conn.close()
