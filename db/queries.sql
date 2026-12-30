SET NAMES utf8mb4;
-- 1. 逾期未完成的待辦
SELECT p.bed_no, p.name, t.title, t.due_at, u.name AS nurse
FROM todos t JOIN patients p ON p.id = t.patient_id LEFT JOIN users u ON u.id = t.nurse_id
WHERE p.active AND t.status IN ('待執行','執行中') AND t.due_at < NOW() ORDER BY t.due_at;
-- 2. 已送出但尚未接班
SELECT h.sent_at, f.name AS from_nurse, r.name AS to_nurse
FROM handovers h JOIN users f ON f.id = h.from_id JOIN users r ON r.id = h.to_id WHERE h.accepted_at IS NULL;
-- 3. 未通報的血鉀危急值（示範閾值）
SELECT p.bed_no, p.name, l.value, l.collected_at FROM lab_results l JOIN patients p ON p.id = l.patient_id
WHERE p.active AND l.code = 'K' AND (l.value <= 2.8 OR l.value >= 6.2) AND l.notified_at IS NULL AND NOT l.voided;
-- 4. 每位護理師未完成的待辦數
SELECT u.name, COUNT(t.id) AS open_tasks FROM users u
LEFT JOIN todos t ON t.nurse_id = u.id AND t.status IN ('待執行','執行中')
WHERE u.role = 'nurse' GROUP BY u.id, u.name;
