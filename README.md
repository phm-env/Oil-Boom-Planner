# Oil Boom Planner

*PT Pertamina Hulu Mahakam · dibuat oleh **Muhammad Afifani Romadhan** ([portofolio](https://muhammad-afifani.github.io/Portofolio) · mk.muhammad.romadhan@pertamina.com)*

Tools ini dibuat untuk mempermudah dalam memvisualkan perencanaan pemasangan oil boom pada pekerjaan yang membutuhkan oil boom, khususnya di area swamp delta atau offshore, supaya perencanaan jumlah kebutuhan oil boom dan penambatan bisa lebih akurat dan pas.

Tool web untuk merencanakan kebutuhan **oil boom** di sekeliling platform, well, GTS, flare, atau area kerja lain, supaya kalau terjadi tumpahan (spill) saat pekerjaan, minyak tetap tertahan di dalam lingkaran boom.

Bisa dibuka di **desktop maupun HP** lewat GitHub Pages, dan tetap bisa dipakai **offline** setelah pernah dibuka sekali.

## Fitur

1. **Gambar area / struktur**
   - Persegi panjang (platform, deck, GTS)
   - Segitiga sama kaki (flare): input *alas + kaki*, *alas + tinggi*, atau *kaki + sudut puncak*
   - Segitiga 3 sisi, lingkaran (sumur/caisson/tangki), poligon beraturan (jacket segi-n)
   - Bentuk bebas: ketuk titik demi titik di kanvas
   - Geser objek, putar (tombol bulat kuning), snap grid 0,5 m, ukuran sisi & sudut tampil di kanvas
   - Beberapa objek sekaligus (mis. platform + jembatan + flare), dilingkari satu boom
2. **Stok oil boom**: daftar jenis boom (panjang per segmen + jumlah unit)
   - **Otomatis**: dicarikan kombinasi stok terbaik (sisa paling sedikit atau segmen paling sedikit)
   - **Manual**: coba sendiri dengan tombol − / + (misal cukup 1 atau perlu 2?)
3. **Tambat & ombak**
   - Mode **tertutup** (kedua ujung disambung di titik A) atau **terbuka** (ujung A dan B diikat di dua titik; sisi B → A dianggap tertutup struktur)
   - Tiap ujung bisa diikat ke **jangkar/pelampung** atau **ke struktur**
   - **Pasak/jangkar tengah**: tambah satu per satu, atur otomatis tiap X m, atau ketik jaraknya
   - Semua titik tambat (A, B, pasak) bisa **digeser langsung di kanvas**
   - Boom digambar **kendur melengkung** di antara titik tambat; panjang gambar = panjang boom sebenarnya
   - **Simulasi ombak & arus** (tinggi ombak, kekuatan arus, arah datang): bagian yang tidak ditambat bergerak, titik tambat diam
   - **Panjang boom tetap (tidak elastis)** saat simulasi: boom plastik tidak bisa molor, jadi gerakan di antara dua titik tambat dibatasi oleh kelonggaran (slack) yang ada; bentang yang tegang nyaris tidak bergeser. Tersedia opsi lama "boleh memanjang-memendek" bila ingin membandingkan
   - Simulasi memakai model tali: boom punya inersia (bergerak halus, tidak melompat antar frame), batas kecepatan, kekakuan lentur (tidak terlipat tajam), panjang ruas tetap, serta terdorong searah arus/ombak; struktur padat dan tiang tetap tidak bisa ditembus
   - Struktur bisa diset **padat** atau **rangka terbuka (kaki-kaki)**: pada rangka terbuka, boom yang kurang tambatan bisa terdorong masuk ke bawah struktur; pada struktur padat boom tertahan di tepinya
   - **Tiang / penghalang padat** dan **deret tiang** (pancang, dolphin, pelampung): tidak ikut dilingkari, tidak bisa ditembus boom – boom terlihat menabrak, tertahan, atau membelok di sekitarnya; bisa juga jadi titik ikat tali
   - Tabel bentang antar titik tambat: panjang, lengkung kendur, ayunan ombak, dan peringatan bila melebihi jarak aman
4. **Hasil & simulasi**
   - Status CUKUP / KURANG, kekurangan ditandai garis merah di kanvas
   - Rincian rumus, tabel "jika pakai satu jenis saja", urutan pemasangan segmen
   - Warna berbeda untuk tiap segmen (1, 2, 3 …) atau sesuai jenis stok
   - Kelebihan boom bisa ditampilkan kendur alami, lingkaran melebar, atau ujung ditumpuk (menyambung seperti spiral)
   - Animasi kapal menarik boom satu per satu, dengan titik sambungan dan nomor segmen
5. **Multi-lapis boom (layer 1, 2, 3)**
   - Lapis kedua/ketiga sebagai cadangan bila lapis 1 bocor, dengan jarak antar lapis yang bisa diatur
   - Kebutuhan & pembagian stok dihitung per lapis (satu segmen tidak dipakai di dua lapis), titik tambat berlaku sama untuk semua lapis
6. **Penjelasan lengkung boom**: tab Hasil menampilkan asal panjang lebih (slack + pembulatan segmen utuh) yang membuat boom terlihat melengkung, beserta tips agar lebih rapat
7. **Halaman pembuka beranimasi & tutorial interaktif**
   - Animasi platform offshore, tumpahan minyak, kapal menarik boom, dan pelampung jangkar; tombol *Mulai* atau *Lihat Tutorial* (bisa dilewati otomatis untuk kunjungan berikutnya)
   - Tutorial langkah demi langkah yang menyorot bagian aplikasi; buka lagi kapan saja dari **Menu → Tutorial cara pakai**
8. **Laporan & berbagi**
   - Ekspor **PDF** dan **Word (.docx)** siap cetak: gambar rencana, perhitungan, stok, urutan segmen, titik tambat, bentang, struktur, asumsi, dan kolom tanda tangan (Dibuat / Diperiksa / Disetujui)
   - Ekspor gambar PNG, cetak langsung, link rencana (WhatsApp/email), simpan/buka file `.json`, undo/redo, simpan otomatis di perangkat

## Tentang, kontak & donasi

Tombol **Tentang** di aplikasi berisi deskripsi tools, pembuat, link portofolio, dan QRIS donasi bila tools ini bermanfaat. Logo PT Pertamina Hulu Mahakam dan logo tools tampil di header aplikasi serta di kop laporan PDF / Word / cetak.

## Logo

Logo Oil Boom Planner: **cincin boom 3 segmen berwarna** (perencanaan segmen & penahanan tumpahan), **tetes minyak** di tengah (tumpahan yang tertahan), **jangkar** (penambatan), dan **gelombang** (perairan swamp delta / offshore).

## Rumus

```
L = (K + 2π·d) × (1 + slack)
```

- **K**: keliling garis luar semua struktur (convex hull, seperti karet gelang yang melingkari semua objek)
- **d**: jarak aman boom dari struktur. Di tiap sudut boom membentuk busur, jadi total tambahannya 2π·d
- **slack**: cadangan panjang karena boom tidak bisa ditarik lurus kencang (arus, angin)
- Jumlah segmen satu jenis = ⌈ L ÷ (panjang segmen − overlap per sambungan) ⌉

Contoh: flare segitiga sama kaki alas 6 m, kaki 8 m, jarak aman 2 m, slack 10%
→ K = 22 m, lintasan = 22 + 12,57 = 34,57 m, **L = 38,02 m**
→ boom 15 m perlu **3 unit**. Kalau stok cuma 2 unit (30 m), statusnya kurang 8 m.

> Nilai jarak aman, slack, dan overlap konektor hanya asumsi perencanaan. Sesuaikan dengan SOP oil spill response di lokasi kerja.

## Mengaktifkan GitHub Pages

1. Gabungkan (merge) branch ini ke `main`.
2. Buka repo di GitHub, lalu **Settings → Pages**.
3. Di bagian **Build and deployment**, pilih *Source*: **Deploy from a branch**, lalu *Branch*: **main** dan folder **/ (root)**, kemudian **Save**.
4. Tunggu 1–2 menit. Link akan muncul di halaman itu, formatnya `https://<user-atau-org>.github.io/<nama-repo>/`.

### Install sebagai aplikasi (PWA)

Setelah dibuka dari link GitHub Pages (https), aplikasi bisa di-install:

- **Chrome / Edge (desktop & Android)**: tombol **Install** di header / Menu → *Install aplikasi*, atau ikon install di address bar.
- **iPhone / iPad (Safari)**: tombol *Bagikan* → **Tambah ke Layar Utama**. Panduan juga muncul di Menu → *Install aplikasi*.

Setelah di-install, aplikasi terbuka seperti aplikasi biasa dan tetap jalan tanpa internet.

## Menjalankan secara lokal

Tidak perlu build. Buka `index.html` langsung di browser, atau jalankan server kecil:

```bash
python3 -m http.server 8000
```

lalu buka `http://localhost:8000`.

## Struktur file

```
index.html            halaman utama
css/style.css         tampilan (responsif desktop/HP + cetak)
js/geometry.js        convex hull, lintasan offset, sampling path
js/optimizer.js       pemilihan kombinasi segmen boom (dynamic programming)
js/app.js             UI, kanvas SVG, model boom & titik tambat, simulasi ombak
js/report.js          pembuat laporan PDF & Word (.docx) tanpa library eksternal
js/onboarding.js      halaman pembuka beranimasi & tutorial interaktif
assets/               logo Pertamina Hulu Mahakam & QRIS donasi
sw.js                 service worker (mode offline)
manifest.webmanifest  ikon & info "Add to Home Screen"
```
