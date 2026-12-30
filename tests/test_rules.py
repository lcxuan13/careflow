"""不需資料庫的後端規則測試"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / 'server'))
import rules  # noqa: E402

PEN = {'allergyStatus': '有過敏', 'allergy': 'Penicillin（皮疹）'}

def test_allergy_levels():
    assert rules.allergy_level(PEN, 'Augmentin 1g') == 'block'
    assert rules.allergy_level(PEN, 'Cefazolin 1g') == 'warn'
    assert rules.allergy_level({'allergyStatus': '有過敏', 'allergy': 'sulfa'}, 'magnesium sulfate') is None

def test_high_alert_is_decided_by_server():
    todo = dict(id='t', patientId='p', orderId='o', type='給藥', title='Clexane 40mg SC', status='待執行', dueAt='2026-01-01 08:00', highAlert=False)
    patient = dict(allergyStatus='無已知過敏', orders=[dict(id='o', status='已確認')])
    done = dict(todo, status='已完成', admin=dict(outcome='已給', at='2026-01-01 08:00', by='n1'))
    with pytest.raises(rules.Rejected):
        rules.todo({'id': 'n1'}, todo, done, patient, lambda *_: None)

def test_vitals_cannot_be_rewritten():
    old = dict(vitalsHistory=[dict(id='v', hr=150)])
    with pytest.raises(rules.Rejected):
        rules.patient({'role': 'nurse'}, old, dict(vitalsHistory=[dict(id='v', hr=80)]))

def test_dose_limits():
    orders = [dict(id='a', drug='Acetaminophen', dose='1 g', freq='q6h', prn=True),
              dict(id='b', drug='Panadol', dose='500mg', freq='QID')]
    patient = dict(orders=orders)
    gave = lambda i, o, at: dict(id=i, orderId=o, patientId='p', admin=dict(outcome='已給', at=at))
    new = dict(id='x', patientId='p')
    assert '間隔' in rules.dose_problem(patient, [gave('1', 'b', '2026-01-01 08:00')], new, orders[0], '2026-01-01 10:00')
    four = [gave(str(h), 'a', f'2026-01-01 {h:02d}:00') for h in (0, 6, 12, 18)]
    assert '4000' in rules.dose_problem(patient, four, new, orders[1], '2026-01-01 22:00')
    assert rules.dose_problem(patient, four, new, orders[0], '2026-01-02 00:00') is None

def test_frequency_parsing():
    cases = {'QD': 24, 'q.d.': 24, 'BID PC': 12, 'TIDAC': 8, 'QID': 6, 'TID PC + HS': 6, 'HS': 24, 'QOD': 48, 'q6h': 6, 'AC': 0, 'STAT': 0}
    for freq, hours in cases.items():
        assert rules.freq_hours(freq) == hours, freq
