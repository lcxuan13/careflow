"""後端驗證：前端擋得住的，後端也要再擋一次。"""
import json
import re
from datetime import datetime, timedelta
from pathlib import Path

ALLERGY = json.loads((Path(__file__).parent.parent / 'src' / 'domain' / 'allergy.json').read_text(encoding='utf-8'))
HIGH_ALERT = json.loads((Path(__file__).parent.parent / 'src' / 'domain' / 'highalert.json').read_text(encoding='utf-8'))
MED = json.loads((Path(__file__).parent.parent / 'src' / 'domain' / 'medlimits.json').read_text(encoding='utf-8'))
LIMITS = {'chartNo': 30, 'name': 50, 'bedNo': 20, 'diagnosis': 200, 'allergy': 200, 'title': 200, 'attending': 50}
NAMES = {'chartNo': '病歷號', 'name': '姓名', 'bedNo': '床號', 'diagnosis': '診斷', 'allergy': '過敏', 'title': '待辦名稱', 'attending': '主治醫師'}
REQUIRED = {'patients': ('chartNo', 'name'), 'todos': ('patientId', 'title', 'status', 'dueAt'), 'handovers': ('fromId', 'toId', 'sentAt', 'items')}
TIME = re.compile(r'\d{4}-\d\d-\d\d \d\d:\d\d')

