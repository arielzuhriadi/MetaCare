-- =====================================================================
--  MetaCare Intelligence - Rancangan Database
--  Sistem pakar skrining awal gangguan metabolik
--  Metode: Forward Chaining + Certainty Factor (CF)
--  Target: MySQL 8.0.16+ / MariaDB 10.6+ (InnoDB, utf8mb4)
--
--  Disusun dari: (1) dokumen DATA_METACARE_INTELEGENCE.docx (Fact Base &
--  Rule Base), (2) aplikasi metacare.zip (form, kuesioner, hasil, cetak)
--  dan (3) karya ilmiah Kelompok 6. Baris bertanda asal='usulan' adalah
--  tambahan saya (tidak ada di dokumen) dan bisa dimatikan lewat kolom aktif.
--
--  Pemetaan halaman -> tabel
--    form.html       -> sesi_skrining
--    kuesioner.html  -> jawaban_gejala, sesi_kebiasaan
--    hasil.html      -> hasil_skrining, hasil_kondisi, hasil_parameter, hasil_saran
--    cetak.html      -> sesi_skrining.no_laporan + semua tabel hasil_*
--
--  Tanpa sistem login: skrining anonim, tidak ada tabel akun.
--
--  Cara pakai dari PHP (tanpa framework):
--    1. INSERT sesi_skrining (data form, termasuk nama_lengkap), INSERT jawaban_gejala & sesi_kebiasaan
--    2. CALL sp_selesaikan_sesi(:id);
--    3. SELECT dari hasil_* untuk hasil.html / cetak.html
--
--  Catatan: nilai pakar (cf_pakar) dan ambang adalah nilai rancangan,
--  perlu divalidasi tenaga kesehatan (sesuai catatan di karya ilmiah).
-- =====================================================================

DROP DATABASE IF EXISTS metacare;
CREATE DATABASE metacare CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE metacare;

-- =====================================================================
-- A. BASIS PENGETAHUAN (diubah lewat phpMyAdmin/SQL oleh pengembang)
-- =====================================================================

