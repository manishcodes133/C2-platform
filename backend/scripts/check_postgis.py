import psycopg2
conn = psycopg2.connect(host='localhost', port=5432, dbname='c2db', user='c2user', password='postgres')
cur = conn.cursor()
try:
    cur.execute("SELECT PostGIS_Version()")
    print("PostGIS:", cur.fetchone()[0])
except Exception as e:
    print("PostGIS NOT available:", e)
cur.execute("SELECT version()")
print("PG:", cur.fetchone()[0][:50])
cur.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
print("Tables:", cur.fetchone()[0])
conn.close()
