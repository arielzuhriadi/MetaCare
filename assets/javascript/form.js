/* form.html - Data diri, ukuran tubuh, tekanan darah, laboratorium.
   Menghitung IMT otomatis, mengisi checklist, menyimpan ke localStorage. */
document.addEventListener("DOMContentLoaded", () => {
    const MC = window.MetaCare;
    const form = document.querySelector("form");
    const f = (nama) => form.elements[nama];

    const el = {
        nama: f("nama_lengkap"), usia: f("usia"), jk: f("jenis_kelamin"),
        bb: f("berat_badan"), tb: f("tinggi_badan"), lp: f("lingkar_pinggang"),
        sis: f("sistolik"), dia: f("diastolik"),
        gdp: f("gdp"), tg: f("trigliserida"), ldl: f("ldl"), hdl: f("hdl"),
        belumLab: f("belum_lab")
    };
    const inputLab = [el.gdp, el.tg, el.ldl, el.hdl];

    const imtNilaiEl = document.querySelector(".box-in-items-side h1");
    const imtKategoriEl = document.querySelector("aside .box-items-side:first-child > p:nth-of-type(2)");
    const checklist = document.querySelectorAll(".checklist-items .check-item");
    const linkContoh = document.getElementById("isi-contoh");
    const tombolLanjut = document.querySelector("aside .btn-sidebar a.lanjut");

    // Kolom opsional tidak boleh memblokir form: hanya nama, usia, berat, tinggi yang wajib.
    [el.jk, el.lp, el.sis, el.dia, ...inputLab].forEach((x) => x.removeAttribute("required"));
    form.setAttribute("novalidate", "");
    form.addEventListener("submit", (e) => e.preventDefault());

    // Kotak pesan galat (dibuat lewat JS, memakai warna --error dari warna.css)
    const pesan = document.createElement("div");
    pesan.id = "pesan-galat";
    pesan.setAttribute("role", "alert");
    pesan.hidden = true;
    pesan.style.cssText = "margin-top:16px;padding:12px 16px;border-radius:12px;background:#FFF4E0;color:var(--error);font-size:14px;line-height:1.5;";
    form.parentElement.appendChild(pesan);

    function tampilkanGalat(daftar) {
        if (!daftar.length) { pesan.hidden = true; pesan.textContent = ""; return; }
        pesan.innerHTML = "<b>Mohon periksa kembali:</b><ul style='margin:6px 0 0 18px'>" +
            daftar.map((x) => "<li>" + MC.esc(x) + "</li>").join("") + "</ul>";
        pesan.hidden = false;
    }

    function baca() {
        const imt = MC.hitungIMT(MC.angka(el.bb.value), MC.angka(el.tb.value));
        return {
            nama: el.nama.value.trim(),
            usia: MC.angka(el.usia.value),
            jk: el.jk.value,
            bb: MC.angka(el.bb.value),
            tb: MC.angka(el.tb.value),
            lp: MC.angka(el.lp.value),
            sis: MC.angka(el.sis.value),
            dia: MC.angka(el.dia.value),
            imt,
            kategoriImt: MC.kategoriIMT(imt),
            lab: {
                gdp: MC.angka(el.gdp.value), tg: MC.angka(el.tg.value),
                ldl: MC.angka(el.ldl.value), hdl: MC.angka(el.hdl.value),
                belumPunya: el.belumLab.checked
            },
            diperbarui: new Date().toISOString()
        };
    }

    function perbaruiIMT(t) {
        imtNilaiEl.textContent = t.imt == null ? "-" : MC.koma(t.imt, 1);
        imtKategoriEl.textContent = t.imt == null ? "Menunggu berat & tinggi" : t.kategoriImt;
    }

    function perbaruiChecklist(t) {
        const jumlahLab = [t.lab.gdp, t.lab.tg, t.lab.ldl, t.lab.hdl].filter((v) => v != null).length;
        const status = [
            t.usia != null && t.usia > 0,
            t.jk !== "",
            t.bb != null && t.tb != null,
            t.lp != null,
            t.sis != null && t.dia != null,
            jumlahLab > 0 || t.lab.belumPunya
        ];
        status.forEach((ok, i) => checklist[i] && checklist[i].classList.toggle("done", ok));
    }

    function aturKolomLab() {
        const mati = el.belumLab.checked;
        inputLab.forEach((x) => { if (mati) x.value = ""; x.disabled = mati; });
    }

    function sinkron() {
        const t = baca();
        perbaruiIMT(t);
        perbaruiChecklist(t);
        MC.simpan({ tubuh: t, hasil: undefined });
        return t;
    }

    function isi(t) {
        el.nama.value = t.nama || "";
        el.usia.value = t.usia ?? "";
        el.jk.value = t.jk || "";
        el.bb.value = t.bb ?? "";
        el.tb.value = t.tb ?? "";
        el.lp.value = t.lp ?? "";
        el.sis.value = t.sis ?? "";
        el.dia.value = t.dia ?? "";
        const l = t.lab || {};
        el.gdp.value = l.gdp ?? "";
        el.tg.value = l.tg ?? "";
        el.ldl.value = l.ldl ?? "";
        el.hdl.value = l.hdl ?? "";
        el.belumLab.checked = Boolean(l.belumPunya);
        aturKolomLab();
    }

    // data contoh
    if (linkContoh) {
        linkContoh.addEventListener("click", (e) => {
            e.preventDefault();
            isi({
                nama: "Budi Santoso (contoh)", usia: 42, jk: "L", bb: 88, tb: 166, lp: 98, sis: 128, dia: 82,
                lab: { gdp: 112, tg: 165, ldl: 135, hdl: 42, belumPunya: false }
            });
            tampilkanGalat([]);
            sinkron();
        });
    }

    form.querySelectorAll("input, select").forEach((x) => {
        x.addEventListener("input", sinkron);
        x.addEventListener("change", () => { if (x === el.belumLab) aturKolomLab(); sinkron(); });
    });

    if (tombolLanjut) {
        tombolLanjut.addEventListener("click", (e) => {
            const t = sinkron();
            const galat = MC.validasiTubuh(t);
            if (!t.nama) galat.unshift("Nama lengkap wajib diisi.");
            if (galat.length) { e.preventDefault(); tampilkanGalat(galat); pesan.scrollIntoView({ behavior: "smooth", block: "center" }); }
        });
    }

    // muat data tersimpan
    const tersimpan = MC.muat().tubuh;
    if (tersimpan) isi(tersimpan);
    const t0 = baca();
    perbaruiIMT(t0);
    perbaruiChecklist(t0);
});
