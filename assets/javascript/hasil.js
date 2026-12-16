/* hasil.html - menjalankan Forward Chaining + Certainty Factor dari data
   tersimpan lalu menampilkan hasilnya. */
document.addEventListener("DOMContentLoaded", () => {
    const MC = window.MetaCare;
    const data = MC.muat();
    const t = data.tubuh || {};
    const $ = (id) => document.getElementById(id);

    const lengkap = t && !MC.validasiTubuh(t).length && t.nama &&
        MC.GEJALA.every((g) => MC.adaNilai((data.gejala || {})[g.kode]));

    $("btn-cetak").addEventListener("click", () => { window.location.href = "cetak.html"; });

    if (!lengkap) {
        $("badge-risiko").textContent = "Data belum lengkap";
        $("judul-risiko").textContent = "Hasil belum dapat dihitung";
        $("ket-risiko").innerHTML = 'Lengkapi <a href="form.html">data tubuh</a> dan jawab semua pertanyaan di <a href="kuesioner.html">kuesioner gejala</a> terlebih dahulu.';
        $("cf-persen").textContent = "-";
        $("cf-note").textContent = "";
        $("btn-cetak").disabled = true;
        return;
    }

    const h = MC.analisis(data);

    /* ----- kartu utama ----- */
    $("badge-risiko").textContent = h.badgeTeks;
    $("judul-risiko").textContent = h.judul;
    $("ket-risiko").textContent = h.ringkasan;
    $("cf-persen").textContent = h.cfPersen + "%";
    $("cf-progress").setAttribute("aria-valuenow", String(h.cfPersen));
    $("cf-note").textContent = h.catatan;
    requestAnimationFrame(() => { $("cf-bar").style.width = h.cfPersen + "%"; });

    /* ----- kartu "Kondisi yang Terindikasi" (CF tiap kondisi + fakta pendukung) ----- */
    const kartuParam = $("grid-param").closest(".card");
    const kartuKondisi = document.createElement("div");
    kartuKondisi.className = "card";
    let isi = "<h3>Kondisi yang Terindikasi</h3>" +
        '<p class="ket">Aturan yang terpenuhi beserta tingkat keyakinan (CF) dan fakta pendukungnya</p><div>';
    if (!h.kondisi.length) {
        isi += '<p class="kosong">Tidak ada aturan yang terpenuhi dari data yang Anda isi.</p>';
    } else {
        isi += h.kondisi.map((k) => {
            const dukungan = k.fakta.map((f) => MC.esc(f.kode + " " + f.label) + " (CF " + MC.koma(f.cf, 2) + ")").join("; ");
            return '<div class="gejala-item"><div><b>' + MC.esc(k.nama) + "</b>" +
                "<small>" + MC.esc(k.jenis) + " · Aturan " + k.aturan + " · CF " + MC.koma(k.cf, 4) + "</small><br>" +
                "<small>Didukung: " + dukungan + "</small></div>" +
                '<span class="lv">' + k.persen + "%</span></div>";
        }).join("");
    }
    const tdkTahu = h.faktaTidakDiketahui.filter((k) => {
        const f = MC.FAKTA.find((x) => x.kode === k); return f && f.sumber === "otomatis";
    });
    if (tdkTahu.length) {
        isi += '<p class="kosong" style="margin-top:14px">Sebagian data (' +
            tdkTahu.map((k) => MC.esc(k)).join(", ") +
            ") belum diisi, sehingga aturan yang memerlukannya belum bisa dinilai. Hasil akan lebih tepat bila data lengkap.</p>";
    }
    kartuKondisi.innerHTML = isi + "</div>";
    kartuParam.parentNode.insertBefore(kartuKondisi, kartuParam);

    /* ----- parameter ----- */
    $("grid-param").innerHTML = h.params.map((p) =>
        '<div class="param"><div class="param-nama">' + MC.esc(p.nama) + "</div>" +
        '<div class="param-nilai"><b>' + MC.esc(p.nilai) + "</b>" + (p.satuan ? "<small>" + MC.esc(p.satuan) + "</small>" : "") +
        '<span class="status st-' + p.tingkat + '">' + MC.esc(p.status) + "</span></div>" +
        '<div class="param-acuan">Acuan: ' + MC.esc(p.acuan) + "</div></div>").join("");

    /* ----- gejala ----- */
    $("list-gejala").innerHTML = h.gejala.map((g) =>
        '<div class="gejala-item"><div><b>' + MC.esc(g.deskripsi) + "</b><small>" + MC.esc(g.nama) + " · " + g.kode +
        '</small></div><span class="lv">' + MC.esc(g.label) + (g.nilai != null ? " (" + MC.koma(g.nilai, 1) + ")" : "") + "</span></div>").join("");

    /* ----- saran ----- */
    $("list-saran").innerHTML = h.saran.map((s) => '<div class="saran-item">' + MC.esc(s) + "</div>").join("");

    /* ----- profil ----- */
    $("profil-usia").textContent = t.usia + " th / " + (t.jk === "P" ? "Perempuan" : "Laki-laki");
    $("profil-imt").textContent = MC.koma(t.imt, 1) + " (" + t.kategoriImt + ")";
    $("profil-td").textContent = t.sis != null && t.dia != null ? t.sis + "/" + t.dia + " mmHg" : "-";
    const kb = data.kebiasaan || [];
    $("list-kebiasaan").innerHTML = kb.length
        ? kb.map((k) => '<span class="chip"><i class="fa-solid fa-circle-check"></i>' + MC.esc(k) + "</span>").join("")
        : '<span class="kosong">Tidak ada kebiasaan dipilih</span>';

    /* ----- simpan snapshot untuk halaman cetak ----- */
    const lama = data.hasil || {};
    MC.simpan({ hasil: { noLaporan: lama.noLaporan || buatNoLaporan(), tanggal: lama.tanggal || new Date().toISOString(), cfPersen: h.cfPersen } });

    function buatNoLaporan() {
        const d = new Date(), p = (n) => String(n).padStart(2, "0");
        return "MC-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + String(Math.floor(1000 + Math.random() * 9000));
    }
});
