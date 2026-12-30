"""需要可用的 MySQL／MariaDB。會使用獨立的 careflow_test 資料庫並清空它。"""
import os
import sys
from pathlib import Path

import pytest

os.environ['CAREFLOW_DB_NAME'] = 'careflow_test'
sys.path.insert(0, str(Path(__file__).parent.parent / 'server'))
import app as server  # noqa: E402
import init_db  # noqa: E402

@pytest.fixture(autouse=True)
def fresh_db():
    init_db.init(demo=True, reset=True)
    server.failures.clear()

def client(username='lin'):
    c = server.app.test_client()
    assert c.post('/api/login', json={'username': username, 'password': 'demo1234'}).status_code == 200
    return c

def record(c, key):
    return next(r for r in c.get('/api/records').json['records'] if f"{r['c']}/{r['id']}" == key)

def save(c, *records):
    return c.post('/api/changes', json={'changes': [dict(c=r['c'], id=r['id'], base=r['v'], data=r['data']) for r in records]})

def test_requires_login():
    c = server.app.test_client()
    assert c.get('/api/records').status_code == 401
    assert c.post('/api/changes', json={'changes': []}).status_code == 401
    assert c.get('/api/audit').status_code == 401

def test_login_rate_limit():
    c = server.app.test_client()
    codes = [c.post('/api/login', json={'username': 'lin', 'password': 'x'}).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]

def test_stale_version_cannot_overwrite():
    a, b = client(), client('chen')
    mine, stale = record(a, 'patients/p1'), record(b, 'patients/p1')
    mine['data']['careNote'] = 'A 的紀錄'
    assert save(a, mine).status_code == 200
    stale['data']['careNote'] = 'B 的舊畫面'
    assert save(b, stale).status_code == 409
    assert record(a, 'patients/p1')['data']['careNote'] == 'A 的紀錄'

def test_batch_is_atomic_and_field_limit():
    c = client()
    ok, bad = record(c, 'patients/p1'), record(c, 'patients/p2')
    ok['data']['careNote'] = '不應該被存'
    bad['data']['bedNo'] = 'X' * 40
    res = save(c, ok, bad)
    assert res.status_code == 400 and '床號' in res.json['error']
    assert record(c, 'patients/p1')['data']['careNote'] != '不應該被存'

def order(**extra):
    return dict(id='o9', kind='藥物', drug='Augmentin', dose='1g', route='IV', freq='q8h', by='王醫師', status='待醫師補簽', at='2026-01-01 08:00', **extra)

def test_allergy_blocked_on_server():
    c = client()
    p = record(c, 'patients/p1')
    p['data']['orders'].append(order())
    res = save(c, p)
    assert res.status_code == 400 and '過敏' in res.json['error']

def test_only_doctor_can_cosign():
    nurse, doctor = client(), client('dr')
    p = record(nurse, 'patients/p2')
    p['data']['orders'] = [dict(order(), drug='Cefazolin')]
    p['data']['allergyStatus'] = '無已知過敏'
    assert save(nurse, p).status_code == 200
    p = record(nurse, 'patients/p2')
    p['data']['orders'][0]['status'] = '已確認'
    assert save(nurse, p).status_code == 403
    assert save(doctor, p).status_code == 200

def test_clinical_records_cannot_be_deleted():
    c = client()
    p = record(c, 'patients/p1')
    p['data']['vitalsHistory'] = []
    assert save(c, p).status_code == 403
    assert c.post('/api/changes', json={'changes': [dict(c='patients', id='p1', base=1, data=None)]}).status_code == 403

def test_high_alert_needs_second_nurse():
    c = client('chen')
    t = record(c, 'todos/td3')
    t['data'].update(status='已完成', admin=dict(outcome='已給', at='2026-01-01 08:00', by='n2'))
    assert save(c, t).status_code == 403
    assert c.post('/api/witness', json={'username': 'chen', 'password': 'demo1234', 'todoId': 'td3'}).status_code == 403
    w = c.post('/api/witness', json={'username': 'wang', 'password': 'demo1234', 'todoId': 'td3'}).json
    t['data']['admin'].update(witnessId=w['user']['id'], witnessToken=w['token'])
    assert save(c, t).status_code == 200

def test_handover_only_receiver_can_accept():
    lin, chen = client(), client('chen')
    h = dict(c='handovers', id='h1', v=0, data=dict(id='h1', fromId='n1', toId='n2', sentAt='2026-01-01 15:00', items=[{'patientId': 'p1'}]))
    assert save(lin, h).status_code == 200
    h = record(lin, 'handovers/h1')
    h['data']['time'] = '2026-01-01 15:10'
    assert save(lin, h).status_code == 403
    assert save(chen, h).status_code == 200

def test_audit_written_by_server():
    c = client()
    p = record(c, 'patients/p1')
    p['data']['careNote'] = '新照護重點'
    save(c, p)
    entry = c.get('/api/audit').json['entries'][0]
    assert entry['user'] == '林護理師' and 'careNote' in entry['detail']

def test_cannot_drop_high_alert_flag():
    c = client('chen')
    t = record(c, 'todos/td3')
    t['data'].update(highAlert=False, status='已完成', admin=dict(outcome='已給', at='2026-01-01 08:00', by='n2'))
    assert save(c, t).status_code == 403
