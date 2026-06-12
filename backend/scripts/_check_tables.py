import psycopg2
conn = psycopg2.connect(host='localhost', port=5432, dbname='c2db', user='c2user', password='postgres')
cur = conn.cursor()
cur.execute("SELECT version()")
print("PG:", cur.fetchone()[0][:50])
cur.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
tables = [r[0] for r in cur.fetchall()]
print(f"Tables ({len(tables)}):", tables[:15], "..." if len(tables) > 15 else "")
print("Has users:", "users" in tables)
print("Has roles:", "roles" in tables)
print("Has assets:", "assets" in tables)
conn.close()
