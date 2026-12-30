// 藥物類別與台灣常見商品名放在 allergy.json，前後端共用同一份（示範用，正式版須接院內藥品代碼）
import data from './allergy.json' with { type: 'json' };
const { classes: CLASSES, cross: CROSS } = data;
// sulfa 不可比中 sulfate（硫酸鹽，例如 magnesium sulfate），兩者無關
const hit = (text, w) => (w === 'sulfa' ? /sulfa(?!t)/.test(text) : text.includes(w));
const hasAny = (text, words) => words.some((w) => hit(text, w));

/** 去掉括號內的反應描述（例如「皮疹」），只留過敏原 */
const allergens = (text = '') => text.toLowerCase().replace(/[（(][^）)]*[）)]?/g, ' ')
  .split(/[、,，;；/+\n]+|\s{2,}/).map((x) => x.replace(/過敏.*$/, '').trim()).filter((x) => x.length > 1);

/** level: 'block' 同藥或同類，不可儲存；'warn' 交叉過敏可能，需填理由 */
export function checkAllergy(patient, text = '') {
  if (patient?.allergyStatus !== '有過敏') return null;
  const t = text.toLowerCase();
  const list = allergens(patient.allergy);
  const mine = Object.keys(CLASSES).filter((c) => list.some((a) => hasAny(a, CLASSES[c])));
  const blocked = mine.find((c) => hasAny(t, CLASSES[c]));
  if (blocked) return { level: 'block', reason: `與過敏「${patient.allergy}」同屬${blocked}` };
  const direct = list.find((a) => hit(t, a));
  if (direct) return { level: 'block', reason: `內容含過敏原「${direct}」` };
  for (const [a, b] of CROSS) {
    const other = mine.includes(a) ? b : mine.includes(b) ? a : null;
    if (other && hasAny(t, CLASSES[other])) return { level: 'warn', reason: `${other}與過敏「${patient.allergy}」可能交叉過敏` };
  }
  return null;
}
