// 示範資料：時間一律相對於「現在」，任何一天打開都是合理的情境。全部為虛構
import { later, today } from './domain/time.js';
import { latestFrom } from './domain/vitals.js';

export const SHIFTS = [
  { id: 'morning', name: '早班', time: '07:00 - 15:00', next: 'evening' },
  { id: 'evening', name: '小夜班', time: '15:00 - 23:00', next: 'night' },
  { id: 'night', name: '大夜班', time: '23:00 - 07:00', next: 'morning' },
];
export const DEPARTMENTS = ['綜合內科病房', '外科病房', '復健病房'];
export const STATUSES = ['治療中', '等待檢查', '等待檢驗結果', '等待會診', '已完成'];
export const DEMO_USERS = [
  { id: 'n1', username: 'lin', name: '林護理師', role: 'nurse', admin: true },
  { id: 'n2', username: 'chen', name: '陳護理師', role: 'nurse', admin: false },
  { id: 'n3', username: 'wang', name: '王護理師', role: 'nurse', admin: false },
  { id: 'd1', username: 'dr', name: '王醫師', role: 'doctor', admin: false },
];

export function seed() {
  const day = (offset) => later(offset * 1440).slice(0, 10);
  const patient = (p, vit) => {
    const vitalsHistory = [{ id: `${p.id}-v1`, time: later(-90), by: '林護理師', ...vit }];
    return { visitDate: today(), attending: '王醫師', dnr: '全力急救', isolation: '無', labs: [], exams: [], orders: [], timeline: [],
      nurseId: 'n1', allergy: '', ...p, vitalsHistory, vitals: latestFrom(vitalsHistory) };
  };
  return {
    shift: 'morning', checks: {}, handovers: [],
    patients: [
      patient({ id: 'p1', chartNo: 'CF-000001', name: '張○明', age: 64, gender: '男', department: '綜合內科病房', bedNo: '8A-12', admissionDate: day(-2),
        chiefComplaint: '發燒、畏寒 2 天合併輕微喘', diagnosis: '疑似社區型肺炎', status: '治療中', allergyStatus: '有過敏', allergy: 'Penicillin（皮疹）',
        diet: '一般飲食', fallRisk: '中風險', pressureRisk: '低風險', tubeWound: '周邊靜脈導管', tubeDue: day(1), careNote: '監測血氧與呼吸型態',
        labs: [{ id: 'l1', code: 'WBC', item: 'WBC 白血球', value: 13.5, unit: '10³/μL', min: 4, max: 10, time: later(-80) },
          { id: 'l2', code: 'K', item: 'K 鉀', value: 4.1, unit: 'mmol/L', min: 3.5, max: 5.1, time: later(-80) }],
        orders: [{ id: 'o1', kind: '藥物', drug: 'Acetaminophen', dose: '500 mg', route: 'PO', freq: 'q6h', prn: true, status: '已確認', by: '王醫師', at: later(-200) }],
        exams: [{ id: 'e1', type: '影像', name: '胸部 X 光', scheduledAt: later(30), prep: '移除金屬物品', status: '已排程' }] },
        { temp: 38.4, hr: 98, rr: 22, bp: '132/84', spo2: 95, o2: '室內空氣', avpu: '清醒', pain: 2 }),
      patient({ id: 'p2', chartNo: 'CF-000002', name: '李○華', age: 42, gender: '女', department: '外科病房', bedNo: '7B-05', admissionDate: today(),
        chiefComplaint: '右下腹疼痛 6 小時', diagnosis: '疑似急性闌尾炎', status: '等待檢查', allergyStatus: '尚未詢問', diet: 'NPO 禁食', dnr: '',
        fallRisk: '低風險', pressureRisk: '低風險', careNote: '禁食中，已照會一般外科' },
        { temp: 37.6, hr: 86, rr: 18, bp: '118/76', spo2: 99, o2: '室內空氣', avpu: '清醒', pain: 3 }),
      patient({ id: 'p3', chartNo: 'CF-000003', name: '陳○英', age: 78, gender: '女', department: '綜合內科病房', bedNo: '8A-15', admissionDate: day(-5),
        chiefComplaint: '血糖控制不佳', diagnosis: '第二型糖尿病', status: '治療中', allergyStatus: '無已知過敏', diet: '糖尿病飲食', nurseId: 'n2',
        fallRisk: '高風險', pressureRisk: '中風險', careNote: '餐前測血糖',
        orders: [{ id: 'o2', kind: '藥物', drug: 'Insulin (regular)', dose: '4 U', route: 'SC', freq: 'TIDAC', status: '已確認', by: '王醫師', at: later(-600) }] },
        { temp: 36.6, hr: 78, rr: 17, bp: '138/82', spo2: 97, o2: '室內空氣', avpu: '清醒', pain: 0, glucose: 168 }),
    ],
    todos: [
      { id: 'td1', patientId: 'p1', title: '追蹤胸部 X 光結果', type: '檢查追蹤', dueAt: later(90), nurseId: 'n1', priority: '高', status: '待執行', note: '若有浸潤回報值班醫師' },
      { id: 'td2', patientId: 'p2', title: '追蹤外科會診回覆', type: '會診追蹤', dueAt: later(-20), nurseId: 'n1', priority: '中', status: '執行中', note: '' },
      { id: 'td3', patientId: 'p3', title: 'Insulin (regular) 4 U SC TIDAC', type: '給藥', orderId: 'o2', highAlert: true, dueAt: later(45), nurseId: 'n2', priority: '高', status: '待執行', note: '' },
    ],
  };
}