class Rejected(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.code = code

def check(ok, message, code=400):
    if not ok:
        raise Rejected(message, code)

def is_high_alert(text):
    return any(w in (text or '').lower() for w in HIGH_ALERT)

def has_word(text, word):
    # sulfa 不可比中 sulfate
    return bool(re.search(r'sulfa(?!t)', text)) if word == 'sulfa' else word in text

def allergy_level(patient, text):
    """'block' 不可開立；'warn' 交叉過敏，需理由；None 無衝突"""
    if patient.get('allergyStatus') != '有過敏':
        return None
    cleaned = re.sub(r'[（(][^）)]*[）)]?', ' ', (patient.get('allergy') or '').lower())
    mine = [a for a in (re.sub(r'過敏.*$', '', x).strip() for x in re.split(r'[、,，;；/+\n]+|\s{2,}', cleaned)) if len(a) > 1]
    text = text.lower()
    table = ALLERGY['classes']
    matches = lambda t, name: any(has_word(t, k) for k in table[name])
    classes = [c for c in table if any(matches(a, c) for a in mine)]
    if any(matches(text, c) for c in classes) or any(has_word(text, a) for a in mine):
        return 'block'
    for a, b in ALLERGY['cross']:
        other = b if a in classes else a if b in classes else None
        if other and matches(text, other):
            return 'warn'
    return None

def allergy_blocked(patient, text):
    return allergy_level(patient, text) == 'block'

def order_text(order):
    return ' '.join(str(order.get(k) or '') for k in ('drug', 'dose', 'route', 'freq', 'text'))

def is_apap(drug):
    return any(w in (drug or '').lower() for w in ALLERGY['classes']['乙醯胺酚'])

def dose_mg(dose):
    m = re.fullmatch(r'(\d+(?:\.\d+)?)\s*(mg|g)', (dose or '').strip(), re.I)
    return float(m[1]) * (1000 if m[2].lower() == 'g' else 1) if m else None

def freq_hours(freq):
    """與 meds.js 的 freqHours 相同"""
    f = re.sub(r'(qid|tid|bid|qd)(ac|pc)', r'\1 \2', (freq or '').lower().replace('.', ''))
    q = re.search(r'q\s*(\d+)\s*h', f)
    if q and int(q[1]):
        return int(q[1])
    if re.search(r'\bqod\b', f):
        return 48
    if re.search(r'\b(qw|biw|tiw)\b', f):
        return 0
    word = re.search(r'\b(qid|tid|bid|qd|daily|qn)\b', f)
    times = (MED['perDay'].get(word[1], 1) if word else 0) + (1 if re.search(r'\bhs\b', f) else 0)
    return 24 / times if times else 0

def min_hours(order):
    hours = freq_hours(order.get('freq'))
    return hours if order.get('prn') else hours * MED['scheduledRatio']

def dose_problem(patient_data, todos, todo_data, order, at, early_reason=''):
    """與 src/domain/meds.js 的 doseProblem 同一套規則"""
    orders = by_id(patient_data.get('orders'))
    when = lambda t: datetime.strptime(t, '%Y-%m-%d %H:%M')
    given = [(when(t['admin']['at']), orders[t['orderId']], t['admin']['at']) for t in todos
             if t['id'] != todo_data['id'] and t.get('patientId') == todo_data['patientId']
             and (t.get('admin') or {}).get('outcome') == '已給' and t.get('orderId') in orders]
    now, drug = when(at), (order.get('drug') or '').lower()
    if (order.get('freq') or '').strip().lower() in ('stat', 'once') and any(o['id'] == order['id'] for _, o, _ in given):
        return '單次醫囑（STAT／ONCE）已給過'
    hours = min_hours(order)
    for t, other, text in given:
        name = (other.get('drug') or '').lower()
        excused = str(early_reason).strip() and not order.get('prn') and other['id'] == order['id']
        if not excused and (name == drug or (is_apap(name) and is_apap(drug))) and abs(now - t) < timedelta(hours=hours):
            return f'與另一次給藥（{text}）間隔未滿 {hours:g} 小時'
    if not is_apap(drug):
        return None
    doses = [(t, dose_mg(o.get('dose')) or 0) for t, o, _ in given if is_apap(o.get('drug'))]
    doses.append((now, dose_mg(order.get('dose')) or 0))
    day = timedelta(hours=24)
    for end, _ in doses:
        if timedelta(0) <= end - now < day and sum(mg for t, mg in doses if timedelta(0) <= end - t < day) > MED['acetaminophenMaxMg']:
            return f"Acetaminophen 24 小時總量會超過 {MED['acetaminophenMaxMg']} mg"
    return None

def by_id(rows):
    return {x['id']: x for x in rows or []}

def shape(collection, data):
    check(isinstance(data, dict), '資料格式錯誤')
    check(len(json.dumps(data, ensure_ascii=False)) < 500_000, '單筆資料過大')
    for field in REQUIRED.get(collection, ()):
        check(data.get(field), f'缺少必填欄位：{NAMES.get(field, field)}')
    for field, limit in LIMITS.items():
        check(len(str(data.get(field) or '')) <= limit, f'{NAMES[field]}最多 {limit} 個字')

def patient(user, old, new):
    old = old or {}
    for key, label in (('labs', '檢驗'), ('vitalsHistory', '生命徵象'), ('orders', '醫囑'), ('exams', '檢查'), ('timeline', '時間軸')):
        check(set(by_id(old.get(key))) <= set(by_id(new.get(key))), f'{label}紀錄不可刪除，只能作廢或停用', 403)
    vitals = by_id(new.get('vitalsHistory'))
    for vid, prev in by_id(old.get('vitalsHistory')).items():
        now = vitals[vid]
        check({k: v for k, v in prev.items() if k != 'voided'} == {k: v for k, v in now.items() if k != 'voided'}
              and (not prev.get('voided') or prev['voided'] == now.get('voided')), '生命徵象不可修改，請作廢後重新輸入', 403)
    before = by_id(old.get('orders'))
    for oid, order in by_id(new.get('orders')).items():
        prev = before.get(oid)
        if prev:
            for k in ('kind', 'drug', 'dose', 'route', 'freq', 'prn', 'text', 'by', 'at'):
                check(prev.get(k) == order.get(k), '醫囑內容不可修改，請停用後重開', 403)
            if prev.get('status') != order.get('status'):
                check(user['role'] == 'doctor' and prev.get('status') != '已停用', '只有醫師能補簽或停用醫囑', 403)
        else:
            check(order.get('status') == ('已確認' if user['role'] == 'doctor' else '待醫師補簽'), '醫囑狀態與身分不符', 403)
            check(order.get('by'), '請填開立醫師')
            level = allergy_level(new, order_text(order)) if order.get('kind') == '藥物' else None
            check(level != 'block', '藥物與過敏紀錄衝突')
            check(level != 'warn' or str(order.get('override') or '').strip(), '可能交叉過敏，需填寫使用理由')

def todo(user, old, new, patient_data, witness_of, others=()):
    check(patient_data is not None, '找不到病人')
    check(TIME.fullmatch(new['dueAt']), '期限格式錯誤')
    if old:
        check(old.get('status') not in ('已完成', '已取消', '未給藥'), '已結束的待辦不可修改', 409)
        check((old.get('type') == '給藥') == (new.get('type') == '給藥'), '待辦不可改成或改離給藥類型')
    if new.get('type') != '給藥':
        return
    if old:
        # 藥物、病人、高警訊標記建立後不可改，避免繞過覆核
        check(all(old.get(k) == new.get(k) for k in ('patientId', 'orderId', 'title', 'highAlert')), '給藥內容不可修改', 403)
    if not old or new.get('status') == '已完成':
        order = by_id(patient_data.get('orders')).get(new.get('orderId'))
        check(order and order.get('status') != '已停用', '給藥須對應有效醫囑', 403)
    if not old:
        check(patient_data.get('allergyStatus') in ('有過敏', '無已知過敏'), '給藥前須先記錄過敏狀態')
        check(not allergy_blocked(patient_data, new['title']), '藥物與過敏紀錄衝突')
    if new.get('status') == '已完成':
        record = new.get('admin') or {}
        check(record.get('outcome') == '已給' and record.get('at') and record.get('by') == user['id'], '缺少給藥紀錄')
        check(not allergy_blocked(patient_data, new['title']), '藥物與過敏紀錄衝突')
        check(TIME.fullmatch(str(record['at'])), '給藥時間格式錯誤')
        problem = dose_problem(patient_data, others, new, by_id(patient_data.get('orders'))[new['orderId']], record['at'], record.get('earlyReason') or '')
        check(not problem, problem, 403)
        if new.get('highAlert') or is_high_alert(new['title']):
            witness = witness_of(record.get('witnessToken'), new['id'])
            check(witness and witness != user['id'] and witness == record.get('witnessId'), '高警訊藥物須另一位護理師覆核', 403)

def handover(user, old, new):
    if old is None:
        check(user['role'] == 'nurse' and new['fromId'] == user['id'] and new['toId'] != user['id'], '只能送出自己的交班', 403)
        check(not new.get('time'), '交班需由接班者確認', 403)
    else:
        check(not old.get('time'), '已完成的交班不可修改', 403)
        check(new.get('time') and new['toId'] == user['id'], '須由接班護理師本人確認', 403)
        check(all(old.get(k) == new.get(k) for k in ('fromId', 'toId', 'sentAt', 'items', 'note')), '交班內容不可修改', 403)

def deletion(user, collection, old):
    if collection == 'checks':
        return
    check(collection == 'handovers' and old and not old.get('time') and user['id'] in (old['fromId'], old['toId']),
          '這筆紀錄不可刪除', 403)
