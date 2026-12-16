/* =====================================================================
   MetaCare Intelegence - data pengetahuan + mesin inferensi (dipakai
   bersama oleh form.js, kuesioner.js, hasil.js, cetak.js)

   Sumber data:
   - DATA_METACARE_INTELEGENCE.docx : Fact Base F01-F08, Rule 01-04
   - KARYA_ILMIAH ... KEL 6          : rumus CF, bobot pakar, CF aturan
   Baris bertanda asal: 'usulan' = tambahan (tidak ada di dokumen) supaya
   Dislipidemia dan Obesitas (via IMT) bisa disimpulkan. Matikan semuanya
   dengan PENGATURAN.aktifkanUsulan = false.

   Rumus (karya ilmiah):
     CF fakta      = CF pengguna x CF pakar          CF(H,E) = CF(E) x CF(H)
     CF gabungan   = CF1 + CF2 x (1 - CF1)           diulang bertahap
   Fakta hasil pengukuran/lab dianggap pasti (CF pengguna = 1).
   ===================================================================== */
(function (global) {
    "use strict";

    const KUNCI = "metacare_screening_v2";

    const PENGATURAN = {
        aktifkanUsulan: true,   // aturan & fakta berasal 'usulan' ikut dipakai
        kalikanCfAturan: false, // true = CF kondisi dikali "CF Pakar" aturan (R01 0,90 dst.)
        minKeyakinan: 0,        // jawaban gejala dianggap ada bila nilainya > angka ini
        batasTinggi: 60,        // CF >= 60%  -> Risiko Tinggi
        batasPerhatian: 30      // CF >= 30%  -> Risiko Perlu Perhatian
    };

    /* ---------- Skala keyakinan pengguna (5 tingkat) ---------- */
    const SKALA = [
        { label: "Tidak", nilai: 0 },
        { label: "Kurang Yakin", nilai: 0.2 },
        { label: "Cukup Yakin", nilai: 0.5 },
        { label: "Yakin", nilai: 0.8 },
        { label: "Sangat Yakin", nilai: 1 }
    ];

    /* ---------- Himpunan Fakta (Fact Base) ----------
       bobot = nilai MB-MD pakar. uji(d) -> true / false / null (data kosong). */
    const lk = (d) => d.jk === "L";
    const FAKTA = [
        { kode: "F01", jenis: "gejala", sumber: "kuesioner", bobot: 0.8, asal: "dokumen",
          nama: "Polidipsia", label: "Sering merasa haus berlebihan",
          tanya: "Saya sering merasa haus berlebihan" },
        { kode: "F02", jenis: "gejala", sumber: "kuesioner", bobot: 0.8, asal: "dokumen",
          nama: "Poliuria", label: "Sering buang air kecil di malam hari",
          tanya: "Saya sering buang air kecil, terutama malam hari" },
        { kode: "F03", jenis: "gejala", sumber: "kuesioner", bobot: 0.6, asal: "dokumen",
          nama: "Penurunan berat badan", label: "Berat badan turun tanpa sebab jelas",
          tanya: "Berat badan saya turun tanpa sebab yang jelas" },
        { kode: "F04", jenis: "laboratorium", sumber: "otomatis", bobot: 0.9, asal: "dokumen",
          label: "Gula darah puasa ≥ 126 mg/dL",
          uji: (d) => d.gdp == null ? null : d.gdp >= 126 },
        { kode: "F05", jenis: "antropometri", sumber: "otomatis", bobot: 0.7, asal: "dokumen",
          label: "Lingkar pinggang melebihi batas (> 90 cm pria / > 80 cm wanita)",
          uji: (d) => d.lp == null ? null : d.lp > (lk(d) ? 90 : 80) },
        { kode: "F06", jenis: "tekanan_darah", sumber: "otomatis", bobot: 0.7, asal: "dokumen",
          label: "Tekanan darah ≥ 130/85 mmHg",
          uji: (d) => (d.sis == null || d.dia == null) ? null : (d.sis >= 130 || d.dia >= 85) },
        { kode: "F07", jenis: "laboratorium", sumber: "otomatis", bobot: 0.8, asal: "dokumen",
          label: "Trigliserida ≥ 150 mg/dL",
          uji: (d) => d.tg == null ? null : d.tg >= 150 },
        { kode: "F08", jenis: "gejala", sumber: "kuesioner", bobot: 0.5, asal: "dokumen",
          nama: "Kelelahan", label: "Sering merasa lelah atau lesu berlebihan",
          tanya: "Saya sering merasa lelah atau lesu berlebihan" },
        // ---- usulan ----
        { kode: "F09", jenis: "antropometri", sumber: "otomatis", bobot: 0.6, asal: "usulan",
          label: "IMT ≥ 30 kg/m²",
          uji: (d) => d.imt == null ? null : d.imt >= 30 },
        { kode: "F10", jenis: "laboratorium", sumber: "otomatis", bobot: 0.8, asal: "usulan",
          label: "Kolesterol LDL ≥ 130 mg/dL",
          uji: (d) => d.ldl == null ? null : d.ldl >= 130 },
        { kode: "F11", jenis: "laboratorium", sumber: "otomatis", bobot: 0.7, asal: "usulan",
          label: "Kolesterol HDL rendah (< 40 pria / < 50 wanita)",
          uji: (d) => d.hdl == null ? null : d.hdl < (lk(d) ? 40 : 50) }
    ];

    /* Gejala yang ditanyakan di kuesioner (urutan tampil) */
    const GEJALA = FAKTA.filter((f) => f.sumber === "kuesioner")
        .sort((a, b) => ["F01", "F02", "F03", "F08"].indexOf(a.kode) - ["F01", "F02", "F03", "F08"].indexOf(b.kode));

    /* ---------- Kondisi ---------- */
    const KONDISI = {
        K01: { nama: "Diabetes Melitus Tipe 2",
               alasan: "terdapat gejala haus berlebihan dan sering buang air kecil disertai gula darah puasa ≥ 126 mg/dL",
               saran: "Segera konsultasikan hasil ini ke dokter untuk pemeriksaan HbA1c dan konfirmasi kadar gula darah puasa." },
        K02: { nama: "Sindrom Metabolik",
               alasan: "lingkar pinggang, tekanan darah, dan trigliserida sama-sama melewati batas",
               saran: "Terapkan manajemen risiko terpadu meliputi penurunan berat badan 5–10%, kontrol tekanan darah, dan perbaikan profil lipid." },
        K03: { nama: "Dislipidemia",
               alasan: "profil lemak darah tidak seimbang (trigliserida tinggi, LDL meningkat, atau HDL rendah)",
               saran: "Batasi lemak jenuh, gorengan, dan lemak trans; tingkatkan konsumsi serat larut serta asam lemak omega-3." },
        K04: { nama: "Obesitas",
               alasan: "lingkar pinggang melebihi batas disertai kelelahan, dan/atau IMT ≥ 30",
               saran: "Atur defisit kalori bertahap dengan pola makan seimbang dan pantau lingkar pinggang setiap bulan." },
        K05: { nama: "Prediabetes",
               alasan: "terdapat gejala haus berlebihan disertai penurunan berat badan tanpa sebab yang jelas",
               saran: "Lakukan pemeriksaan gula darah puasa dan HbA1c untuk memastikan ada tidaknya gangguan toleransi glukosa." }
    };

    /* ---------- Himpunan Aturan (Rule Base) ----------
       cf = "CF Pakar" aturan (karya ilmiah); null = tidak diberi bobot. */
    const ATURAN = [
        { kode: "R01", kondisi: "K01", logika: "AND", syarat: ["F01", "F02", "F04"], cf: 0.90, jenis: "Diagnosis", asal: "dokumen" },
        { kode: "R02", kondisi: "K02", logika: "AND", syarat: ["F05", "F06", "F07"], cf: 0.85, jenis: "Diagnosis", asal: "dokumen" },
        { kode: "R03", kondisi: "K05", logika: "AND", syarat: ["F01", "F03"],        cf: 0.70, jenis: "Diagnosis", asal: "dokumen" },
        { kode: "R04", kondisi: "K04", logika: "AND", syarat: ["F05", "F08"],        cf: null, jenis: "Indikasi",  asal: "dokumen" },
        { kode: "R05", kondisi: "K04", logika: "OR",  syarat: ["F09"],               cf: null, jenis: "Indikasi",  asal: "usulan" },
        { kode: "R06", kondisi: "K03", logika: "OR",  syarat: ["F07", "F10", "F11"], cf: null, jenis: "Indikasi",  asal: "usulan" }
    ];

    const KEBIASAAN = [
        { label: "Jarang berolahraga", saran: "Mulai aktivitas fisik aerobik intensitas sedang seperti jalan cepat 30 menit, 5 hari per minggu." },
        { label: "Sering makan atau minum manis", saran: "Kurangi minuman berpemanis, gula tambahan, dan karbohidrat olahan secara bertahap." },
        { label: "Merokok", saran: "Pertimbangkan program berhenti merokok untuk menurunkan risiko komplikasi metabolik dan kardiovaskular." },
        { label: "Ada keluarga dekat dengan diabetes", saran: "Karena terdapat riwayat keluarga diabetes, lakukan pemantauan berat badan, lingkar pinggang, dan gula darah secara berkala." }
    ];

    /* ---------- Util ---------- */
    const adaNilai = (v) => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
    const angka = (v) => (adaNilai(v) ? Number(v) : null);
    const bulat = (n, d) => Number(Number(n).toFixed(d == null ? 1 : d));
    const koma = (n, d) => String(bulat(n, d)).replace(".", ",");
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const faktaAktif = () => FAKTA.filter((f) => PENGATURAN.aktifkanUsulan || f.asal === "dokumen");
    const aturanAktif = () => ATURAN.filter((a) => PENGATURAN.aktifkanUsulan || a.asal === "dokumen");
    const labelSkala = (nilai) => {
        const s = SKALA.find((x) => Math.abs(x.nilai - nilai) < 1e-9);
        return s ? s.label : "-";
    };

    /* ---------- Penyimpanan (localStorage) ---------- */
    function muat() {
        try { return JSON.parse(localStorage.getItem(KUNCI) || "{}") || {}; }
        catch (e) { return {}; }
    }
    function simpan(bagian) {
        try { localStorage.setItem(KUNCI, JSON.stringify(Object.assign(muat(), bagian))); }
        catch (e) { /* penyimpanan penuh / diblokir: abaikan */ }
    }
    function hapusSemua() {
        try { localStorage.removeItem(KUNCI); } catch (e) { /* abaikan */ }
    }

    /* ---------- IMT ---------- */
    function hitungIMT(bb, tbCm) {
        if (!(bb > 0 && tbCm > 0)) return null;
        return bulat(bb / Math.pow(tbCm / 100, 2), 1);
    }
    function kategoriIMT(imt) {            // kriteria WHO
        if (imt == null) return "Belum dihitung";
        if (imt < 18.5) return "Berat badan kurang";
        if (imt < 25) return "Normal";
        if (imt < 30) return "Overweight (Pra-obesitas)";
        return "Obesitas";
    }

    /* ---------- Validasi data tubuh ---------- */
    function validasiTubuh(t) {
        const err = [];
        const rentang = (nilai, min, maks, nama, wajib) => {
            if (nilai == null) { if (wajib) err.push(nama + " wajib diisi."); return; }
            if (nilai < min || nilai > maks) err.push(nama + " harus antara " + min + " dan " + maks + ".");
        };
        rentang(t.usia, 18, 120, "Usia", true);
        if (t.jk !== "L" && t.jk !== "P") err.push("Jenis kelamin wajib dipilih.");
        rentang(t.bb, 20, 400, "Berat badan", true);
        rentang(t.tb, 100, 250, "Tinggi badan", true);
        rentang(t.lp, 40, 250, "Lingkar pinggang", false);
        if ((t.sis == null) !== (t.dia == null)) err.push("Isi sistolik dan diastolik sekaligus.");
        if (t.sis != null && t.dia != null) {
            rentang(t.sis, 60, 300, "Sistolik", false);
            rentang(t.dia, 30, 200, "Diastolik", false);
            if (t.dia >= t.sis) err.push("Sistolik harus lebih besar dari diastolik.");
        }
        [["gdp", "Gula darah puasa"], ["tg", "Trigliserida"], ["ldl", "LDL"], ["hdl", "HDL"]].forEach(([k, n]) => {
            if (t[k] != null && !(t[k] > 0 && t[k] <= 1500)) err.push(n + " harus berupa angka yang wajar (mg/dL).");
        });
        return err;
    }

    /* ---------- Evaluasi parameter (kartu "Evaluasi Parameter") ---------- */
    function evaluasiParameter(tubuh) {
        const lab0 = tubuh.lab || {};
        const t = Object.assign({}, tubuh, { gdp: lab0.gdp, tg: lab0.tg, ldl: lab0.ldl, hdl: lab0.hdl });
        const lakiLaki = t.jk === "L";
        const out = [];
        const tambah = (nama, nilai, satuan, acuan, status, tingkat) =>
            out.push({ nama, nilai, satuan, acuan, status, tingkat }); // tingkat: ok | warn | none

        // IMT
        if (t.imt != null) {
            const normal = t.imt >= 18.5 && t.imt < 25;
            tambah("Indeks Massa Tubuh (IMT)", koma(t.imt), "kg/m²", "18,5 – 24,9 kg/m²", kategoriIMT(t.imt), normal ? "ok" : "warn");
        } else tambah("Indeks Massa Tubuh (IMT)", "-", "", "18,5 – 24,9 kg/m²", "Belum diisi", "none");

        // Lingkar pinggang
        const batasLP = lakiLaki ? 90 : 80;
        if (t.lp != null) {
            const normal = t.lp <= batasLP;
            tambah("Lingkar Pinggang", koma(t.lp), "cm", "≤ " + batasLP + " cm", normal ? "Normal" : "Risiko obesitas sentral", normal ? "ok" : "warn");
        } else tambah("Lingkar Pinggang", "-", "", "≤ " + batasLP + " cm", "Belum diisi", "none");

        // Tekanan darah
        if (t.sis != null && t.dia != null) {
            const normal = t.sis < 120 && t.dia < 80;
            const tinggi = t.sis >= 140 || t.dia >= 90;
            tambah("Tekanan Darah", t.sis + "/" + t.dia, "mmHg", "< 120/80 mmHg",
                normal ? "Normal" : tinggi ? "Tinggi (Hipertensi)" : "Meningkat / Pra-hipertensi", normal ? "ok" : "warn");
        } else tambah("Tekanan Darah", "-", "", "< 120/80 mmHg", "Belum diisi", "none");

        // Laboratorium
        const lab = (nama, nilai, acuan, nilaiNormal, statusNormal, statusTidak) => {
            if (nilai == null) return tambah(nama, "-", "", acuan, "Belum diisi", "none");
            const n = nilaiNormal(nilai);
            tambah(nama, koma(nilai), "mg/dL", acuan, n ? statusNormal : statusTidak(nilai), n ? "ok" : "warn");
        };
        lab("Gula Darah Puasa (GDP)", t.gdp, "< 100 mg/dL", (v) => v < 100, "Normal",
            (v) => (v >= 126 ? "Tinggi (Rentang Diabetes)" : "Meningkat (Prediabetes)"));
        lab("Trigliserida", t.tg, "< 150 mg/dL", (v) => v < 150, "Normal", () => "Tinggi");
        lab("Kolesterol LDL", t.ldl, "< 100 mg/dL", (v) => v < 100, "Optimal", () => "Di atas optimal");
        const batasHDL = lakiLaki ? 40 : 50;
        lab("Kolesterol HDL", t.hdl, "≥ " + batasHDL + " mg/dL", (v) => v >= batasHDL, "Baik", () => "Rendah");
        return out;
    }

    /* ---------- Certainty Factor ---------- */
    function gabungCF(daftar) {
        return daftar.reduce((acc, x) => {
            const v = Math.max(0, Math.min(1, x));
            return acc + v * (1 - acc);
        }, 0);
    }

    /* Data mentah dari penyimpanan -> bentuk datar untuk uji fakta */
    function ratakan(tubuh) {
        const l = tubuh.lab || {};
        return {
            jk: tubuh.jk, imt: tubuh.imt == null ? null : tubuh.imt, lp: tubuh.lp, sis: tubuh.sis, dia: tubuh.dia,
            gdp: l.gdp, tg: l.tg, ldl: l.ldl, hdl: l.hdl
        };
    }

    /* Working memory: kode fakta -> {ada, diketahui, nilai (CF user), bobot, cf} */
    function bangunFakta(tubuh, gejala) {
        const d = ratakan(tubuh);
        const wm = {};
        faktaAktif().forEach((f) => {
            let nilai = 0, diketahui = true;
            if (f.sumber === "kuesioner") {
                const v = gejala ? gejala[f.kode] : undefined;
                diketahui = adaNilai(v);
                nilai = diketahui ? Number(v) : 0;
            } else {
                const u = f.uji(d);
                diketahui = u !== null;
                nilai = u ? 1 : 0;
            }
            wm[f.kode] = {
                kode: f.kode, label: f.label, jenis: f.jenis, sumber: f.sumber, asal: f.asal,
                diketahui, nilai, bobot: f.bobot, cf: nilai * f.bobot,
                ada: nilai > PENGATURAN.minKeyakinan
            };
        });
        return wm;
    }

    /* Forward Chaining: ulangi sampai tidak ada aturan baru yang terpicu */
    function forwardChaining(wm) {
        const terpicu = [];
        const sudah = new Set();
        let berubah = true;
        while (berubah) {
            berubah = false;
            aturanAktif().forEach((a) => {
                if (sudah.has(a.kode)) return;
                const fk = a.syarat.map((k) => wm[k]);
                const ok = a.logika === "AND" ? fk.every((x) => x && x.ada) : fk.some((x) => x && x.ada);
                if (!ok) return;
                const dipakai = fk.filter((x) => x && x.ada);
                let cf = gabungCF(dipakai.map((x) => x.cf));
                if (PENGATURAN.kalikanCfAturan && a.cf != null) cf *= a.cf;
                sudah.add(a.kode);
                terpicu.push({ aturan: a, cf, fakta: dipakai });
                berubah = true;
            });
        }
        return terpicu;
    }

    /* Satu kondisi dapat disimpulkan beberapa aturan: ambil CF tertinggi */
    function simpulkan(terpicu) {
        const per = {};
        terpicu.forEach((t) => {
            const k = t.aturan.kondisi;
            if (!per[k] || t.cf > per[k].cf) per[k] = t;
        });
        return Object.keys(per).map((k) => ({
            kode: k, nama: KONDISI[k].nama, alasan: KONDISI[k].alasan,
            jenis: per[k].aturan.jenis, aturan: per[k].aturan.kode,
            cf: per[k].cf, persen: Math.round(per[k].cf * 100),
            fakta: per[k].fakta.map((x) => ({ kode: x.kode, label: x.label, nilai: x.nilai, bobot: x.bobot, cf: x.cf }))
        })).sort((a, b) => b.cf - a.cf);
    }

    function buatSaran(kondisi, kebiasaan, adaParamTidakNormal, cfPersen) {
        const s = [];
        kondisi.forEach((k) => s.push(KONDISI[k.kode].saran));
        if (kondisi.length === 0) {
            s.push(adaParamTidakNormal || cfPersen >= PENGATURAN.batasPerhatian
                ? "Pantau kondisi tubuh secara berkala dan lakukan pemeriksaan laboratorium dasar bila keluhan menetap."
                : "Pertahankan pola hidup sehat saat ini dan lakukan skrining kesehatan rutin setiap tahun.");
        }
        (kebiasaan || []).forEach((label) => {
            const b = KEBIASAAN.find((x) => x.label === label);
            if (b) s.push(b.saran);
        });
        return s;
    }

    /* Hitung semuanya dari data tersimpan */
    function analisis(data) {
        const tubuh = data.tubuh || {};
        const gejala = data.gejala || {};
        const kebiasaan = data.kebiasaan || [];
        const wm = bangunFakta(tubuh, gejala);
        const terpicu = forwardChaining(wm);
        const kondisi = simpulkan(terpicu);
        const params = evaluasiParameter(tubuh);
        const adaParamTidakNormal = params.some((p) => p.tingkat === "warn");

        const cfPersen = kondisi.length ? kondisi[0].persen : 0;
        let badge, badgeTeks, catatan;
        if (kondisi.length && cfPersen >= PENGATURAN.batasTinggi) {
            badge = "tinggi"; badgeTeks = "Risiko Tinggi";
            catatan = "Tingkat keyakinan sistem tergolong tinggi; disarankan berkonsultasi dengan dokter.";
        } else if (kondisi.length || adaParamTidakNormal) {
            badge = "perhatian"; badgeTeks = "Risiko Perlu Perhatian";
            catatan = kondisi.length
                ? "Tingkat keyakinan sistem berada pada kategori menengah dan memerlukan pemantauan."
                : "Belum ada aturan yang terpenuhi, tetapi ada parameter di luar batas sehat yang perlu dipantau.";
        } else {
            badge = "rendah"; badgeTeks = "Risiko Rendah";
            catatan = "Tidak ada aturan yang terpenuhi; tingkat keyakinan sistem terhadap gangguan metabolik tergolong rendah.";
        }

        const judul = kondisi.length ? kondisi.map((k) => k.nama).join(", ") : "Tidak Terdeteksi Gangguan Metabolik Spesifik";
        const ringkasan = kondisi.length
            ? "Kondisi mengarah pada " + judul + " karena " + kondisi.map((k) => k.alasan).join("; ") + "."
            : "Parameter tubuh, profil lemak, gula darah, dan gejala yang Anda isi belum memenuhi aturan gangguan metabolik mana pun.";

        const gejalaLaporan = GEJALA.map((g) => {
            const v = gejala[g.kode];
            return {
                kode: g.kode, nama: g.nama, deskripsi: g.tanya,
                terjawab: adaNilai(v), nilai: adaNilai(v) ? Number(v) : null,
                label: adaNilai(v) ? labelSkala(Number(v)) : "Belum dijawab", bobot: g.bobot
            };
        });

        return {
            cfPersen, badge, badgeTeks, catatan, judul, ringkasan, kondisi, params, gejala: gejalaLaporan,
            saran: buatSaran(kondisi, kebiasaan, adaParamTidakNormal, cfPersen),
            faktaTidakDiketahui: Object.keys(wm).filter((k) => !wm[k].diketahui)
        };
    }

    global.MetaCare = {
        KUNCI, PENGATURAN, SKALA, FAKTA, GEJALA, KONDISI, ATURAN, KEBIASAAN,
        muat, simpan, hapusSemua, hitungIMT, kategoriIMT, validasiTubuh, evaluasiParameter,
        gabungCF, bangunFakta, forwardChaining, simpulkan, analisis,
        angka, adaNilai, koma, esc, labelSkala
    };
})(window);