-- B1. Gangguan yang dapat disimpulkan
CREATE TABLE kondisi (
  id        TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode      CHAR(3) NOT NULL UNIQUE,
  nama      VARCHAR(80) NOT NULL,
  alasan    VARCHAR(255) NOT NULL COMMENT 'kalimat alasan untuk ringkasan hasil',
  urutan    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  aktif     TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- B2. Parameter terukur + acuan normal (kartu "Evaluasi Parameter" di hasil.html)
CREATE TABLE parameter (
  id           TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode         VARCHAR(5) NOT NULL UNIQUE,
  nama         VARCHAR(60) NOT NULL,
  satuan       VARCHAR(12) NOT NULL,
  acuan_pria   VARCHAR(40) NOT NULL,
  acuan_wanita VARCHAR(40) NOT NULL,
  urutan       TINYINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

-- Kategori status per parameter. Dievaluasi berurutan (urutan kecil dulu),
-- kategori pertama yang cocok dipakai. operator 'SEMUA' = cadangan (normal).
-- batas_2 (hanya tekanan darah): cocok juga bila nilai ke-2 (diastolik) >= batas_2.
CREATE TABLE parameter_kategori (
  id            SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parameter_id  TINYINT UNSIGNED NOT NULL,
  urutan        TINYINT UNSIGNED NOT NULL,
  jk            ENUM('L','P') NULL COMMENT 'NULL = berlaku untuk semua',
  operator      ENUM('>=','>','<','<=','SEMUA') NOT NULL,
  batas         DECIMAL(6,1) NULL,
  batas_2       DECIMAL(6,1) NULL,
  status_teks   VARCHAR(60) NOT NULL,
  normal        TINYINT(1) NOT NULL,
  cf            DECIMAL(3,2) NOT NULL COMMENT 'kontribusi ke CF keseluruhan bila tidak normal',
  CONSTRAINT fk_pk_param FOREIGN KEY (parameter_id) REFERENCES parameter(id),
  CONSTRAINT ck_pk_cf CHECK (cf BETWEEN 0 AND 1),
  CONSTRAINT ck_pk_batas CHECK (operator = 'SEMUA' OR batas IS NOT NULL)
) ENGINE=InnoDB;

-- B3. Fakta (Fact Base)
--  sumber 'kuesioner' : dijawab pengguna dengan skala keyakinan
--  sumber 'otomatis'  : diturunkan dari angka form (ambang di fakta_ambang)
CREATE TABLE fakta (
  id            TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode          CHAR(3) NOT NULL UNIQUE,
  nama          VARCHAR(100) NOT NULL,
  pertanyaan    VARCHAR(160) NULL COMMENT 'teks pertanyaan di kuesioner.html',
  jenis         ENUM('gejala','antropometri','tekanan_darah','laboratorium') NOT NULL,
  sumber        ENUM('kuesioner','otomatis') NOT NULL,
  parameter_id  TINYINT UNSIGNED NULL,
  cf_pakar      DECIMAL(3,2) NOT NULL COMMENT 'Nilai MB/MD pakar',
  asal          ENUM('dokumen','usulan') NOT NULL COMMENT 'dokumen = tabel Fact Base di DATA_METACARE_INTELEGENCE.docx',
  urutan        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_fakta_param FOREIGN KEY (parameter_id) REFERENCES parameter(id),
  CONSTRAINT ck_fakta_cf CHECK (cf_pakar BETWEEN 0 AND 1),
  CONSTRAINT ck_fakta_sumber CHECK (
    (sumber = 'kuesioner' AND parameter_id IS NULL) OR
    (sumber = 'otomatis'  AND parameter_id IS NOT NULL))
) ENGINE=InnoDB;

-- Ambang fakta otomatis. Fakta bernilai benar bila SALAH SATU baris cocok.
CREATE TABLE fakta_ambang (
  id        SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fakta_id  TINYINT UNSIGNED NOT NULL,
  jk        ENUM('L','P') NULL,
  operator  ENUM('>=','>','<','<=') NOT NULL,
  batas     DECIMAL(6,1) NOT NULL,
  batas_2   DECIMAL(6,1) NULL COMMENT 'tekanan darah: diastolik >= batas_2 (ATAU)',
  CONSTRAINT fk_fa_fakta FOREIGN KEY (fakta_id) REFERENCES fakta(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- B4. Aturan (Rule Base)
CREATE TABLE aturan (
  id          TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode        CHAR(3) NOT NULL UNIQUE,
  kondisi_id  TINYINT UNSIGNED NOT NULL,
  logika      ENUM('AND','OR') NOT NULL,
  jenis       ENUM('diagnosis','indikasi') NOT NULL COMMENT 'kata pada dokumen: THEN Diagnosis / THEN Indikasi',
  cf_pakar    DECIMAL(3,2) NULL COMMENT 'NULL = dokumen tidak memberi CF aturan (dianggap 1)',
  asal        ENUM('dokumen','usulan') NOT NULL,
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_aturan_kondisi FOREIGN KEY (kondisi_id) REFERENCES kondisi(id),
  CONSTRAINT ck_aturan_cf CHECK (cf_pakar BETWEEN 0 AND 1)
) ENGINE=InnoDB;

CREATE TABLE aturan_fakta (
  aturan_id  TINYINT UNSIGNED NOT NULL,
  fakta_id   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (aturan_id, fakta_id),
  CONSTRAINT fk_af_aturan FOREIGN KEY (aturan_id) REFERENCES aturan(id) ON DELETE CASCADE,
  CONSTRAINT fk_af_fakta  FOREIGN KEY (fakta_id)  REFERENCES fakta(id)
) ENGINE=InnoDB;

-- B5. Skala keyakinan 5 tingkat (dropdown kuesioner.html)
CREATE TABLE skala_keyakinan (
  id      TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  label   VARCHAR(30) NOT NULL UNIQUE,
  nilai   DECIMAL(2,1) NOT NULL UNIQUE,
  urutan  TINYINT UNSIGNED NOT NULL,
  CONSTRAINT ck_skala CHECK (nilai BETWEEN 0 AND 1)
) ENGINE=InnoDB;

-- B6. Kebiasaan & riwayat (checkbox kuesioner.html) - hanya memengaruhi saran
CREATE TABLE kebiasaan (
  id      TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  label   VARCHAR(80) NOT NULL UNIQUE,
  urutan  TINYINT UNSIGNED NOT NULL
) ENGINE=InnoDB;

-- B7. Saran tindak lanjut
CREATE TABLE saran (
  id           SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jenis        ENUM('kondisi','kebiasaan','umum_waspada','umum_baik') NOT NULL,
  kondisi_id   TINYINT UNSIGNED NULL,
  kebiasaan_id TINYINT UNSIGNED NULL,
  teks         VARCHAR(400) NOT NULL,
  urutan       TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_saran_kondisi   FOREIGN KEY (kondisi_id)   REFERENCES kondisi(id),
  CONSTRAINT fk_saran_kebiasaan FOREIGN KEY (kebiasaan_id) REFERENCES kebiasaan(id),
  CONSTRAINT ck_saran_jenis CHECK (
    (jenis = 'kondisi'   AND kondisi_id IS NOT NULL AND kebiasaan_id IS NULL) OR
    (jenis = 'kebiasaan' AND kebiasaan_id IS NOT NULL AND kondisi_id IS NULL) OR
    (jenis IN ('umum_waspada','umum_baik') AND kondisi_id IS NULL AND kebiasaan_id IS NULL))
) ENGINE=InnoDB;

-- B8. Pengaturan mesin inferensi
CREATE TABLE pengaturan (
  kunci       VARCHAR(40) PRIMARY KEY,
  nilai       DECIMAL(6,2) NOT NULL,
  keterangan  VARCHAR(200) NOT NULL
) ENGINE=InnoDB;

-- =====================================================================
-- B. DATA SESI SKRINING (diisi pengguna)
-- =====================================================================
CREATE TABLE sesi_skrining (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  no_laporan        VARCHAR(20) NULL UNIQUE COMMENT 'MC-YYYYMMDD-NNNN, dibuat saat selesai',
  -- form.html: Data diri
  nama_lengkap      VARCHAR(100) NOT NULL,
  usia              TINYINT UNSIGNED NOT NULL,
  jk                ENUM('L','P') NOT NULL,
  -- form.html: Ukuran tubuh
  bb                DECIMAL(5,1) NOT NULL COMMENT 'kg',
  tb                DECIMAL(4,1) NOT NULL COMMENT 'cm',
  lingkar_pinggang  DECIMAL(4,1) NULL COMMENT 'cm',
  imt               DECIMAL(4,1) GENERATED ALWAYS AS (ROUND(bb / POWER(tb / 100, 2), 1)) STORED,
  -- form.html: Tekanan darah
  sistolik          SMALLINT UNSIGNED NULL,
  diastolik         SMALLINT UNSIGNED NULL,
  -- form.html: Laboratorium (opsional)
  gdp               DECIMAL(5,1) NULL COMMENT 'mg/dL',
  trigliserida      DECIMAL(5,1) NULL COMMENT 'mg/dL',
  ldl               DECIMAL(5,1) NULL COMMENT 'mg/dL',
  hdl               DECIMAL(5,1) NULL COMMENT 'mg/dL',
  belum_punya_lab   TINYINT(1) NOT NULL DEFAULT 0,
  status            ENUM('berjalan','selesai') NOT NULL DEFAULT 'berjalan',
  dibuat_pada       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  selesai_pada      DATETIME NULL,
  kedaluwarsa_pada  DATETIME NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL 30 DAY) COMMENT 'batas simpan data; hapus berkala (lihat akhir file)',
  CONSTRAINT ck_sesi_usia CHECK (usia BETWEEN 18 AND 120),
  CONSTRAINT ck_sesi_bb   CHECK (bb BETWEEN 20 AND 400),
  CONSTRAINT ck_sesi_tb   CHECK (tb BETWEEN 100 AND 250),
  CONSTRAINT ck_sesi_lp   CHECK (lingkar_pinggang IS NULL OR lingkar_pinggang BETWEEN 40 AND 250),
  CONSTRAINT ck_sesi_td   CHECK ((sistolik IS NULL AND diastolik IS NULL) OR
                                 (sistolik BETWEEN 60 AND 300 AND diastolik BETWEEN 30 AND 200)),
  CONSTRAINT ck_sesi_lab  CHECK (COALESCE(gdp,1) > 0 AND COALESCE(trigliserida,1) > 0
                                 AND COALESCE(ldl,1) > 0 AND COALESCE(hdl,1) > 0)
) ENGINE=InnoDB;
CREATE INDEX ix_sesi_dibuat ON sesi_skrining (dibuat_pada);

-- kuesioner.html: jawaban gejala (hanya fakta sumber 'kuesioner')
CREATE TABLE jawaban_gejala (
  sesi_id   INT UNSIGNED NOT NULL,
  fakta_id  TINYINT UNSIGNED NOT NULL,
  skala_id  TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (sesi_id, fakta_id),
  CONSTRAINT fk_jg_sesi  FOREIGN KEY (sesi_id)  REFERENCES sesi_skrining(id) ON DELETE CASCADE,
  CONSTRAINT fk_jg_fakta FOREIGN KEY (fakta_id) REFERENCES fakta(id),
  CONSTRAINT fk_jg_skala FOREIGN KEY (skala_id) REFERENCES skala_keyakinan(id)
) ENGINE=InnoDB;

CREATE TABLE sesi_kebiasaan (
  sesi_id       INT UNSIGNED NOT NULL,
  kebiasaan_id  TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (sesi_id, kebiasaan_id),
  CONSTRAINT fk_sk_sesi      FOREIGN KEY (sesi_id)      REFERENCES sesi_skrining(id) ON DELETE CASCADE,
  CONSTRAINT fk_sk_kebiasaan FOREIGN KEY (kebiasaan_id) REFERENCES kebiasaan(id)
) ENGINE=InnoDB;

-- =====================================================================
-- C. HASIL (snapshot, diisi sp_selesaikan_sesi). Laporan cetak tetap
--    sama walau basis pengetahuan diubah kemudian.
-- =====================================================================
CREATE TABLE hasil_skrining (
  sesi_id      INT UNSIGNED PRIMARY KEY,
  cf_total     DECIMAL(5,4) NOT NULL COMMENT 'CF kondisi tertinggi (0 bila tidak ada kondisi)',
  badge        ENUM('rendah','perhatian','tinggi') NOT NULL,
  judul        VARCHAR(255) NOT NULL,
  ringkasan    TEXT NOT NULL,
  dibuat_pada  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hs_sesi FOREIGN KEY (sesi_id) REFERENCES sesi_skrining(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE hasil_kondisi (
  sesi_id     INT UNSIGNED NOT NULL,
  kondisi_id  TINYINT UNSIGNED NOT NULL,
  aturan_id   TINYINT UNSIGNED NOT NULL COMMENT 'aturan yang menghasilkan CF tertinggi',
  jenis       ENUM('diagnosis','indikasi') NOT NULL,
  cf          DECIMAL(5,4) NOT NULL,
  PRIMARY KEY (sesi_id, kondisi_id),
  CONSTRAINT fk_hk_sesi    FOREIGN KEY (sesi_id)    REFERENCES sesi_skrining(id) ON DELETE CASCADE,
  CONSTRAINT fk_hk_kondisi FOREIGN KEY (kondisi_id) REFERENCES kondisi(id),
  CONSTRAINT fk_hk_aturan  FOREIGN KEY (aturan_id)  REFERENCES aturan(id)
) ENGINE=InnoDB;

CREATE TABLE hasil_parameter (
  sesi_id       INT UNSIGNED NOT NULL,
  parameter_id  TINYINT UNSIGNED NOT NULL,
  nilai_teks    VARCHAR(30) NOT NULL,
  acuan_teks    VARCHAR(40) NOT NULL,
  status_teks   VARCHAR(60) NOT NULL,
  normal        TINYINT(1) NOT NULL,
  cf            DECIMAL(3,2) NOT NULL,
  PRIMARY KEY (sesi_id, parameter_id),
  CONSTRAINT fk_hp_sesi  FOREIGN KEY (sesi_id)      REFERENCES sesi_skrining(id) ON DELETE CASCADE,
  CONSTRAINT fk_hp_param FOREIGN KEY (parameter_id) REFERENCES parameter(id)
) ENGINE=InnoDB;

CREATE TABLE hasil_saran (
  sesi_id  INT UNSIGNED NOT NULL,
  urutan   TINYINT UNSIGNED NOT NULL,
  teks     VARCHAR(400) NOT NULL,
  PRIMARY KEY (sesi_id, urutan),
  CONSTRAINT fk_hsr_sesi FOREIGN KEY (sesi_id) REFERENCES sesi_skrining(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- D. DATA AWAL
-- =====================================================================
INSERT INTO kondisi (kode, nama, alasan, urutan) VALUES
('K01','Diabetes Melitus Tipe 2','terdapat peningkatan kadar gula darah puasa dan/atau gejala klasik hiperglikemia',1),
('K02','Sindrom Metabolik','terpenuhi komponen risiko kardiometabolik (lingkar pinggang, tekanan darah, dan trigliserida)',2),
('K03','Dislipidemia','ditemukan ketidakseimbangan profil lemak darah (trigliserida tinggi, LDL meningkat, atau HDL rendah)',3),
('K04','Obesitas','lingkar pinggang melebihi batas disertai kelelahan, dan/atau Indeks Massa Tubuh (IMT) melewati batas obesitas',4),
('K05','Prediabetes','terdapat gejala haus berlebihan disertai penurunan berat badan yang mengarah ke gangguan toleransi glukosa',5);

INSERT INTO parameter (kode, nama, satuan, acuan_pria, acuan_wanita, urutan) VALUES
('IMT','Indeks Massa Tubuh (IMT)','kg/m²','18,5 – 24,9 kg/m²','18,5 – 24,9 kg/m²',1),
('LP','Lingkar Pinggang','cm','≤ 90 cm','≤ 80 cm',2),
('TD','Tekanan Darah','mmHg','< 120/80 mmHg','< 120/80 mmHg',3),
('GDP','Gula Darah Puasa (GDP)','mg/dL','< 100 mg/dL','< 100 mg/dL',4),
('TG','Trigliserida','mg/dL','< 150 mg/dL','< 150 mg/dL',5),
('LDL','Kolesterol LDL','mg/dL','< 100 mg/dL','< 100 mg/dL',6),
('HDL','Kolesterol HDL','mg/dL','≥ 40 mg/dL','≥ 50 mg/dL',7);

-- parameter_kategori (nilai = hasil.js > evaluasiParameter)
INSERT INTO parameter_kategori (parameter_id, urutan, jk, operator, batas, batas_2, status_teks, normal, cf)
SELECT p.id, k.urutan, k.jk, k.op, k.batas, k.batas2, k.status_teks, k.normal, k.cf
FROM (
  SELECT 'IMT' kode,1 urutan,NULL jk,'>=' op,30.0 batas,NULL batas2,'Obesitas' status_teks,0 normal,0.55 cf UNION ALL
  SELECT 'IMT',2,NULL,'>=',25.0,NULL,'Overweight (Pra-obesitas)',0,0.35 UNION ALL
  SELECT 'IMT',3,NULL,'<',18.5,NULL,'Berat badan kurang',0,0.35 UNION ALL
  SELECT 'IMT',4,NULL,'SEMUA',NULL,NULL,'Normal',1,0.05 UNION ALL
  SELECT 'LP',1,'L','>',90.0,NULL,'Risiko obesitas sentral',0,0.40 UNION ALL
  SELECT 'LP',1,'P','>',80.0,NULL,'Risiko obesitas sentral',0,0.40 UNION ALL
  SELECT 'LP',2,NULL,'SEMUA',NULL,NULL,'Normal',1,0.05 UNION ALL
  SELECT 'TD',1,NULL,'>=',140.0,90.0,'Tinggi (Hipertensi)',0,0.55 UNION ALL
  SELECT 'TD',2,NULL,'>=',120.0,80.0,'Meningkat / Pra-hipertensi',0,0.30 UNION ALL
  SELECT 'TD',3,NULL,'SEMUA',NULL,NULL,'Normal',1,0.05 UNION ALL
  SELECT 'GDP',1,NULL,'>=',126.0,NULL,'Tinggi (Rentang Diabetes)',0,0.75 UNION ALL
  SELECT 'GDP',2,NULL,'>=',100.0,NULL,'Meningkat (Prediabetes)',0,0.45 UNION ALL
  SELECT 'GDP',3,NULL,'SEMUA',NULL,NULL,'Normal',1,0.05 UNION ALL
  SELECT 'TG',1,NULL,'>=',150.0,NULL,'Tinggi',0,0.40 UNION ALL
  SELECT 'TG',2,NULL,'SEMUA',NULL,NULL,'Normal',1,0.05 UNION ALL
  SELECT 'LDL',1,NULL,'>=',100.0,NULL,'Di atas optimal',0,0.30 UNION ALL
  SELECT 'LDL',2,NULL,'SEMUA',NULL,NULL,'Optimal',1,0.05 UNION ALL
  SELECT 'HDL',1,'L','<',40.0,NULL,'Rendah',0,0.35 UNION ALL
  SELECT 'HDL',1,'P','<',50.0,NULL,'Rendah',0,0.35 UNION ALL
  SELECT 'HDL',2,NULL,'SEMUA',NULL,NULL,'Baik',1,0.05
) k JOIN parameter p ON p.kode = k.kode;

-- Fakta. F01-F08 = tabel Fact Base pada dokumen (bobot MB/MD pakar).
-- F09-F11 = usulan (Obesitas via IMT; Dislipidemia via LDL dan HDL),
-- karena dokumen menyebut Dislipidemia & IMT tetapi belum punya fakta/aturannya.
INSERT INTO fakta (kode, nama, pertanyaan, jenis, sumber, parameter_id, cf_pakar, asal, urutan)
SELECT f.kode, f.nama, f.pertanyaan, f.jenis, f.sumber, p.id, f.cf, f.asal, f.urutan
FROM (
  SELECT 'F01' kode,'Sering merasa haus berlebihan (Polidipsia)' nama,'Saya sering merasa haus berlebihan' pertanyaan,'gejala' jenis,'kuesioner' sumber,NULL pk,0.80 cf,'dokumen' asal,1 urutan UNION ALL
  SELECT 'F02','Sering buang air kecil di malam hari (Poliuria)','Saya sering buang air kecil, terutama malam hari','gejala','kuesioner',NULL,0.80,'dokumen',2 UNION ALL
  SELECT 'F03','Penurunan berat badan tanpa sebab yang jelas','Berat badan saya turun tanpa sebab yang jelas','gejala','kuesioner',NULL,0.60,'dokumen',3 UNION ALL
  SELECT 'F04','Kadar Gula Darah Puasa (GDP) ≥ 126 mg/dL',NULL,'laboratorium','otomatis','GDP',0.90,'dokumen',4 UNION ALL
  SELECT 'F05','Lingkar pinggang > 90 cm (pria) / > 80 cm (wanita)',NULL,'antropometri','otomatis','LP',0.70,'dokumen',5 UNION ALL
  SELECT 'F06','Tekanan darah ≥ 130/85 mmHg',NULL,'tekanan_darah','otomatis','TD',0.70,'dokumen',6 UNION ALL
  SELECT 'F07','Kadar Trigliserida ≥ 150 mg/dL',NULL,'laboratorium','otomatis','TG',0.80,'dokumen',7 UNION ALL
  SELECT 'F08','Sering merasa lelah atau lesu berlebihan (Kelelahan)','Saya sering merasa lelah atau lesu berlebihan','gejala','kuesioner',NULL,0.50,'dokumen',8 UNION ALL
  SELECT 'F09','IMT ≥ 30 kg/m²',NULL,'antropometri','otomatis','IMT',0.60,'usulan',9 UNION ALL
  SELECT 'F10','Kolesterol LDL ≥ 130 mg/dL',NULL,'laboratorium','otomatis','LDL',0.80,'usulan',10 UNION ALL
  SELECT 'F11','Kolesterol HDL rendah (< 40 pria, < 50 wanita)',NULL,'laboratorium','otomatis','HDL',0.70,'usulan',11
) f LEFT JOIN parameter p ON p.kode = f.pk;

INSERT INTO fakta_ambang (fakta_id, jk, operator, batas, batas_2)
SELECT f.id, a.jk, a.op, a.batas, a.batas2
FROM (
  SELECT 'F04' kode,NULL jk,'>=' op,126.0 batas,NULL batas2 UNION ALL
  SELECT 'F05','L','>',90.0,NULL UNION ALL
  SELECT 'F05','P','>',80.0,NULL UNION ALL
  SELECT 'F06',NULL,'>=',130.0,85.0 UNION ALL
  SELECT 'F07',NULL,'>=',150.0,NULL UNION ALL
  SELECT 'F09',NULL,'>=',30.0,NULL UNION ALL
  SELECT 'F10',NULL,'>=',130.0,NULL UNION ALL
  SELECT 'F11','L','<',40.0,NULL UNION ALL
  SELECT 'F11','P','<',50.0,NULL
) a JOIN fakta f ON f.kode = a.kode;

-- Aturan. R01-R04 = Himpunan Aturan pada dokumen. R05-R06 = usulan.
-- cf_pakar R01-R03 diambil dari karya ilmiah (dokumen tidak mencantumkan CF aturan).
INSERT INTO aturan (kode, kondisi_id, logika, jenis, cf_pakar, asal)
SELECT r.kode, k.id, r.logika, r.jenis, r.cf, r.asal
FROM (
  SELECT 'R01' kode,'K01' k,'AND' logika,'diagnosis' jenis,0.90 cf,'dokumen' asal UNION ALL
  SELECT 'R02','K02','AND','diagnosis',0.85,'dokumen' UNION ALL
  SELECT 'R03','K05','AND','diagnosis',0.70,'dokumen' UNION ALL
  SELECT 'R04','K04','AND','indikasi',NULL,'dokumen' UNION ALL
  SELECT 'R05','K04','OR', 'indikasi',NULL,'usulan' UNION ALL
  SELECT 'R06','K03','OR', 'indikasi',NULL,'usulan'
) r JOIN kondisi k ON k.kode = r.k;

INSERT INTO aturan_fakta (aturan_id, fakta_id)
SELECT a.id, f.id
FROM (
  SELECT 'R01' ar,'F01' fk UNION ALL SELECT 'R01','F02' UNION ALL SELECT 'R01','F04' UNION ALL
  SELECT 'R02','F05' UNION ALL SELECT 'R02','F06' UNION ALL SELECT 'R02','F07' UNION ALL
  SELECT 'R03','F01' UNION ALL SELECT 'R03','F03' UNION ALL
  SELECT 'R04','F05' UNION ALL SELECT 'R04','F08' UNION ALL
  SELECT 'R05','F09' UNION ALL
  SELECT 'R06','F07' UNION ALL SELECT 'R06','F10' UNION ALL SELECT 'R06','F11'
) x JOIN aturan a ON a.kode = x.ar JOIN fakta f ON f.kode = x.fk;

INSERT INTO skala_keyakinan (label, nilai, urutan) VALUES
('Tidak',0.0,1),('Kurang Yakin',0.2,2),('Cukup Yakin',0.5,3),('Yakin',0.8,4),('Sangat Yakin',1.0,5);

INSERT INTO kebiasaan (label, urutan) VALUES
('Jarang berolahraga',1),
('Sering makan atau minum manis',2),
('Merokok',3),
('Ada keluarga dekat dengan diabetes',4);

INSERT INTO pengaturan (kunci, nilai, keterangan) VALUES
('kalikan_cf_aturan', 0,  '1 = CF akhir kondisi dikali CF pakar aturan (rumus karya ilmiah; aturan tanpa CF dianggap 1). 0 = CF hanya dari gabungan fakta, seperti kode aplikasi.'),
('min_keyakinan',     0,  'Jawaban gejala dianggap ada bila nilainya LEBIH BESAR dari angka ini.'),
('badge_tinggi',      60, 'CF kondisi tertinggi (%) >= angka ini = Risiko Tinggi. Ada kondisi terdeteksi tetapi di bawah angka ini, atau ada parameter di luar batas = Risiko Perlu Perhatian.');

INSERT INTO saran (jenis, kondisi_id, kebiasaan_id, teks, urutan)
SELECT s.jenis, k.id, b.id, s.teks, s.urutan
FROM (
  SELECT 'kondisi' jenis,'K01' kk,NULL bl,'Segera konsultasikan hasil ini ke dokter untuk pemeriksaan HbA1c dan konfirmasi kadar gula darah puasa.' teks,1 urutan UNION ALL
  SELECT 'kondisi','K02',NULL,'Terapkan manajemen risiko terpadu meliputi penurunan berat badan 5–10%, kontrol tekanan darah, dan perbaikan profil lipid.',2 UNION ALL
  SELECT 'kondisi','K03',NULL,'Batasi lemak jenuh, gorengan, dan lemak trans; tingkatkan konsumsi serat larut serta asam lemak omega-3.',3 UNION ALL
  SELECT 'kondisi','K04',NULL,'Atur defisit kalori bertahap dengan pola makan seimbang dan pantau lingkar pinggang setiap bulan.',4 UNION ALL
  SELECT 'kondisi','K05',NULL,'Lakukan pemeriksaan gula darah puasa dan HbA1c untuk memastikan ada tidaknya gangguan toleransi glukosa.',5 UNION ALL
  SELECT 'kebiasaan',NULL,'Jarang berolahraga','Mulai aktivitas fisik aerobik intensitas sedang seperti jalan cepat 30 menit, 5 hari per minggu.',6 UNION ALL
  SELECT 'kebiasaan',NULL,'Sering makan atau minum manis','Kurangi minuman berpemanis, gula tambahan, dan karbohidrat olahan secara bertahap.',7 UNION ALL
  SELECT 'kebiasaan',NULL,'Merokok','Pertimbangkan program berhenti merokok untuk menurunkan risiko komplikasi metabolik dan kardiovaskular.',8 UNION ALL
  SELECT 'kebiasaan',NULL,'Ada keluarga dekat dengan diabetes','Karena terdapat riwayat keluarga diabetes, lakukan pemantauan berat badan, lingkar pinggang, dan gula darah secara berkala.',9 UNION ALL
  SELECT 'umum_waspada',NULL,NULL,'Pantau kondisi tubuh secara berkala dan lakukan pemeriksaan laboratorium dasar bila keluhan menetap.',10 UNION ALL
  SELECT 'umum_baik',NULL,NULL,'Pertahankan pola hidup sehat saat ini dan lakukan skrining kesehatan rutin setiap tahun.',11
) s
LEFT JOIN kondisi k  ON k.kode  = s.kk
LEFT JOIN kebiasaan b ON b.label = s.bl;

-- =====================================================================
-- E. MESIN INFERENSI (Forward Chaining + CF) - view & prosedur
-- =====================================================================
-- Perbandingan operator (dipakai view)
DELIMITER $$
CREATE FUNCTION fn_bandingkan(op VARCHAR(5), nilai DECIMAL(8,1), batas DECIMAL(8,1))
RETURNS TINYINT DETERMINISTIC
BEGIN
  RETURN CASE op
    WHEN '>='    THEN nilai >= batas
    WHEN '>'     THEN nilai >  batas
    WHEN '<'     THEN nilai <  batas
    WHEN '<='    THEN nilai <= batas
    WHEN 'SEMUA' THEN 1
    ELSE 0 END;
END$$
DELIMITER ;

-- F1. Nilai terukur per sesi dalam bentuk baris (nilai2 = diastolik)
CREATE VIEW v_nilai_sesi AS
SELECT id sesi_id, jk, 'IMT' kode_param, imt nilai1, NULL nilai2 FROM sesi_skrining
UNION ALL SELECT id, jk, 'LP',  lingkar_pinggang, NULL FROM sesi_skrining WHERE lingkar_pinggang IS NOT NULL
UNION ALL SELECT id, jk, 'TD',  sistolik, diastolik     FROM sesi_skrining WHERE sistolik IS NOT NULL AND diastolik IS NOT NULL
UNION ALL SELECT id, jk, 'GDP', gdp,          NULL      FROM sesi_skrining WHERE gdp IS NOT NULL
UNION ALL SELECT id, jk, 'TG',  trigliserida, NULL      FROM sesi_skrining WHERE trigliserida IS NOT NULL
UNION ALL SELECT id, jk, 'LDL', ldl,          NULL      FROM sesi_skrining WHERE ldl IS NOT NULL
UNION ALL SELECT id, jk, 'HDL', hdl,          NULL      FROM sesi_skrining WHERE hdl IS NOT NULL;

-- F2. Evaluasi parameter (kartu Evaluasi Parameter): kategori pertama yang cocok
CREATE VIEW v_evaluasi_parameter_sesi AS
SELECT sesi_id, parameter_id, nilai_teks, acuan_teks, status_teks, normal, cf
FROM (
  SELECT n.sesi_id, p.id parameter_id,
         CASE WHEN n.kode_param = 'TD'
              THEN CONCAT(CAST(n.nilai1*1e0 AS CHAR), '/', CAST(n.nilai2*1e0 AS CHAR), ' ', p.satuan)
              ELSE CONCAT(CAST(n.nilai1*1e0 AS CHAR), ' ', p.satuan) END nilai_teks,
         IF(n.jk = 'P', p.acuan_wanita, p.acuan_pria) acuan_teks,
         k.status_teks, k.normal, k.cf,
         ROW_NUMBER() OVER (PARTITION BY n.sesi_id, p.id ORDER BY k.urutan, k.id) rn
  FROM v_nilai_sesi n
  JOIN parameter p ON p.kode = n.kode_param
  JOIN parameter_kategori k ON k.parameter_id = p.id
   AND (k.jk IS NULL OR k.jk = n.jk)
   AND (fn_bandingkan(k.operator, n.nilai1, k.batas) = 1
        OR (k.batas_2 IS NOT NULL AND n.nilai2 >= k.batas_2))
) t WHERE rn = 1;

-- F3. Nilai keyakinan tiap fakta per sesi (0..1)
--     kuesioner: skala yang dipilih; otomatis: 1 bila ambang terpenuhi
CREATE VIEW v_fakta_sesi AS
SELECT j.sesi_id, j.fakta_id, s.nilai
FROM jawaban_gejala j JOIN skala_keyakinan s ON s.id = j.skala_id
UNION ALL
SELECT n.sesi_id, f.id,
       MAX(CASE WHEN fn_bandingkan(a.operator, n.nilai1, a.batas) = 1
                  OR (a.batas_2 IS NOT NULL AND n.nilai2 >= a.batas_2)
                THEN 1.0 ELSE 0.0 END)
FROM v_nilai_sesi n
JOIN parameter p      ON p.kode = n.kode_param
JOIN fakta f          ON f.parameter_id = p.id AND f.sumber = 'otomatis'
JOIN fakta_ambang a   ON a.fakta_id = f.id AND (a.jk IS NULL OR a.jk = n.jk)
GROUP BY n.sesi_id, f.id;

-- F4. Setiap aturan per sesi: berapa fakta ada, dan CF gabungan
--     CFcombine berulang = 1 - PRODUK(1 - CFi) = 1 - EXP(SUM(LN(1 - CFi)))
CREATE VIEW v_aturan_sesi AS
SELECT s.id sesi_id, a.id aturan_id, a.kondisi_id, a.logika, a.jenis, COALESCE(a.cf_pakar, 1) cf_aturan,
       COUNT(*) n_fakta,
       SUM(COALESCE(v.nilai,0) > (SELECT nilai FROM pengaturan WHERE kunci='min_keyakinan')) n_ada,
       1 - EXP(SUM(CASE WHEN COALESCE(v.nilai,0) > (SELECT nilai FROM pengaturan WHERE kunci='min_keyakinan')
                        THEN LN(1 - LEAST(v.nilai * f.cf_pakar, 0.999999)) ELSE 0 END)) cf_gabungan
FROM sesi_skrining s
CROSS JOIN aturan a
JOIN aturan_fakta af ON af.aturan_id = a.id
JOIN fakta f ON f.id = af.fakta_id
LEFT JOIN v_fakta_sesi v ON v.sesi_id = s.id AND v.fakta_id = f.id
WHERE a.aktif = 1
GROUP BY s.id, a.id, a.kondisi_id, a.logika, a.jenis, a.cf_pakar;

-- F5. Aturan yang terpicu + CF akhir
CREATE VIEW v_aturan_terpicu AS
SELECT sesi_id, aturan_id, kondisi_id, jenis, n_fakta, n_ada,
       ROUND(cf_gabungan * IF((SELECT nilai FROM pengaturan WHERE kunci='kalikan_cf_aturan') = 1, cf_aturan, 1), 4) cf
FROM v_aturan_sesi
WHERE (logika = 'AND' AND n_ada = n_fakta) OR (logika = 'OR' AND n_ada > 0);

-- F6. Kesimpulan per kondisi: CF tertinggi dari aturan yang terpicu (MAX, bukan
--     digabung, agar fakta yang dipakai bersama tidak dihitung dua kali)
CREATE VIEW v_hasil_kondisi_sesi AS
SELECT sesi_id, kondisi_id, aturan_id, jenis, cf
FROM (
  SELECT t.sesi_id, t.kondisi_id, t.aturan_id, t.jenis, t.cf,
         ROW_NUMBER() OVER (PARTITION BY t.sesi_id, t.kondisi_id ORDER BY t.cf DESC, t.aturan_id) rn
  FROM v_aturan_terpicu t JOIN kondisi k ON k.id = t.kondisi_id AND k.aktif = 1
) x WHERE rn = 1;

-- F7. CF utama (angka besar di hasil.html) = CF kondisi dengan nilai tertinggi;
--     0 bila tidak ada aturan yang terpenuhi (sama dengan hasil.js)
CREATE VIEW v_cf_total_sesi AS
SELECT s.id sesi_id, COALESCE(MAX(h.cf), 0) cf_total
FROM sesi_skrining s
LEFT JOIN v_hasil_kondisi_sesi h ON h.sesi_id = s.id
GROUP BY s.id;

-- F8. Saran yang berlaku
CREATE VIEW v_saran_sesi AS
SELECT sesi_id, teks, urut FROM (
  SELECT h.sesi_id, sr.teks, sr.urutan urut
  FROM v_hasil_kondisi_sesi h JOIN saran sr ON sr.jenis='kondisi' AND sr.kondisi_id = h.kondisi_id
  UNION ALL
  SELECT k.sesi_id, sr.teks, sr.urutan
  FROM sesi_kebiasaan k JOIN saran sr ON sr.jenis='kebiasaan' AND sr.kebiasaan_id = k.kebiasaan_id
  UNION ALL
  SELECT t.sesi_id, sr.teks, sr.urutan
  FROM v_cf_total_sesi t
  JOIN saran sr ON sr.jenis = IF(EXISTS (SELECT 1 FROM v_evaluasi_parameter_sesi e
                                         WHERE e.sesi_id = t.sesi_id AND e.normal = 0),
                                 'umum_waspada','umum_baik')
  WHERE NOT EXISTS (SELECT 1 FROM v_hasil_kondisi_sesi h WHERE h.sesi_id = t.sesi_id)
) z;

-- Ringkasan basis pengetahuan (untuk halaman admin)
CREATE VIEW v_aturan_lengkap AS
SELECT a.kode aturan, a.logika, a.jenis, k.nama kondisi, a.cf_pakar,
       GROUP_CONCAT(f.kode ORDER BY f.urutan SEPARATOR ', ') syarat, a.asal, a.aktif
FROM aturan a JOIN kondisi k ON k.id = a.kondisi_id
JOIN aturan_fakta af ON af.aturan_id = a.id JOIN fakta f ON f.id = af.fakta_id
GROUP BY a.id, a.kode, a.logika, a.jenis, k.nama, a.cf_pakar, a.asal, a.aktif;

-- F9. Selesaikan sesi: jalankan inferensi dan simpan snapshot hasil
DELIMITER $$
CREATE PROCEDURE sp_selesaikan_sesi(IN p_id INT UNSIGNED)
BEGIN
  DECLARE v_cf DECIMAL(5,4);
  DECLARE v_n INT;
  DECLARE v_judul VARCHAR(255);
  DECLARE v_alasan TEXT;
  DECLARE v_badge VARCHAR(10);

  START TRANSACTION;

  DELETE FROM hasil_skrining  WHERE sesi_id = p_id;
  DELETE FROM hasil_kondisi   WHERE sesi_id = p_id;
  DELETE FROM hasil_parameter WHERE sesi_id = p_id;
  DELETE FROM hasil_saran     WHERE sesi_id = p_id;

  INSERT INTO hasil_kondisi (sesi_id, kondisi_id, aturan_id, jenis, cf)
    SELECT sesi_id, kondisi_id, aturan_id, jenis, cf FROM v_hasil_kondisi_sesi WHERE sesi_id = p_id;

  INSERT INTO hasil_parameter (sesi_id, parameter_id, nilai_teks, acuan_teks, status_teks, normal, cf)
    SELECT sesi_id, parameter_id, nilai_teks, acuan_teks, status_teks, normal, cf
    FROM v_evaluasi_parameter_sesi WHERE sesi_id = p_id;

  INSERT INTO hasil_saran (sesi_id, urutan, teks)
    SELECT sesi_id, ROW_NUMBER() OVER (ORDER BY urut), teks FROM v_saran_sesi WHERE sesi_id = p_id;

  SELECT ROUND(cf_total, 4) INTO v_cf FROM v_cf_total_sesi WHERE sesi_id = p_id;
  SELECT COUNT(*) INTO v_n FROM hasil_kondisi WHERE sesi_id = p_id;

  SELECT GROUP_CONCAT(k.nama ORDER BY h.cf DESC SEPARATOR ', '),
         GROUP_CONCAT(k.alasan ORDER BY h.cf DESC SEPARATOR '; ')
    INTO v_judul, v_alasan
    FROM hasil_kondisi h JOIN kondisi k ON k.id = h.kondisi_id WHERE h.sesi_id = p_id;

  IF v_n = 0 THEN
    SET v_judul  = 'Tidak Terdeteksi Gangguan Metabolik Spesifik';
    SET v_alasan = NULL;
  END IF;

  SET v_badge = CASE
    WHEN v_n > 0 AND v_cf * 100 >= (SELECT nilai FROM pengaturan WHERE kunci='badge_tinggi') THEN 'tinggi'
    WHEN v_n > 0 OR EXISTS (SELECT 1 FROM hasil_parameter WHERE sesi_id = p_id AND normal = 0) THEN 'perhatian'
    ELSE 'rendah' END;

  INSERT INTO hasil_skrining (sesi_id, cf_total, badge, judul, ringkasan)
  VALUES (p_id, v_cf, v_badge, v_judul,
          IF(v_n = 0,
             'Parameter tubuh, profil lemak, gula darah, dan gejala berada dalam batas terkendali.',
             CONCAT('Kondisi mengarah pada ', v_judul, ' karena ', v_alasan, '.')));

  UPDATE sesi_skrining
     SET status = 'selesai', selesai_pada = NOW(),
         no_laporan = CONCAT('MC-', DATE_FORMAT(NOW(), '%Y%m%d'), '-', LPAD(id, 4, '0'))
   WHERE id = p_id;

  COMMIT;
END$$
DELIMITER ;

-- =====================================================================
-- F. PEMBERSIHAN DATA (kebijakan simpan 30 hari). Jalankan berkala
--    (cron / event scheduler) agar data kesehatan tidak menumpuk:
--    DELETE FROM sesi_skrining WHERE kedaluwarsa_pada < NOW();
--    (tabel anak ikut terhapus karena ON DELETE CASCADE)
-- =====================================================================
