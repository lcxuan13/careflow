import json
import os
import secrets
import time

import pymysql
from flask import Flask, jsonify, request, session
from itsdangerous import BadSignature, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import mirror
import rules
from db import connect
from rules import Rejected, check

app = Flask(__name__)
app.config.update(SECRET_KEY=os.getenv('CAREFLOW_SECRET_KEY') or secrets.token_hex(32),
                  SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Strict', MAX_CONTENT_LENGTH=5 * 1024 * 1024)
ORDER = {'patients': 0, 'todos': 1, 'handovers': 2, 'checks': 3, 'meta': 4}
failures = {}

def witness_signer():
    return URLSafeTimedSerializer(app.config['SECRET_KEY'], salt='witness')

def witness_of(token, todo_id):
    try:
        data = witness_signer().loads(token or '', max_age=600)
    except BadSignature:
        return None
    return data['user'] if data['todo'] == todo_id else None

def query(sql, args=()):
    db = connect()
    try:
        with db.cursor(pymysql.cursors.DictCursor) as cur:
            cur.execute(sql, args)
            return cur.fetchall()
    finally:
        db.close()

def public(u):
    return dict(id=u['id'], name=u['name'], role=u['role'], admin=bool(u['is_admin']))

def current_user():
    rows = query('SELECT * FROM users WHERE id = %s', (session.get('uid'),))
    check(rows, '請先登入', 401)
    return public(rows[0])

def verify_password(username, password):
    """同一帳號一分鐘內錯 5 次就暫停"""
    now = time.time()
    recent = [t for t in failures.get(username, []) if now - t < 60]
    check(len(recent) < 5, '嘗試次數過多，請一分鐘後再試', 429)
    rows = query('SELECT * FROM users WHERE username = %s', (username,))
    if not rows or not check_password_hash(rows[0]['password_hash'], password):
        failures[username] = recent + [now]
        raise Rejected('帳號或密碼錯誤', 401)
    return public(rows[0])

def body():
    data = request.get_json(silent=True)
    check(isinstance(data, dict), '資料格式錯誤')
    return data

@app.errorhandler(Rejected)
def rejected(e):
    return jsonify(error=str(e)), e.code

@app.post('/api/login')
def login():
    data = body()
    user = verify_password(str(data.get('username', '')), str(data.get('password', '')))
    session.clear()
    session['uid'] = user['id']
    return jsonify(user=user)

@app.post('/api/logout')
def logout():
    body()
    session.clear()
    return jsonify(ok=True)

@app.get('/api/me')
def me():
    return jsonify(user=current_user())

@app.get('/api/users')
def users():
    current_user()
    return jsonify(users=[public(u) for u in query('SELECT * FROM users ORDER BY id')])

@app.post('/api/users')
def add_user():
    check(current_user()['admin'], '只有護理長可以新增帳號', 403)
    d = body()
    username, name, password = (str(d.get(k, '')).strip() for k in ('username', 'name', 'password'))
    check(3 <= len(username) <= 30 and 0 < len(name) <= 50 and len(password) >= 8, '帳號至少 3 字、密碼至少 8 字')
    role = d.get('role') if d.get('role') in ('nurse', 'doctor') else 'nurse'
    db = connect()
    try:
        with db.cursor() as cur:
            cur.execute('INSERT INTO users VALUES (%s,%s,%s,%s,FALSE,%s)',
                        ('u-' + secrets.token_hex(6), username, name, role, generate_password_hash(password)))
        db.commit()
    except pymysql.err.IntegrityError:
        raise Rejected('帳號已存在', 409)
    finally:
        db.close()
    return jsonify(ok=True)

@app.post('/api/witness')
def witness():
    """高警訊藥物雙人覆核：第二位護理師輸入自己的帳密，取得只對這筆給藥有效的憑證"""
    user, d = current_user(), body()
    other = verify_password(str(d.get('username', '')), str(d.get('password', '')))
    check(other['id'] != user['id'] and other['role'] == 'nurse', '須由另一位護理師覆核', 403)
    return jsonify(user=other, token=witness_signer().dumps({'user': other['id'], 'todo': d.get('todoId')}))

@app.get('/api/records')
def get_records():
    current_user()
    rows = query('SELECT collection, id, v, data FROM records')
    return jsonify(records=[dict(c=r['collection'], id=r['id'], v=r['v'], data=json.loads(r['data'])) for r in rows])

@app.get('/api/audit')
def audit():
    current_user()
    rows = query('SELECT a.seq, a.at, u.name AS user, a.action, a.collection, a.record_id AS id, a.detail '
                 'FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.seq DESC LIMIT 50')
    return jsonify(entries=[dict(r, at=r['at'].strftime('%Y-%m-%d %H:%M')) for r in rows])

def describe(old, new):
    if not old or not new:
        return ''
    return '變更欄位：' + '、'.join(sorted(k for k in set(old) | set(new) if old.get(k) != new.get(k)))[:480]

@app.post('/api/changes')
def save_changes():
    """整批變更在同一個交易內：全部成功或全部不存"""
    user = current_user()
    changes = body().get('changes')
    check(isinstance(changes, list) and 0 < len(changes) <= 200, '資料格式錯誤')
    check(all(isinstance(c, dict) and c.get('c') in ORDER and isinstance(c.get('id'), str) and len(c['id']) <= 190
              and isinstance(c.get('base'), int) for c in changes), '資料格式錯誤')
    changes.sort(key=lambda c: ORDER[c['c']])
    db = connect()
    try:
        with db.cursor() as cur:
            cur.execute('SELECT id FROM save_lock FOR UPDATE')
            cur.execute("SELECT collection, id, v, data FROM records")
            current = {(c, i): (v, json.loads(d)) for c, i, v, d in cur.fetchall()}
            conflicts = [f"{c['c']}/{c['id']}" for c in changes if current.get((c['c'], c['id']), (0, None))[0] != c['base']]
            if conflicts:
                return jsonify(error='conflict', keys=conflicts), 409
            after = {k: v[1] for k, v in current.items()}
            after.update({(c['c'], c['id']): c['data'] for c in changes})
            versions = {}
            for change in changes:
                c, rid, new = change['c'], change['id'], change['data']
                old = current.get((c, rid), (0, None))[1]
                if new is None:
                    rules.deletion(user, c, old)
                    cur.execute('DELETE FROM records WHERE collection = %s AND id = %s', (c, rid))
                else:
                    rules.shape(c, new)
                    if c in ('patients', 'todos', 'handovers'):
                        check(new.get('id') == rid, '紀錄編號不符')
                    if c == 'patients':
                        rules.patient(user, old, new)
                        if not (new.get('archived') or new.get('voided')):
                            others = [p for (col, i), p in after.items() if col == 'patients' and i != rid and p
                                      and not (p.get('archived') or p.get('voided'))]
                            check(all(p['chartNo'].lower() != new['chartNo'].lower() for p in others), '病歷號重複', 409)
                            check(not new.get('bedNo') or all(p.get('bedNo') != new['bedNo'] for p in others), '床號已有病人使用', 409)
                    elif c == 'todos':
                        rules.todo(user, old, new, after.get(('patients', new['patientId'])), witness_of,
                                   [t for (col, _), t in after.items() if col == 'todos' and t])
                    elif c == 'handovers':
                        rules.handover(user, old, new)
                    versions[f'{c}/{rid}'] = change['base'] + 1
                    cur.execute('REPLACE INTO records VALUES (%s,%s,%s,%s)', (c, rid, change['base'] + 1, json.dumps(new, ensure_ascii=False)))
                mirror.apply(cur, c, rid, new) if c in ('patients', 'todos', 'handovers') else None
                if c != 'checks':
                    action = '刪除' if new is None else '修改' if old else '新增'
                    cur.execute('INSERT INTO audit_log (user_id, action, collection, record_id, detail) VALUES (%s,%s,%s,%s,%s)',
                                (user['id'], action, c, rid, describe(old, new)))
        db.commit()
        return jsonify(versions=versions)
    except Rejected:
        raise
    except Exception:
        app.logger.exception('save failed')
        return jsonify(error='伺服器儲存失敗'), 500
    finally:
        db.close()  # 未 commit 的交易會自動取消

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000)
