import psycopg2
conn = psycopg2.connect(host='localhost', port=5432, dbname='c2db', user='c2user', password='postgres')
cur = conn.cursor()
cur.execute("SELECT version()")
print("Version:", cur.fetchone()[0][:60])
cur.execute("SELECT * FROM alembic_version")
print("alembic_version:", cur.fetchall())
conn.close()
