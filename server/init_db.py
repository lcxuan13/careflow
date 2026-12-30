"""建立資料表與示範帳號。用法：python server/init_db.py"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from werkzeug.security import generate_password_hash
import mirror
from db import connect

USERS = [('n1', 'lin', '林護理師', 'nurse', True), ('n2', 'chen', '陳護理師', 'nurse', False),
         ('n3', 'wang', '王護理師', 'nurse', False), ('d1', 'dr', '王醫師', 'doctor', False)]

def load_demo(cur):
    root = Path(__file__).parent.parent
    out = subprocess.run(['node', str(root / 'scripts' / 'seed.mjs')], capture_output=True, check=True, encoding='utf-8').stdout
    order = ['patients', 'todos', 'handovers', 'checks', 'meta']
    for r in sorted(json.loads(out), key=lambda r: order.index(r['c'])):
        cur.execute('INSERT IGNORE INTO records VALUES (%s,%s,1,%s)', (r['c'], r['id'], json.dumps(r['data'], ensure_ascii=False)))
        if cur.rowcount and r['c'] in ('patients', 'todos', 'handovers'):
            mirror.apply(cur, r['c'], r['id'], r['data'])

def init(demo=False, reset=False):
    name = os.getenv('CAREFLOW_DB_NAME', 'careflow4')
    if not re.fullmatch(r'\w+', name):
        raise SystemExit('資料庫名稱只能用英數與底線')
    password = os.getenv('CAREFLOW_DEMO_PASSWORD', 'demo1234')
    db = connect(database=False)
    with db.cursor() as cur:
        cur.execute(f'CREATE DATABASE IF NOT EXISTS {name} CHARACTER SET utf8mb4')
        cur.execute(f'USE {name}')
        sql = (Path(__file__).parent.parent / 'db' / 'schema.sql').read_text(encoding='utf-8')
        sql = re.sub(r'^--.*$', '', sql, flags=re.M)
        for statement in filter(str.strip, sql.split(';')):
            cur.execute(statement)
        if reset:
            for table in ('vitals', 'lab_results', 'todos', 'handovers', 'patients', 'records', 'audit_log'):
                cur.execute(f'DELETE FROM {table}')
        for uid, username, display, role, admin in USERS:
            cur.execute('INSERT IGNORE INTO users VALUES (%s,%s,%s,%s,%s,%s)',
                        (uid, username, display, role, admin, generate_password_hash(password)))
        if demo:
            load_demo(cur)
    db.commit()
    db.close()

if __name__ == '__main__':
    init(demo='--demo' in sys.argv, reset='--reset' in sys.argv)
    print('完成。示範帳號：lin（護理長）、chen、wang、dr（醫師）')
