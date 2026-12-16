/* kuesioner.html - 4 gejala (F01, F02, F03, F08) dengan skala keyakinan 5 tingkat
   + kebiasaan & riwayat. Disimpan ke localStorage. */
document.addEventListener("DOMContentLoaded", () => {
    const MC = window.MetaCare;
    const selects = Array.from(document.querySelectorAll("select[data-fakta]"));
    const kebiasaanCb = Array.from(document.querySelectorAll('#riwayat input[type="checkbox"]'));

    const jumlahEl = document.querySelector(".progress-info h1");
    const totalEl = document.querySelector(".progress-info p");
    const isiBar = document.querySelector(".progress-fill");
    const badgeBox = document.querySelector(".data-badges");
    const tombolHasil = document.querySelector("aside .btn-sidebar a.lanjut");

    const pesan = document.createElement("div");
    pesan.setAttribute("role", "alert");
    pesan.hidden = true;
    pesan.style.cssText = "margin-top:16px;padding:12px 16px;border-radius:12px;background:#FFF4E0;color:var(--error);font-size:14px;line-height:1.5;";
    document.querySelector(".box-form").appendChild(pesan);

    function perbaruiProgres() {
        const total = selects.length;
        const terjawab = selects.filter((s) => s.value !== "").length;
        jumlahEl.textContent = terjawab;
        totalEl.textContent = "dari " + total + " terjawab";
        isiBar.style.width = Math.round((terjawab / total) * 100) + "%";
        // tombol utama berwarna hijau saat semua terjawab (tidak bergantung pada :hover, penting untuk layar sentuh)
        tombolHasil.classList.toggle("siap", terjawab === total);
        return terjawab;
    }

    function tampilkanData() {
        const t = MC.muat().tubuh || {};
        const l = t.lab || {};
        const item = [];
        if (t.imt != null) item.push("IMT " + MC.koma(t.imt, 1));
        if (t.lp != null) item.push("Pinggang " + MC.koma(t.lp) + " cm");
        if (t.sis != null && t.dia != null) item.push("Tekanan darah " + t.sis + "/" + t.dia);
        const nLab = [l.gdp, l.tg, l.ldl, l.hdl].filter((v) => v != null).length;
        if (nLab > 0) item.push("Data lab (" + nLab + ")");
        if (!item.length) {
            badgeBox.innerHTML = '<p class="data-note">Belum ada data tubuh. <a href="form.html">Isi data tubuh</a> dulu.</p>';
            return;
        }
        badgeBox.innerHTML = item.map((x) =>
            '<div class="data-badge"><i class="fa-solid fa-check"></i><span>' + MC.esc(x) + "</span></div>").join("");
    }

    function ambil() {
        const gejala = {};
        selects.forEach((s) => { if (s.value !== "") gejala[s.dataset.fakta] = Number(s.value); });
        const kebiasaan = kebiasaanCb.filter((c) => c.checked).map((c) => c.value);
        return { gejala, kebiasaan };
    }
    function simpan() { MC.simpan(Object.assign(ambil(), { hasil: undefined })); }

    // muat jawaban tersimpan
    const tersimpan = MC.muat();
    selects.forEach((s) => {
        const v = tersimpan.gejala ? tersimpan.gejala[s.dataset.fakta] : undefined;
        if (v !== undefined) s.value = String(v);
    });
    kebiasaanCb.forEach((c) => { c.checked = (tersimpan.kebiasaan || []).includes(c.value); });
    perbaruiProgres();
    tampilkanData();

    selects.forEach((s) => s.addEventListener("change", () => {
        s.style.outline = ""; pesan.hidden = true; perbaruiProgres(); simpan();
    }));
    kebiasaanCb.forEach((c) => c.addEventListener("change", simpan));

    tombolHasil.addEventListener("click", (e) => {
        simpan();
        const t = MC.muat().tubuh;
        if (!t || MC.validasiTubuh(t).length || !t.nama) {
            e.preventDefault();
            pesan.innerHTML = 'Data tubuh belum lengkap. <a href="form.html" style="color:var(--error);font-weight:700">Lengkapi di langkah 1</a> dulu.';
            pesan.hidden = false;
            return;
        }
        const belum = selects.filter((s) => s.value === "");
        if (belum.length) {
            e.preventDefault();
            belum.forEach((s) => { s.style.outline = "2px solid var(--error)"; });
            pesan.textContent = 'Masih ada ' + belum.length + ' keluhan yang belum dijawab. Pilih "Tidak" bila Anda tidak mengalaminya.';
            pesan.hidden = false;
            belum[0].scrollIntoView({ behavior: "smooth", block: "center" });
        }
    });
});
