/* Menu hamburger untuk layar kecil (halaman beranda) */
(function () {
    const tombol = document.querySelector(".menu-toggle");
    const menu = document.getElementById("menu-nav");
    if (!tombol || !menu) return;

    function tutup() {
        menu.classList.remove("open");
        tombol.setAttribute("aria-expanded", "false");
        tombol.setAttribute("aria-label", "Buka menu");
    }

    tombol.addEventListener("click", () => {
        const terbuka = menu.classList.toggle("open");
        tombol.setAttribute("aria-expanded", String(terbuka));
        tombol.setAttribute("aria-label", terbuka ? "Tutup menu" : "Buka menu");
    });

    menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", tutup));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") tutup(); });
    window.addEventListener("resize", () => { if (window.innerWidth > 768) tutup(); });
})();
