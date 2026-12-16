/* cetak.html - laporan siap cetak / simpan PDF. Hasil dihitung ulang dari data
   tersimpan agar selalu sama dengan halaman hasil. */
document.addEventListener("DOMContentLoaded", () => {
    const MC = window.MetaCare;
    const $ = (id) => document.getElementById(id);
    const data = MC.muat();
    const t = data.tubuh || {};

    const tanggal = (d) => new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(d);
    const baris = (tbody, k, v) => { tbody.insertAdjacentHTML("beforeend", "<tr><td>" + MC.esc(k) + "</td><td>" + MC.esc(v == null || v === "" ? "-" : v) + "</td></tr>"); };

    const sekarang = new Date();
    $("tgl-cetak").textContent = tanggal(sekarang);
    $("ttd-tgl").textContent = tanggal(sekarang);

    const lengkap = t && !MC.validasiTubuh(t).length && t.nama &&
        MC.GEJALA.every((g) => MC.adaNilai((data.gejala || {})[g.kode]));
    if (!lengkap) {
        $("no-laporan").textContent = "-";
        $("risk-badge").textContent = "Data belum lengkap";
        $("primary-diagnosis").textContent = "Laporan belum dapat dibuat";
        $("diagnosis-summary").innerHTML = 'Lengkapi <a href="form.html">data tubuh</a> dan <a href="kuesioner.html">kuesioner gejala</a> terlebih dahulu.';
        return;
    }

    const h = MC.analisis(data);
    let no = data.hasil && data.hasil.noLaporan;
    if (!no) {
        const p = (n) => String(n).padStart(2, "0");
        no = "MC-" + sekarang.getFullYear() + p(sekarang.getMonth() + 1) + p(sekarang.getDate()) + "-" + Math.floor(1000 + Math.random() * 9000);
        MC.simpan({ hasil: { noLaporan: no, tanggal: sekarang.toISOString(), cfPersen: h.cfPersen } });
    }
    $("no-laporan").textContent = "No. " + no;
    $("foot-id").textContent = "ID Laporan: " + no;

    const badge = $("risk-badge");
    badge.textContent = h.badgeTeks;
    badge.classList.toggle("low", h.badge === "rendah");
    badge.classList.toggle("high", h.badge === "tinggi");
    $("primary-diagnosis").textContent = h.judul;
    $("diagnosis-summary").textContent = h.ringkasan;
    $("cf-percent").textContent = h.cfPersen + "%";
    $("cf-bar").style.width = h.cfPersen + "%";

    /* Kondisi terindikasi (tabel tambahan di bawah hasil utama) */
    const hero = document.querySelector(".hero").closest("section");
    const sec = document.createElement("section");
    sec.innerHTML = "<h3>Kondisi yang Terindikasi</h3>" +
        (h.kondisi.length
            ? "<table><thead><tr><th>Kondisi</th><th>Aturan</th><th>Fakta pendukung</th><th class='num'>CF</th></tr></thead><tbody>" +
              h.kondisi.map((k) => "<tr><td>" + MC.esc(k.nama) + "<br><small>" + MC.esc(k.jenis) + "</small></td><td>" + k.aturan + "</td><td>" +
                  k.fakta.map((f) => MC.esc(f.kode)).join(", ") + "</td><td class='num'>" + k.persen + "%</td></tr>").join("") +
              "</tbody></table>"
            : "<p>Tidak ada aturan yang terpenuhi dari data yang diisi.</p>");
    hero.after(sec);

    /* Data diri & tubuh */
    const tdiri = $("tbl-diri"), ttubuh = $("tbl-tubuh");
    baris(tdiri, "Nama", t.nama);
    baris(tdiri, "Usia", t.usia + " tahun");
    baris(tdiri, "Jenis Kelamin", t.jk === "P" ? "Perempuan" : "Laki-laki");
    baris(ttubuh, "Berat Badan", MC.koma(t.bb) + " kg");
    baris(ttubuh, "Tinggi Badan", MC.koma(t.tb) + " cm");
    baris(ttubuh, "Lingkar Pinggang", t.lp != null ? MC.koma(t.lp) + " cm" : "-");
    baris(ttubuh, "IMT", MC.koma(t.imt, 1) + " kg/m² (" + t.kategoriImt + ")");
    baris(ttubuh, "Tekanan Darah", t.sis != null && t.dia != null ? t.sis + "/" + t.dia + " mmHg" : "-");

    /* Parameter */
    $("tbl-metrik").innerHTML = h.params.map((p) =>
        "<tr><td>" + MC.esc(p.nama) + '</td><td class="num">' + MC.esc(p.nilai) + (p.satuan ? " " + MC.esc(p.satuan) : "") + "</td><td>" +
        MC.esc(p.acuan) + '</td><td><span class="tag ' + (p.tingkat === "ok" ? "ok" : p.tingkat === "warn" ? "warn" : "na") + '">' +
        MC.esc(p.status) + "</span></td></tr>").join("");

    /* Gejala */
    $("tbl-gejala").innerHTML = h.gejala.map((g) =>
        "<tr><td>" + g.kode + "</td><td>" + MC.esc(g.deskripsi) + " (" + MC.esc(g.nama) + ")</td><td>" + MC.esc(g.label) +
        '</td><td class="num">' + (g.nilai != null ? MC.koma(g.nilai, 1) : "-") + "</td></tr>").join("");

    /* Kebiasaan & saran */
    const kb = data.kebiasaan || [];
    $("habit-pills").innerHTML = kb.length
        ? kb.map((k) => '<span class="pill">' + MC.esc(k) + "</span>").join("")
        : '<span class="pill">Tidak ada riwayat/kebiasaan dipilih</span>';
    $("advice-list").innerHTML = h.saran.map((s) => "<li>" + MC.esc(s) + "</li>").join("");
});
