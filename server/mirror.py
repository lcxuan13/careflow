"""把有變動的紀錄寫進關聯式資料表。"""

def dt(value):
    return value or None

def num(value):
    return None if value in (None, '', '-') else value

def upsert(cur, table, row):
    cols = ','.join(row)
    updates = ','.join(f'{c}=VALUES({c})' for c in row)
    # 表名與欄位名只來自本檔案，值一律用參數傳入
    cur.execute(f"INSERT INTO {table} ({cols}) VALUES ({','.join(['%s'] * len(row))}) ON DUPLICATE KEY UPDATE {updates}",
                list(row.values()))

def apply(cur, collection, rid, d):
    if collection == 'patients':
        upsert(cur, 'patients', dict(id=rid, chart_no=d['chartNo'], name=d['name'], bed_no=d.get('bedNo'), diagnosis=d.get('diagnosis'),
               allergy=d.get('allergy'), nurse_id=d.get('nurseId'), active=not (d.get('archived') or d.get('voided'))))
        for v in d.get('vitalsHistory', []):
            upsert(cur, 'vitals', dict(patient_id=rid, id=v['id'], measured_at=dt(v.get('time')), temp=num(v.get('temp')), hr=num(v.get('hr')),
                   rr=num(v.get('rr')), bp=v.get('bp'), spo2=num(v.get('spo2')), avpu=v.get('avpu'), voided=bool(v.get('voided'))))
        for lab in d.get('labs', []):
            upsert(cur, 'lab_results', dict(patient_id=rid, id=lab['id'], code=lab.get('code'), item=lab.get('item'), value=num(lab.get('value')),
                   collected_at=dt(lab.get('time')), notified_at=dt((lab.get('notify') or {}).get('at')), voided=bool(lab.get('voided'))))
    elif collection == 'todos':
        upsert(cur, 'todos', dict(id=rid, patient_id=d['patientId'], title=d['title'], type=d.get('type'), due_at=dt(d.get('dueAt')),
               nurse_id=d.get('nurseId'), status=d['status']))
    elif collection == 'handovers':
        if d is None:
            cur.execute('DELETE FROM handovers WHERE id = %s', (rid,))
        else:
            upsert(cur, 'handovers', dict(id=rid, from_id=d['fromId'], to_id=d['toId'], sent_at=dt(d.get('sentAt')), accepted_at=dt(d.get('time'))))
