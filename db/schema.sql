SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY, username VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(50) NOT NULL,
  role ENUM('nurse','doctor') NOT NULL, is_admin BOOLEAN NOT NULL DEFAULT FALSE, password_hash VARCHAR(255) NOT NULL);
-- 畫面資料逐筆保存，v 是版本號，防止舊畫面覆蓋新資料
CREATE TABLE IF NOT EXISTS records (
  collection VARCHAR(20), id VARCHAR(190), v INT NOT NULL, data LONGTEXT NOT NULL, PRIMARY KEY (collection, id));
CREATE TABLE IF NOT EXISTS save_lock (id TINYINT PRIMARY KEY);
INSERT IGNORE INTO save_lock VALUES (1);
-- 稽核紀錄：只由後端寫入，API 沒有修改或刪除的入口
CREATE TABLE IF NOT EXISTS audit_log (
  seq BIGINT AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, user_id VARCHAR(64) NOT NULL,
  action VARCHAR(10) NOT NULL, collection VARCHAR(20) NOT NULL, record_id VARCHAR(190) NOT NULL, detail VARCHAR(500));
-- 以下為查詢用的關聯式資料表，只更新有變動的那幾筆
CREATE TABLE IF NOT EXISTS patients (
  id VARCHAR(64) PRIMARY KEY, chart_no VARCHAR(30) NOT NULL, name VARCHAR(50) NOT NULL, bed_no VARCHAR(20),
  diagnosis VARCHAR(200), allergy VARCHAR(200), nurse_id VARCHAR(64), active BOOLEAN NOT NULL);
CREATE TABLE IF NOT EXISTS vitals (
  patient_id VARCHAR(64), id VARCHAR(64), measured_at DATETIME, temp DECIMAL(4,1), hr SMALLINT, rr SMALLINT,
  bp VARCHAR(10), spo2 SMALLINT, avpu VARCHAR(20), voided BOOLEAN NOT NULL,
  PRIMARY KEY (patient_id, id), FOREIGN KEY (patient_id) REFERENCES patients(id));
CREATE TABLE IF NOT EXISTS lab_results (
  patient_id VARCHAR(64), id VARCHAR(64), code VARCHAR(10), item VARCHAR(50), value DECIMAL(10,2),
  collected_at DATETIME, notified_at DATETIME, voided BOOLEAN NOT NULL,
  PRIMARY KEY (patient_id, id), FOREIGN KEY (patient_id) REFERENCES patients(id));
CREATE TABLE IF NOT EXISTS todos (
  id VARCHAR(64) PRIMARY KEY, patient_id VARCHAR(64) NOT NULL, title VARCHAR(200) NOT NULL, type VARCHAR(20),
  due_at DATETIME, nurse_id VARCHAR(64), status VARCHAR(10) NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES patients(id), INDEX (status, due_at));
CREATE TABLE IF NOT EXISTS handovers (
  id VARCHAR(64) PRIMARY KEY, from_id VARCHAR(64), to_id VARCHAR(64), sent_at DATETIME, accepted_at DATETIME);
