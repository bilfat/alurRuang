# Product Requirements Document — Frontend AlurRuang

| Metadata | Nilai |
|---|---|
| Produk | AlurRuang — portal peminjaman fasilitas kampus |
| Tim | Si Gogo Power Ranger |
| Versi | 1.0 — baseline rancangan MVP |
| Tanggal | 27 November 2026 |
| Audiens | Product, UI/UX, frontend, backend, QA |
| Status | Rancangan siap dibahas dan diimplementasikan; beberapa aturan kampus masih perlu validasi |
| Stack | Next.js (App Router), TypeScript; PostgreSQL dan Python/Google OR-Tools melalui backend |
| Bahasa antarmuka | Indonesia; identifier teknis dan status internal menggunakan bahasa Inggris |

> Dokumen ini menjabarkan rancangan produk yang diusulkan, bukan SOP resmi Telkom University. Dasar utama: klarifikasi pemilik produk dalam percakapan terakhir. Belum ada asumsi akses ke LOGAS, ticketing, atau sistem kampus produksi. Seluruh data contoh adalah simulasi. Kata **wajib** berarti kebutuhan MVP (P0), kecuali ditandai P1/P2. Rincian UI adalah baseline yang dapat disesuaikan tanpa mengubah aturan bisnis.

## 0. Cara menggunakan dokumen

- §1–5: tujuan, batasan, aktor, proses bisnis dan state machine.
- §6–7: information architecture, route, navigasi, layout dan komponen bersama.
- §8–13: spesifikasi setiap halaman publik, autentikasi dan empat dashboard.
- §14–15: detail modal, drawer, dialog, popup, form dan validasi.
- §16–19: konflik, OR-Tools, application recovery, kontrak data, keamanan dan aksesibilitas.
- §20–23: acceptance criteria, pengujian, delivery, keputusan terbuka dan cross-check.
- Gunakan ID halaman (`P01`, `D01`, dst.), ID modal (`M01`, dst.) dan ID proses (`B01`, dst.) sebagai referensi pada tiket, desain Figma dan pengujian.
- Route contoh menggunakan `[id]` untuk parameter internal; jangan expose ID numerik berurutan pada portal publik.

## 1. Ringkasan produk

AlurRuang menyatukan katalog fasilitas, kalender, pengajuan surat, persetujuan, pengajuan ke gedung, booking dan penanganan konflik dalam satu portal. Mahasiswa/UKM/Ormawa dapat mengajukan tanpa akun. Admin menggunakan dashboard sesuai kewenangan. Sistem tidak menggantikan keputusan manusia dan tidak menjanjikan percepatan ACC Ditmawa.

### 1.1 Fakta alur yang sudah diklarifikasi

| Fasilitas umum | Fasilitas fakultas |
|---|---|
| Surat diajukan ke Ditmawa. | Surat diajukan ke kemahasiswaan fakultas pemilik ruangan. |
| Setelah surat ACC, pemohon harus melakukan submit tahap kedua kepada pengelola gedung LOGAS/ASUS. | Tidak ada submit tambahan ke gedung. |
| Pengajuan tahap kedua muncul dalam daftar surat masuk per gedung. | Fakultas sendiri memeriksa/menyetujui surat serta menginput dan mengelola data/jadwal ruangan. |
| LOGAS/ASUS mengelola daftar fasilitas umum dan jadwal. | Fakultas mengelola daftar fasilitas fakultas. |

### 1.2 Keputusan rancangan MVP

1. Satu sistem dan kalender bersama; setiap data dimiliki unit pengelola yang berwenang.
2. Pemohon tidak membuat akun. Pelacakan awal menggunakan nama pemohon + nama event. Akses detail pribadi dan aksi mutasi menggunakan tautan privat/kode akses acak; pencarian nama tidak memberi otorisasi.
3. Pengajuan fasilitas umum tetap dua tahap. Setelah ACC Ditmawa, pemohon menekan **Ajukan ke pengelola gedung**. AlurRuang membawa data dan surat ACC yang masih berlaku, bukan mengisi ulang semuanya. Tidak diteruskan otomatis tanpa tindakan pemohon.
4. Fasilitas fakultas cukup sekali submit. Admin Fakultas menyetujui surat dan mengonfirmasi booking dalam satu aksi atomik jika seluruh prasyarat terpenuhi. Tidak membuat inbox gedung terpisah untuk fakultas.
5. Pengajuan pending terlihat sebagai permintaan bersaing, bukan pemesanan terkonfirmasi. Booking resmi baru terjadi setelah keputusan pengelola berwenang dan pemeriksaan slot terakhir.
6. OR-Tools memberi rekomendasi alternatif untuk beberapa pengajuan; keputusan final tetap manusia. Jika tidak ada opsi, sistem menjelaskan kondisi tersebut.
7. Pembina, pimpinan, kebersihan, satpam tidak memiliki dashboard MVP. Dokumen yang disyaratkan tetap dapat diunggah; SOP tambahan yang wajib tidak boleh dianggap hilang hanya karena belum didigitalisasi.
8. Satu pengajuan MVP = satu event, satu fasilitas, satu interval waktu kontinu. Event berulang, booking beberapa ruangan sekaligus dan penggabungan permohonan di luar MVP. Optimasi tetap mendukung beberapa pengajuan independen sekaligus.
9. Perubahan ruangan/jadwal yang memengaruhi surat ACC dianggap perlu pemeriksaan ulang (default konservatif), sampai SOP perubahan dikonfirmasi. Riwayat dan versi lama tidak dihapus.
10. Super Admin tidak dapat memberikan ACC operasional dengan role Super Admin. Akses audit bersifat terbatas, bukan jalan pintas approval.

### 1.3 Tujuan, metrik dan non-goals

| Tujuan | Ukuran keberhasilan (target evaluasi, bukan hasil yang sudah dicapai) |
|---|---|
| Memudahkan akses | Pengguna menyelesaikan alur dari katalog hingga submit tanpa login; ukur task completion dan langkah input ulang. |
| Transparansi | Pengguna membedakan surat ACC dan booking confirmed; status dan tindakan berikutnya selalu terlihat. |
| Mengurangi rework | Ukur langkah/input/dokumen yang dapat dipertahankan saat recovery dibanding alur manual simulasi. |
| Mendeteksi benturan | Uji ketepatan deteksi overlap pending dan confirmed, termasuk batas waktu dan blokir. |
| Alternatif feasible | Ukur proporsi rekomendasi yang memenuhi seluruh hard constraints dan waktu pencarian alternatif dibanding baseline first-available/greedy. |
| Otorisasi tepat | Uji tidak ada akses lintas unit, perubahan tanpa izin atau double booking pada skenario concurrent. |

**Di luar MVP (P2):** integrasi sistem asli, SSO kampus, tanda tangan elektronik tersertifikasi, aplikasi mobile native, billing, maintenance ticketing, inventaris barang, recurring events, multi-room request, prediksi waktu ACC, LLM, XGBoost, process mining. Notifikasi email/WA aktif (P1), ekspor CSV/PDF ringkasan (P1) bukan syarat alur inti. Audit internal dan timestamp tetap diperlukan; tidak membuat fitur analitik durasi proses sebagai produk utama.

## 2. Role, ownership dan otorisasi

### 2.1 Lima jenis akses

| Kode | Label UI | Login | Scope | Tujuan |
|---|---|---|---|---|
| PUBLIC | Pemohon | Tidak | Katalog publik dan pengajuan miliknya melalui token privat | Ajukan, lacak, revisi, lanjutkan ke gedung, terima alternatif, batalkan. |
| DITMAWA | Admin Ditmawa | Ya | Surat fasilitas umum | Review administratif, ACC/revisi/tolak surat, lihat kalender dan status booking terkait. |
| LOGAS | Admin LOGAS/ASUS | Ya | Fasilitas umum sesuai assignment gedung | Kelola gedung/ruang/jadwal, tangani pengajuan tahap kedua, konflik, konfirmasi booking. |
| FACULTY | Admin Kemahasiswaan Fakultas | Ya | Satu atau beberapa fakultas yang ditugaskan | Kelola fasilitas fakultas, persetujuan surat dan booking, konflik dan jadwal. |
| SUPER_ADMIN | Super Admin | Ya | Konfigurasi global; audit metadata sesuai izin | Kelola akun, unit, assignment, aturan dasar. Bukan pemberi ACC. |

Tidak membuat role per gedung/per fakultas. Admin LOGAS dapat memiliki izin tambahan `manage_public_buildings` untuk menambah gedung umum dan memperoleh assignment setelah dibuat; petugas gedung biasa hanya mengelola gedung yang ditugaskan. Admin Fakultas memiliki `faculty_ids`. Super Admin mengelola assignment. Jika petugas merangkap peran, untuk MVP gunakan satu role utama per akun; multi-role switcher di luar MVP. Satu dashboard LOGAS menyediakan filter gedung, bukan aplikasi berbeda per gedung.

### 2.2 Ownership data dan permission matrix

`R` baca, `W` kelola, `A` putuskan, `O` milik sendiri (token privat), `S` scope unit/gedung, `—` tidak memiliki akses. Seluruh scope diverifikasi server pada setiap request, bukan sekadar menyembunyikan UI.

| Kemampuan | PUBLIC | DITMAWA | LOGAS | FACULTY | SUPER_ADMIN |
|---|---|---|---|---|---|
| Katalog & kalender publik (tanpa identitas) | R | R | R | R | R |
| Buat pengajuan | W | — | — | — | — |
| Tracking ringkas nama + event | R terbatas | — | — | — | — |
| Detail privat, surat, revisi, submit gedung, recovery, cancel | O | — | — | — | — |
| Baca surat fasilitas umum | O | R | R-S setelah tahap kedua | — | metadata saja |
| Review/ACC/revisi/tolak surat umum | — | A | — | — | — |
| Review/konfirmasi booking umum | — | R | A-S | — | — |
| Review surat + booking fakultas | O (baca milik) | — | — | A-S | — |
| Data gedung umum | R publik | R | W-S + izin create | — | assignment/metadata |
| Data ruangan umum | R publik | R | W-S | — | assignment/metadata |
| Data gedung/ruang fakultas | R publik | R publik | R publik | W-S | assignment/metadata |
| Jadwal internal, blokir, input booking eksternal | — | R ringkasan umum | W-S | W-S | metadata saja |
| Lihat konflik pending sebelum surat ACC | ringkasan | R umum | R-S ringkasan | R-S | metadata saja |
| Jalankan optimizer / buat penawaran alternatif | — (lihat/terima tawaran) | — (lihat ringkasan) | W-S | W-S | — |
| Pembatalan booking | O (permintaan) | — | A-S | A-S | — |
| Reissue kode guest setelah verifikasi eksternal | — | W umum pra-submit | W-S tahap gedung | W-S | — |
| Kelola akun, unit, assignment, policy | — | — | — | — | W |
| Audit | O riwayat sendiri | R aktivitas relevan | R-S | R-S | R metadata |

Ditmawa dapat melihat status operasional pengajuan umumnya, tetapi tidak mengubah jadwal. LOGAS dapat melihat indikator jumlah pending sejak pengajuan surat awal, tetapi dokumen dan identitas pemohon baru tersedia setelah pemohon submit ke gedung tersebut. Fakultas tidak melihat dokumen fasilitas umum ataupun fakultas lain. Super Admin tidak mendapat akses dokumen privat secara default. Fasilitas nonaktif tetap tersedia dalam riwayat; jangan hard-delete data yang dirujuk pengajuan.

### 2.3 Model assignment

- `unit`: `DITMAWA`, `LOGAS`, atau `FACULTY` dengan ID unik; fakultas disimpan sebagai unit terpisah.
- `building`: memiliki `owner_unit_id`, `facility_type` (`PUBLIC` / `FACULTY`), status aktif/nonaktif.
- `room`: memiliki `building_id`, `owner_unit_id` diwariskan, `approval_route` dihitung berdasarkan jenis dan unit. Gedung yang disewa sebagai satu kesatuan direpresentasikan sebagai satu room bookable. Tidak boleh ada dua resource tumpang tindih untuk satu area fisik dalam MVP (misalnya sewa seluruh GSG dan sebagian GSG sebagai resource independen tanpa aturan eksklusivitas).
- `admin_assignment`: menghubungkan admin ke fakultas atau gedung. Perubahan owner/assignment bukan cara memindahkan booking; perlu pemeriksaan dependensi dan audit.
- Katalog hanya memuat fasilitas yang diaktifkan dan dapat dipinjam; resource internal yang tidak dapat dipinjam boleh tetap dipakai pada kalender internal bila dibutuhkan.

## 3. Proses bisnis end-to-end

### B01 — Provisioning fasilitas dan akun

1. Super Admin login → S02/S03 membuat unit, akun admin, role dan scope.
2. Super Admin menetapkan izin LOGAS pembuat gedung dan fakultas tujuan. Akun baru menggunakan aktivasi aman (M26); jangan menampilkan password permanen.
3. LOGAS menambahkan gedung umum (L05 → L06) dan ruangan (L07 → L08). Fakultas menambahkan gedung fakultas bila diperlukan (F06) dan ruangan (F07 → F08).
4. Pengelola mengisi kapasitas, fasilitas, jam operasional, syarat dokumen, status publikasi dan kalender blokir. Sistem memvalidasi owner, duplikasi dan prasyarat aktif.
5. Fasilitas aktif dengan jadwal valid muncul di P02–P04. Admin dapat mengubah metadata atau menonaktifkan bila tidak ada booking/pengajuan aktif yang terpengaruh; jika ada, tampilkan dependensi dan arahkan penyelesaian, bukan menghapus diam-diam.

### B02 — Pengajuan awal oleh pemohon

1. Pemohon membuka P01 → P02/P04, memilih fasilitas dan interval. P03 menampilkan detail dan kalender yang sama dengan P04.
2. Sistem menandai slot confirmed, blocked, pending atau tersedia. Pending boleh diajukan dengan peringatan M02; confirmed/blocked tidak bisa dijadikan slot baru. Pemeriksaan kapasitas, fasilitas, jam operasional, lead time dan kebijakan dilakukan server.
3. P05 wizard mengumpulkan data pemohon, event, kebutuhan, waktu, fleksibilitas, dan dokumen. Jenis jalur ditentukan oleh fasilitas, bukan dipilih bebas sebagai role penerima.
4. Review akhir → M03 → server revalidasi slot/policy dan simpan pengajuan sekali (idempotency). Status surat `PENDING_REVIEW`. Booking umum `NOT_SUBMITTED`; fakultas `PENDING`. Keduanya masuk daftar demand pending untuk deteksi konflik.
5. P06 menampilkan ringkasan, kode akses privat, petunjuk penyimpanan dan tracking. Data tidak dipublikasikan. D01/D02 atau F01/F02 memperoleh pengajuan sesuai jalur.
6. Jika slot berubah menjadi confirmed saat submit: jangan simpan booking/pengajuan invalid; pertahankan draft lokal di memori, tampilkan M02 dan minta pilih alternatif. Jika hanya pending baru, revalidasi dan minta konfirmasi warning bila dibutuhkan.

### B03 — Review surat fasilitas umum

1. D02 → D03: Ditmawa membaca data, dokumen versi aktif, persyaratan, riwayat, indikator jadwal. Keputusan surat hanya pada `PENDING_REVIEW` dan lifecycle `ACTIVE`. Tidak dapat edit field permohonan atau mengubah kalender.
2. Admin pilih ACC (M08), minta revisi (M09) atau tolak (M10). ACC memerlukan checklist administratif dan dokumen/bukti ACC sesuai kebijakan prototype. Simpan aktor, waktu, catatan, versi surat yang diputuskan.
3. ACC → surat `APPROVED`, booking tetap `NOT_SUBMITTED`. P09 memperlihatkan **Surat disetujui — belum booking**. Surat muncul pada riwayat Ditmawa, belum pada inbox tahap kedua LOGAS.
4. Minta revisi → `REVISION_REQUIRED`; pemohon P10 memperbaiki bagian yang ditandai dan submit ulang ke Ditmawa (B07). Tolak → surat `REJECTED`, demand tidak aktif, tidak ada submit gedung. Pemohon melihat alasan yang ditujukan kepadanya.
5. Jika slot sudah confirmed oleh pihak lain, jangan ACC seolah slot tersedia. Tampilkan peringatan dan opsi recovery; baseline MVP mencegah ACC atas jadwal yang sudah pasti tidak feasible sampai pemohon memperbarui jadwal. Pending overlap saja tidak memblokir review.

### B04 — Submit ke gedung (khusus umum)

1. Pemohon P09 melihat CTA **Ajukan ke pengelola gedung** hanya jika surat ACC versi aktif, booking `NOT_SUBMITTED`, pengajuan masih aktif dan token valid.
2. P11 menampilkan data dari surat ACC, gedung/ruangan tujuan, dokumen yang dibawa, persyaratan tambahan gedung jika ada. Field yang menentukan surat terkunci; perubahan harus melalui P13/P10.
3. Pemohon konfirmasi M12; backend revalidasi versi ACC, assignment, slot dan policy. Jika valid, buat/aktifkan tahap booking pada pengajuan yang sama. `booking_status=PENDING`; surat tetap `APPROVED`.
4. L02 menampilkan surat masuk per gedung (inbox default hanya tahap kedua); L03 menampilkan dokumen yang diizinkan. P09 menunjukkan **Menunggu konfirmasi LOGAS/ASUS**. P11 tidak tersedia untuk fakultas.
5. Klik ganda/retry tidak membuat booking baru. Jika confirmed/block muncul sebelum submit, tetap `NOT_SUBMITTED`, masuk penanganan konflik B08; jangan reset surat tanpa alasan. Jika pemohon belum melakukan tahap ini, Ditmawa tidak otomatis membuat reservasi.

### B05 — Review booking fasilitas umum

1. LOGAS memilih gedung di L02 → L03 membaca surat ACC aktif, kebutuhan, interval, kondisi ruangan, kalender dan conflict warning. Admin hanya memutuskan fasilitas dalam scope dan tahap yang sudah disubmit.
2. Konfirmasi booking (M13) → pemeriksaan server atomik terhadap overlap confirmed/blocked, kapasitas, fasilitas, jam, policy, versi approval dan status aktif. Jika berhasil: booking `CONFIRMED`, kalender resmi langsung berubah dari database yang sama; tidak perlu input ulang ke kalender AlurRuang.
3. Minta revisi operasional (M09) → booking `REVISION_REQUIRED`; jika perubahan memengaruhi surat, route kembali ke Ditmawa (B07/B08), bukan ACC oleh LOGAS. Tolak (M10) → booking `REJECTED`, surat tetap ACC historis, demand tidak aktif; alasan terlihat pemohon.
4. Jika slot tidak tersedia, tandai conflict flag/issue, buka L10/L11 dan tawarkan alternatif B08; jangan konfirmasi slot yang bentrok. Pending lain yang terdampak mendapatkan indikator konflik tanpa otomatis ditolak/dihapus.
5. Konfirmasi bukan bukti tanda tangan elektronik resmi. Bukti booking/ACC di P14 adalah dokumen ringkasan prototype, bukan surat institusi resmi kecuali kampus menyediakan otorisasi dan bukti yang sesuai.

### B06 — Review fasilitas fakultas

1. P05 submit → F02/F03. Fakultas memeriksa surat, kelengkapan, kalender, aturan dan conflict warning dalam satu jalur.
2. **Setujui surat & konfirmasi booking** (M14) → server melakukan satu transaksi: keputusan surat `APPROVED` dan booking `CONFIRMED` serta reservasi slot. Bila slot tidak valid, keduanya tidak berubah menjadi approved/confirmed oleh aksi gagal tersebut; tampilkan konflik.
3. Minta revisi (M09) → surat `REVISION_REQUIRED` dan booking `REVISION_REQUIRED`; tolak (M10) → keduanya `REJECTED`. Pemohon kembali P10 atau melihat hasil. Tidak ada P11.
4. Jika bentrok, F10/F11 membantu mencari alternatif dalam scope. Penerimaan alternatif mengembalikan pengajuan ke review fakultas tujuan sesuai B08. Tidak ada Ditmawa untuk fasilitas fakultas.

### B07 — Revisi pengajuan

1. Admin meminta revisi dengan daftar field/dokumen, alasan publik, catatan internal opsional. Pemohon membuka P09 → P10 dengan token.
2. P10 memuat data sebelumnya, menunjukkan field yang diminta dan dokumen versi aktif. Field lain read-only kecuali aturan mengizinkan. Mengganti dokumen membuat versi baru; file lama tersimpan pada audit yang berizin.
3. Submit ulang (M11) → validasi server, simpan versi permohonan baru, catat perubahan, kembalikan ke reviewer yang berwenang. Revisi administratif umum kembali Ditmawa dan booking belum dapat diputuskan; revisi operasional yang tidak memengaruhi surat kembali LOGAS gedung tujuan; fakultas kembali fakultas.
4. Jika perubahan memengaruhi surat ACC (default: room, waktu, judul event, penanggung jawab, dokumen inti), ACC aktif diinvalidasi, persetujuan historis tetap tercatat, booking umum `NOT_SUBMITTED` dan harus melalui ACC Ditmawa dan submit gedung ulang. Tidak ada booking resmi yang diam-diam dipindah.
5. Jika ditolak final, pemohon tidak dapat mengedit pengajuan tersebut; bisa buat pengajuan baru. Recovery hanya untuk pengajuan aktif atau kasus yang admin secara eksplisit menawarkan sebelum penolakan final.

### B08 — Konflik, rekomendasi dan application recovery

1. Sistem mencatat overlap sejak pengajuan awal. Pending vs pending = potensi konflik; pending vs confirmed/block = slot asal tidak feasible. Pengajuan terminal tidak dihitung sebagai demand.
2. D03 melihat warning; pengelola L10/F10 memilih kelompok konflik dan membuka L11/F11. Boleh menjalankan optimizer terhadap data scope yang sah; pengajuan sebelum submit gedung hanya sebagai demand anonim/read-only, bukan objek konfirmasi LOGAS. Rekomendasi yang akan ditawarkan kepada pemohon memerlukan hak akses tahap booking yang sesuai.
3. Optimizer menghasilkan usulan alokasi feasible, tidak memesan. Admin meninjau, memilih alternatif bagi pengajuan yang dapat dikelolanya, mengirim penawaran M18. Penawaran tidak menjamin ketersediaan dan punya masa berlaku (usulan 24 jam, konfigurasi).
4. Pemohon P09 → P12 memilih tawaran; P13 memperlihatkan perbandingan sebelum/sesudah dan dampak dokumen/ACC. Penerimaan M19 revalidasi versi dan slot. Menolak/opsi habis → status asal tetap aktif dengan conflict flag, admin bisa tawarkan lagi atau putuskan. Tidak ada alternatif → tampilkan alasan dan pilihan ganti preferensi (dengan izin) atau hubungi pengelola.
5. Untuk konflik sebelum submit gedung: pemohon dapat mengusulkan ganti slot pada P13 melalui pencarian alternatif self-service yang tervalidasi (jika status memungkinkan), atau minta bantuan di P09. Ditmawa memproses revisi bila perubahan memengaruhi surat. Untuk MVP, LOGAS tidak melihat dokumen yang belum diteruskan ke gedung. Jika pemohon belum submit gedung, LOGAS hanya melihat agregat pending dan tidak membuat penawaran personal.
6. Jika alternatif tetap dalam unit dan tidak memengaruhi surat (hanya jika policy mengizinkan dan reviewer memvalidasi), kembali ke tahap booking terkait. Default MVP: perubahan ruangan/waktu memerlukan review surat ulang. Jika unit atau jenis fasilitas berubah, route baru mengikuti owner target; reset approval aktif dan booking stage, batalkan penawaran lama, jangan memberikan akses dokumen ke unit lama yang sudah tidak berwenang kecuali audit yang sah.
7. Satu versi pengajuan aktif, satu room/time aktif. Simpan versi lama, alasan recovery, dokumen yang dipertahankan, perlu diganti atau perlu direview. Jika target berubah saat apply, jangan overwrite data; tampilkan M20 dan muat alternatif terbaru. Setelah review baru, booking kembali diputuskan manusia.
8. Tidak mengubah atau memindahkan booking confirmed secara otomatis. Perubahan setelah booking confirmed pada MVP melalui permintaan pembatalan dan pengajuan baru; workflow reschedule confirmed terintegrasi di luar scope.

### B09 — Manajemen kalender, blokir dan booking eksternal

1. L04/F04 menunjukkan kalender scope: confirmed, blokir, pending (overlay opsional), jadwal eksternal/manual. Klik event M16; klik slot kosong M15 atau M24 (jika punya izin).
2. Blokir untuk maintenance, kuliah, event internal; pilih room, waktu, alasan publik opsional dan alasan internal. Backend menolak overlap dengan confirmed/block kecuali kebijakan eksplisit; MVP tidak menyediakan override. Pending yang terdampak diberi conflict flag dan tampil di daftar konflik.
3. Input booking eksternal/manual (M24) untuk merepresentasikan jadwal yang sah dari luar AlurRuang agar kalender tidak palsu kosong. Isi referensi, ruang, interval, alasan/kegiatan internal, konfirmasi sumber. Tidak mengarang surat ACC atau pemohon; jenis record `EXTERNAL` terpisah, berizin dan diaudit. Konflik dengan confirmed/block ditolak.
4. Edit/hapus blokir atau booking eksternal via M16/M17. Ulangi pemeriksaan atomik, jangan edit booking yang berasal dari permohonan melalui modal kalender. Jika jadwal dihapus, hitung ulang conflict flag; jangan auto-ACC pending.
5. Pengelola jadwal fakultas dan LOGAS hanya menulis scope sendiri. Ditmawa kalender read-only, publik hanya status ketersediaan tanpa nama/kontak/event pribadi.

### B10 — Pembatalan dan akhir kegiatan

1. Sebelum booking confirmed, pemohon dapat membatalkan langsung (M21) menggunakan token; seluruh demand aktif berhenti, penawaran invalid, surat/booking historis tidak dihapus.
2. Setelah confirmed, pemohon P09 meminta pembatalan (M21). Status pembatalan `REQUESTED`, booking tetap `CONFIRMED` dan slot tetap terkunci sampai pengelola menyetujui M22. Jika disetujui: booking `CANCELLED`, slot dilepas atomik; jika ditolak: booking tetap confirmed, alasan publik dicatat.
3. Pengelola dapat memulai pembatalan confirmed karena alasan operasional melalui M22 dengan alasan wajib dan audit; MVP tidak mendukung pemindahan otomatis. Surat lama tetap riwayat, keseluruhan pengajuan terminal.
4. Setelah waktu booking berakhir, UI menampilkan **Waktu peminjaman berakhir** berdasarkan server time (derived, bukan bukti fasilitas dikembalikan). Tidak ada workflow checkout/pemeriksaan fisik karena belum dikonfirmasi. Admin dapat melihat riwayat.

### B11 — Tracking dan akses pemohon tanpa akun

1. P07 meminta nama dan nama event dengan exact normalized match (trim, case-insensitive; tidak autocomplete publik). Respons lookup dibatasi, rate limit, captcha/anti-abuse bila diperlukan. Jika tidak ditemukan, pesan generik; jika banyak hasil, minta kode akses tanpa membocorkan daftar orang/event.
2. P08 hanya menampilkan status umum dan tindakan berikutnya bila hasil tunggal; tidak menampilkan NIM, email, surat, tanggal/jam rinci, catatan internal atau kode akses. Untuk hasil ganda, langsung minta kode; kode saja tidak boleh ditampilkan dari pencarian.
3. P08 → M05/tautan privat → P09. Token acak berentropi tinggi, diperlakukan sebagai kredensial; validasi server, expire/revoke sesuai policy, hash di server. Tautan ditukar sesi guest aman via endpoint; URL bersih setelah exchange, hindari analytics/referrer membawa secret. Semua mutasi menggunakan sesi guest scope satu pengajuan + CSRF protection bila cookie.
4. P09 mengarahkan ke P10/P11/P12/P13/P14 sesuai state, menyajikan riwayat publik dan keputusan. Kode/tautan hilang → M06; MVP pemulihan melalui verifikasi oleh petugas berwenang di luar aplikasi, lalu reissue akses via M38, bukan lookup nama. Prosedur verifikasi identitas harus ditetapkan kampus sebelum produksi. Notifikasi email otomatis opsional P1; simpan kode/tautan saat P06.
5. P08 status minimal adalah kompromi yang mengikuti keinginan owner; bila kebijakan privasi kampus tidak mengizinkan status publik berdasarkan nama+event, nonaktifkan hasil P08 tanpa token dan gunakan lookup sebagai langkah pertama verifikasi. Tidak ada browsing daftar pengajuan publik.

### B12 — Administrasi, akses dan audit

1. Admin login A01, server mengarahkan dashboard role. Super Admin mengelola akun S02, unit S03, assignment S04, konfigurasi S05, audit S06. Admin mengelola profil sendiri A03, logout M07.
2. Role dan scope tidak dapat diubah sendiri. Mutasi akun, penonaktifan unit, reassignment dan perubahan policy membutuhkan konfirmasi + audit. Jangan nonaktifkan admin terakhir yang berwenang untuk unit aktif atau Super Admin terakhir; tampilkan dependensi.
3. Semua approval, booking, revisi, perubahan jadwal, recovery, pembatalan, perubahan akun/policy menyimpan actor, timestamp, entity, perubahan dan alasan. Audit UI hanya baca dan redaksi data sensitif; publik hanya timeline miliknya.

## 4. State machine dan label UI

Backend merupakan sumber kebenaran; frontend tidak menebak status berdasarkan warna atau keberadaan dokumen. Pisahkan `letter_status`, `booking_status`, `conflict_state`, `cancellation_status`, dan `request_lifecycle`. Satu `active_revision_id` dan `version` untuk concurrency.

### 4.1 Status dasar

| Field | Enum | Label UI / makna |
|---|---|---|
| letter_status | PENDING_REVIEW | Surat sedang diperiksa |
| letter_status | REVISION_REQUIRED | Surat perlu revisi |
| letter_status | APPROVED | Surat disetujui (belum tentu booking) |
| letter_status | REJECTED | Surat ditolak |
| booking_status | NOT_SUBMITTED | Belum diajukan ke gedung (khusus umum) |
| booking_status | PENDING | Menunggu konfirmasi peminjaman |
| booking_status | REVISION_REQUIRED | Peminjaman perlu revisi |
| booking_status | CONFIRMED | Booking terkonfirmasi |
| booking_status | REJECTED | Peminjaman ditolak |
| booking_status | CANCELLED | Booking dibatalkan |
| conflict_state | NONE / POTENTIAL / SLOT_UNAVAILABLE | Tidak ada konflik / Ada permintaan bersaing / Slot asal tidak tersedia |
| cancellation_status | NONE / REQUESTED / APPROVED / DENIED | Tidak ada / Menunggu keputusan / Pembatalan disetujui / Ditolak |
| request_lifecycle | ACTIVE / CLOSED | Aktif / Ditutup (ditolak, dibatalkan; booking lewat waktu ditampilkan derived) |
| offer_status | OPEN / ACCEPTED / DECLINED / EXPIRED / INVALIDATED | Status penawaran alternatif; bukan status booking |

Konflik merupakan flag independen (bukan status tunggal yang menghapus approval). `CLOSED` tidak menghapus status surat historis. `NOT_SUBMITTED` untuk fasilitas umum sampai pemohon menekan submit gedung; pada fasilitas fakultas mulai `PENDING` dan tidak pernah membutuhkan aksi tahap kedua.

### 4.2 Transisi yang diizinkan

| Aktor / aksi | Syarat | State sesudah sukses | Halaman / modal |
|---|---|---|---|
| Pemohon submit umum | valid slot, form, docs | surat PENDING_REVIEW; booking NOT_SUBMITTED; ACTIVE | P05/M03 → P06 |
| Pemohon submit fakultas | valid slot, form, docs | surat PENDING_REVIEW; booking PENDING; ACTIVE | P05/M03 → P06 |
| Ditmawa ACC | umum, PENDING_REVIEW, versi valid | surat APPROVED; booking NOT_SUBMITTED | D03/M08 |
| Ditmawa minta revisi | umum, PENDING_REVIEW | surat REVISION_REQUIRED; booking NOT_SUBMITTED | D03/M09 |
| Ditmawa tolak | umum, PENDING_REVIEW | surat REJECTED; booking NOT_SUBMITTED; CLOSED | D03/M10 |
| Pemohon submit gedung | umum, APPROVED, NOT_SUBMITTED, ACTIVE | booking PENDING | P11/M12 → P09 |
| LOGAS konfirmasi | umum, APPROVED, PENDING, slot valid | booking CONFIRMED | L03/M13 |
| LOGAS revisi | umum, APPROVED, PENDING | booking REVISION_REQUIRED | L03/M09 |
| LOGAS tolak | umum, APPROVED, PENDING | booking REJECTED; CLOSED | L03/M10 |
| Fakultas approve | fakultas, PENDING_REVIEW + PENDING, slot valid | APPROVED + CONFIRMED (atomik) | F03/M14 |
| Fakultas revisi | fakultas, PENDING_REVIEW + PENDING | keduanya REVISION_REQUIRED | F03/M09 |
| Fakultas tolak | fakultas, PENDING_REVIEW + PENDING | keduanya REJECTED; CLOSED | F03/M10 |
| Pemohon resubmit surat | ACTIVE, surat REVISION_REQUIRED | PENDING_REVIEW; booking NOT_SUBMITTED umum / PENDING fakultas | P10/M11 → P09 |
| Pemohon resubmit operasional | ACTIVE, booking REVISION_REQUIRED; ACC tetap valid | booking PENDING | P10/M11 → P09 |
| Pemohon resubmit perubahan material | ACTIVE, diizinkan revisi/recovery | approval aktif reset; PENDING_REVIEW; booking menurut jalur | P10/P13/M11/M19 |
| Pengelola membuat offer | ACTIVE, izin scope dan stage | offer OPEN; status surat/booking tidak berubah | L11/F11/M18 |
| Pemohon terima offer / apply alternatif | ACTIVE, belum confirmed, revalidasi target | versi baru; route/stage sesuai perubahan; offer ACCEPTED jika ada | P12/P13/M19 |
| Pemohon tolak offer | offer OPEN | offer DECLINED, status pengajuan tetap | P12/M29 |
| Sistem expire offer | masa berlaku berakhir | offer EXPIRED, status pengajuan tetap | P12 |
| Pemohon batal sebelum confirmed | ACTIVE, booking bukan CONFIRMED | booking CANCELLED; CLOSED | P09/M21 |
| Pemohon minta batal confirmed | CONFIRMED dan kegiatan belum mulai | cancellation REQUESTED; slot tetap confirmed | P09/M21 |
| Pengelola approve/tolak cancel | CONFIRMED, REQUESTED | APPROVED + CANCELLED + CLOSED / DENIED + CONFIRMED | L03/F03/M22 |
| Pengelola batal operasional | CONFIRMED, izin, alasan | cancellation APPROVED; booking CANCELLED; CLOSED | L03/F03/M22 |

Semua mutasi memerlukan expected version, actor permission, audit, dan idempotency untuk aksi create/confirm. Status stale (HTTP 409) → M20, reload data, jangan mengirim ulang keputusan secara diam-diam. Jika perubahan jadwal mengubah conflict flag, frontend refresh kalender dan detail.

### 4.3 Prioritas status gabungan pada kartu pemohon

Urutan: CLOSED (dibatalkan/ditolak) → cancellation REQUESTED → booking CONFIRMED (atau waktu berakhir) → revisi surat/booking → slot asal tidak tersedia (CTA alternatif bila diizinkan) → surat PENDING_REVIEW → umum ACC + NOT_SUBMITTED (CTA submit gedung) → booking PENDING → fallback status tidak dikenal (refresh/support). Conflict POTENTIAL ditampilkan sebagai warning tambahan, bukan status pengganti. Pada detail tampilkan status surat dan booking secara terpisah selalu; `APPROVED` tidak boleh diberi label “Peminjaman berhasil” jika booking belum `CONFIRMED`.

## 5. Business rules lintas fitur

| ID | Aturan | Implikasi UI |
|---|---|---|
| BR01 | Interval `[start,end)`; overlap jika startA < endB dan startB < endA. | Booking 08.00–10.00 dan 10.00–12.00 tidak bentrok kecuali policy buffer. |
| BR02 | Zona waktu Asia/Jakarta, penyimpanan timestamp UTC. | Seluruh kalender/form menampilkan WIB; tanggal dan jam eksplisit, bukan timezone perangkat. |
| BR03 | Hanya confirmed, blokir dan booking eksternal yang mengunci slot. | Pending tetap dapat dipilih setelah warning; tidak menggunakan warna availability yang sama dengan confirmed. |
| BR04 | Konfirmasi booking memerlukan validasi atomik di backend. | UI disable saat submit, tetapi bukan mekanisme pencegahan double booking. |
| BR05 | Kebutuhan kapasitas, fasilitas wajib, jam operasional, policy akses dan jadwal harus terpenuhi. | Alasan invalid per field/slot; tidak bisa dipaksa lewat UI. |
| BR06 | Approval mengikuti owner fasilitas yang diminta, bukan fakultas asal pemohon. | Pemohon tidak memilih admin penerima secara bebas. Akses lintas fakultas mengikuti policy. |
| BR07 | ACC Ditmawa tidak sama dengan booking. | Badge dan timeline dua tahap; CTA submit gedung hanya saat memenuhi syarat. |
| BR08 | Permohonan umum yang belum submit ke gedung tidak masuk inbox LOGAS. | Hanya agregat demand pending muncul di kalender/konflik; detail personal dibatasi. |
| BR09 | Revisi material invalidasi approval aktif; bukti lama historis. | Dialog dampak dan timeline versi; tidak ada auto-ACC ulang. |
| BR10 | Slot confirmed tidak dapat dioptimasi ulang tanpa pembatalan/keputusan sah. | Optimizer menganggap confirmed, block, external sebagai fixed obstacles. |
| BR11 | Dokumen hanya dapat dilihat oleh pemohon terverifikasi dan reviewer yang berwenang. | Preview/download lewat URL temporer terotorisasi. |
| BR12 | Data yang punya riwayat tidak dihapus keras. | Nonaktif/arsip; tampilkan dependensi sebelum mutasi. |
| BR13 | Kegagalan tidak boleh mengubah tampilan seolah berhasil. | Toast sukses hanya setelah response server; draft/input dipertahankan saat gagal. |
| BR14 | Policy dan assignment harus diperiksa pada setiap akses. | Jika izin dicabut, tampilkan 403, bersihkan cache privat, arahkan ke halaman aman. |
| BR15 | Pending tidak dibiarkan membingungkan ketersediaan. | Jangan auto-expire permohonan kecuali policy eksplisit; ketika interval berakhir, keluarkan dari demand aktif (derived), beri label kedaluwarsa waktu, blokir tindakan lama. |
| BR16 | Operasional room yang sudah ada harus tercermin di kalender. | Input eksternal/manual atau blokir; dashboard tidak mengasumsikan data produksi terintegrasi. |
| BR17 | Pengajuan lintas unit tidak memberi akses lintas unit. | Recovery lintas owner harus reroute; operator hanya merekomendasikan fasilitas yang boleh dilihat dan memutuskan miliknya. |
| BR18 | Tidak ada dokumen publik atau identitas event di kalender. | Publik melihat waktu dan status slot saja; pencarian nama/event hanya ringkasan minimal. |

## 6. Information architecture dan navigasi

### 6.1 Sitemap publik (navbar, tanpa login pemohon)

| ID | Route | Nama halaman | Entry / parent |
|---|---|---|---|
| P01 | `/` | Beranda | Logo / navbar Beranda |
| P02 | `/fasilitas` | Daftar fasilitas | Navbar Fasilitas |
| P03 | `/fasilitas/[slug]` | Detail fasilitas | P02 / P04 |
| P04 | `/kalender` | Kalender fasilitas | Navbar Kalender |
| P05 | `/pengajuan/baru` | Wizard pengajuan | Navbar CTA Ajukan / P02–P04 |
| P06 | `/pengajuan/berhasil` | Pengajuan diterima | P05 sukses (session-only) |
| P07 | `/lacak` | Cari pengajuan | Navbar Lacak Pengajuan |
| P08 | `/lacak/hasil` | Hasil tracking ringkas | P07 (POST hasil, session-only) |
| P09 | `/pengajuan/[id]` | Detail privat / tracking | P06/P08/tautan privat |
| P10 | `/pengajuan/[id]/revisi` | Revisi pengajuan | P09 CTA revisi |
| P11 | `/pengajuan/[id]/ajukan-gedung` | Submit tahap kedua | P09 CTA umum ACC |
| P12 | `/pengajuan/[id]/alternatif` | Daftar alternatif | P09 CTA konflik |
| P13 | `/pengajuan/[id]/pemulihan` | Review perubahan / recovery | P12 atau P09 opsi ganti jadwal |
| P14 | `/pengajuan/[id]/bukti` | Bukti dan dokumen privat | P09 CTA dokumen |
| P15 | `/panduan` | Panduan dan FAQ | Navbar Panduan |
| P16 | `/privasi` | Privasi & ketentuan | Footer / P05 consent |

Navbar desktop: logo **AlurRuang** → P01, Beranda, Fasilitas, Kalender, Lacak Pengajuan, Panduan, CTA utama Ajukan Peminjaman. Tautan `Login Petugas` → A01 sebagai link kecil (desktop di kanan atau footer; mobile di menu). Tidak ada Login/Daftar Pemohon, avatar mahasiswa, profil mahasiswa atau sidebar akun publik. Aktif berdasarkan path induk: `/fasilitas/*` = Fasilitas; `/pengajuan/*` = CTA Ajukan untuk wizard, Lacak untuk detail privat; `/lacak/*` = Lacak. Mobile: logo + CTA ringkas Ajukan + hamburger, panel menu M30; tutup setelah route dipilih, ESC dan backdrop. Footer: Panduan, Privasi, Login Petugas, kontak resmi (jika disediakan; jangan mengarang), label prototype bila mode demo. Hindari tautan yang tidak berfungsi.

### 6.2 Autentikasi petugas dan halaman sistem

| ID | Route | Nama halaman | Entry / parent |
|---|---|---|---|
| A01 | `/admin/login` | Login petugas | Footer/navbar |
| A02 | `/admin/aktivasi` | Aktivasi akun / reset sandi berbasis token | Tautan privat aktivasi/reset |
| A03 | `/admin/profil` | Profil admin | Topbar avatar semua dashboard |
| A04 | `/admin` | Role redirect (tanpa dashboard sendiri) | Login sukses / akses root admin |
| X01 | `/403` | Akses ditolak | Guard |
| X02 | `not-found` | Halaman tidak ditemukan | Route tidak valid / resource privat yang tidak boleh diungkap |
| X03 | `error` | Kesalahan / layanan gagal | Error boundary |

`/admin` mengarahkan sesuai role; tidak ada role selector untuk MVP. Bila admin membuka route role lain → X01 dan CTA Kembali ke dashboard saya. Guest diarahkan ke A01 dengan return path internal yang aman. `next` tidak boleh menerima URL eksternal.

### 6.3 Sidebar Ditmawa

Prefix `/admin/ditmawa`. Urutan menu tetap. Menu tidak menampilkan CRUD fasilitas, konfirmasi booking, optimizer action, atau pengaturan global.

| ID | Route | Label sidebar / entry | Visibilitas |
|---|---|---|---|
| D01 | `/admin/ditmawa` | Overview | Sidebar |
| D02 | `/admin/ditmawa/pengajuan` | Pengajuan Surat | Sidebar |
| D03 | `/admin/ditmawa/pengajuan/[id]` | Detail pengajuan | D02 / D01 / D06 |
| D04 | `/admin/ditmawa/kalender` | Kalender Umum | Sidebar |
| D05 | `/admin/ditmawa/fasilitas` | Direktori Fasilitas | Sidebar |
| D06 | `/admin/ditmawa/riwayat` | Riwayat Keputusan | Sidebar |

### 6.4 Sidebar LOGAS/ASUS

Prefix `/admin/logas`. Nama UI konsisten `LOGAS/ASUS` (bukan nama role baru). Filter gedung aktif tampil di header workspace dan dibawa sebagai query param `building`; default semua gedung yang diizinkan. Admin pembuat gedung melihat CTA Tambah Gedung; petugas lain tidak.

| ID | Route | Label sidebar / entry | Visibilitas |
|---|---|---|---|
| L01 | `/admin/logas` | Overview | Sidebar |
| L02 | `/admin/logas/pengajuan` | Pengajuan per Gedung | Sidebar |
| L03 | `/admin/logas/pengajuan/[id]` | Detail booking | L02 / L01 / L12 |
| L04 | `/admin/logas/kalender` | Kalender Booking | Sidebar |
| L05 | `/admin/logas/gedung` | Gedung | Sidebar |
| L06 | `/admin/logas/gedung/[id]` atau `/admin/logas/gedung/baru` | Detail / form gedung | L05 |
| L07 | `/admin/logas/ruangan` | Ruangan | Sidebar |
| L08 | `/admin/logas/ruangan/[id]` atau `/admin/logas/ruangan/baru` | Detail / form ruangan | L07 / L06 |
| L09 | `/admin/logas/ruangan/[id]/aturan` | Aturan & jam operasional | L08 |
| L10 | `/admin/logas/konflik` | Konflik Jadwal | Sidebar |
| L11 | `/admin/logas/konflik/[id]` | Detail konflik & optimasi | L10 / L03 / L04 |
| L12 | `/admin/logas/riwayat` | Riwayat Peminjaman | Sidebar |

Kelompok sidebar: Workspace (Overview, Pengajuan per Gedung), Fasilitas (Gedung, Ruangan, Kalender Booking), Penanganan (Konflik Jadwal, Riwayat Peminjaman). Route form `baru` statis mendapat prioritas di atas dynamic `[id]` di Next.js. Subhalaman highlight menu induk.

### 6.5 Sidebar Fakultas

Prefix `/admin/fakultas`. Header menampilkan fakultas aktif. Jika punya lebih dari satu assignment, gunakan selector unit (bukan ganti role). Tidak ada tahap submit gedung, tidak ada akses surat umum.

| ID | Route | Label sidebar / entry | Visibilitas |
|---|---|---|---|
| F01 | `/admin/fakultas` | Overview | Sidebar |
| F02 | `/admin/fakultas/pengajuan` | Pengajuan Fakultas | Sidebar |
| F03 | `/admin/fakultas/pengajuan/[id]` | Detail pengajuan | F02 / F01 / F12 |
| F04 | `/admin/fakultas/kalender` | Kalender Ruangan | Sidebar |
| F05 | `/admin/fakultas/gedung` | Gedung Fakultas | Sidebar |
| F06 | `/admin/fakultas/gedung/[id]` atau `/admin/fakultas/gedung/baru` | Detail / form gedung | F05 |
| F07 | `/admin/fakultas/ruangan` | Ruangan | Sidebar |
| F08 | `/admin/fakultas/ruangan/[id]` atau `/admin/fakultas/ruangan/baru` | Detail / form ruangan | F07 / F06 |
| F09 | `/admin/fakultas/ruangan/[id]/aturan` | Aturan & jam operasional | F08 |
| F10 | `/admin/fakultas/konflik` | Konflik Jadwal | Sidebar |
| F11 | `/admin/fakultas/konflik/[id]` | Detail konflik & optimasi | F10 / F03 / F04 |
| F12 | `/admin/fakultas/riwayat` | Riwayat Peminjaman | Sidebar |

Kelompok sidebar: Workspace (Overview, Pengajuan Fakultas), Fasilitas (Gedung Fakultas, Ruangan, Kalender Ruangan), Penanganan (Konflik Jadwal, Riwayat Peminjaman). Jika fakultas hanya satu gedung, boleh menyederhanakan tampilan L/F05 menjadi daftar satu item, tetapi resource tetap memiliki building ID.

### 6.6 Sidebar Super Admin

Prefix `/admin/super`. Tidak ada menu approval atau booking operasional.

| ID | Route | Label sidebar / entry | Visibilitas |
|---|---|---|---|
| S01 | `/admin/super` | Overview Sistem | Sidebar |
| S02 | `/admin/super/akun` | Akun Petugas | Sidebar |
| S03 | `/admin/super/unit` | Unit & Fakultas | Sidebar |
| S04 | `/admin/super/assignment` | Hak Akses & Assignment | Sidebar |
| S05 | `/admin/super/konfigurasi` | Konfigurasi | Sidebar |
| S06 | `/admin/super/audit` | Audit Log | Sidebar |
| S07 | `/admin/super/fasilitas` | Direktori Global | Sidebar |

### 6.7 Navigasi global dashboard

Sidebar desktop: logo AlurRuang + label role, grup menu di atas, link Profil (A03) dan Keluar (M07) di bawah. Topbar: hamburger untuk mobile, breadcrumb, judul konteks, selector gedung/fakultas jika berizin, indikator akun + dropdown (Profil, Keluar). Badge counter inbox menampilkan jumlah actionable yang server hitung, bukan hardcoded. Tidak perlu global search/notifikasi inbox terpisah untuk MVP. Mobile sidebar M30, topbar tetap. Desktop collapsible sidebar menyimpan preferensi non-sensitif lokal. Breadcrumb selalu punya parent yang dapat diklik, detail halaman memiliki tombol Kembali yang mengembalikan query filter sebelumnya (atau parent default). Perubahan filter/pagination disimpan di URL kecuali data sensitif. Perpindahan scope mereset filter yang tidak kompatibel dan menutup modal detail, tidak membawa ID dari unit lama. Jika form dirty, M23 sebelum berpindah. Tidak ada hidden route tanpa guard. Deep link ke detail tetap memvalidasi scope server.

## 7. Sistem desain, layout dan perilaku umum

### 7.1 Layout dan komponen

- Public shell: navbar sticky, konten max-width sekitar 1200px, footer; wizard memiliki stepper dan ringkasan pilihan; detail privat tidak terindeks oleh mesin pencari dan `Cache-Control: no-store`.
- Admin shell: sidebar sekitar 248px desktop, topbar sekitar 64px, area konten responsif. Halaman standar: breadcrumb, title + deskripsi + primary action, filter, konten, pagination; detail: header status + actions, tabs atau sections, sticky decision bar bila perlu.
- Design tokens usulan, bukan identitas merek final: warna primary biru tua/teal, background netral, teks kontras; status success hijau, pending amber, error merah, informational biru, neutral abu. Selalu sertakan ikon/label teks, bukan warna saja.
- Komponen reusable: Button, Input, Textarea, Select/Combobox, DateRangePicker, TimePicker, FileUpload, Stepper, StatusBadge, ConflictBadge, Card, DataTable, Pagination, FilterBar, CalendarGrid, Timeline, EmptyState, ErrorState, Skeleton, Toast, Dialog, Drawer, Breadcrumb, ProtectedDocumentViewer, ScopeSelector.
- Data table: filter dan sorting server-side, 20 item default, opsi 10/20/50, nomor hasil, previous/next, filter reset, row click membuka detail, tombol aksi per baris bukan satu-satunya akses keyboard. Tidak ada bulk approve/reject/cancel MVP. Kolom panjang truncate dengan detail pada halaman, tooltip tidak menggantikan teks.
- Calendar: mode hari/minggu/bulan (bulan ringkasan, hari/minggu detail jam), room selector, filter jenis/fakultas/gedung, navigasi prev/next/today, legend. Bila resource banyak, pilih satu room atau ringkasan per ruang; jangan membuat seluruh jadwal tidak terbaca. Slot publik menampilkan Tersedia, Ada pengajuan, Terpesan, Tidak tersedia/ditutup; slot pending count boleh ditampilkan tanpa identitas. Slot unknown/loading tidak dianggap tersedia.

### 7.2 State wajib untuk semua halaman

| Kondisi | Perilaku |
|---|---|
| Loading awal | Skeleton sesuai struktur; tombol mutasi belum aktif; tidak tampilkan angka 0 palsu. |
| Loading filter/pagination | Pertahankan konteks, tampilkan indikator loading, batalkan request lama bila perlu. |
| Kosong pertama | Penjelasan spesifik + CTA relevan bila berizin. |
| Hasil filter kosong | “Tidak ada hasil sesuai filter” + reset filter. |
| Error jaringan | Inline error + Coba lagi; form tidak hilang; jangan ubah status ke sukses. |
| 401 admin | Sesi habis; redirect A01 setelah pesan, jangan menyimpan dokumen di storage umum. |
| 401 guest | M05/M06 untuk akses ulang; detail privat tidak ditampilkan sampai sesi valid. |
| 403 / resource private | X01 untuk admin; X02/generic untuk guest; jangan mengungkap ID/konten. |
| 404 | X02 + kembali ke halaman asal yang aman. |
| 409 stale / slot bentrok | M20 atau M02 sesuai konteks; muat versi terbaru; jangan retry mutation tanpa konfirmasi. |
| 422 | Inline field errors + error summary, fokus field pertama; dokumen/form dipertahankan bila aman. |
| 429 | Pesan batas percobaan dan coba lagi sesuai `retry_after`; tidak membuka detail. |
| Server/optimizer unavailable | Error state + retry/manual alternative; jangan tampilkan hasil palsu. |
| Success mutasi | Toast singkat setelah server sukses, refresh query terkait, route tetap atau redirect sesuai spesifikasi. |

Dialog destructive: fokus awal tombol aman, ESC/backdrop tidak menutup saat request sedang diproses; jika request gagal tetap tampil dengan input. Dialog sukses menutup, fokus kembali ke pemicu atau judul halaman setelah redirect. Form panjang: tombol utama satu per konteks, tampilkan required indicator, error inline dan ringkasan. Semua tabel dan kalender memiliki alternatif tampilan mobile.

## 8. Spesifikasi halaman publik

Setiap halaman berikut mencakup akses, entry, komponen, aksi/navigasi, aturan dan kondisi. State umum §7.2 berlaku seluruh halaman.

### P01 — Beranda `/`

**Akses/entry:** semua pengunjung, logo dan navbar. **Tujuan:** menjelaskan portal dan mengarahkan ke tugas utama.
- Hero: judul “Pinjam fasilitas kampus dalam satu alur”, deskripsi, CTA Ajukan Peminjaman → P05, Cek Ketersediaan → P04.
- Pencarian cepat: jenis fasilitas (semua/umum/fakultas), kata kunci, tanggal opsional; Cari → P02 dengan filter non-sensitif. Tidak meminta akun.
- Dua kartu kategori fasilitas → P02 dengan `type=PUBLIC/FACULTY`; kartu fasilitas contoh dari data aktif → P03 (jangan membuat data populer palsu).
- How it works: umum = submit surat → ACC Ditmawa → submit gedung → konfirmasi; fakultas = submit → review fakultas → konfirmasi. CTA panduan → P15.
- Link Lacak Pengajuan → P07, FAQ ringkas → P15, footer → P16/A01.
- Empty katalog: tampilkan “Belum ada fasilitas dipublikasikan” dan tetap tampilkan panduan/tracking. Error katalog tidak menghalangi navigasi lain.

### P02 — Daftar fasilitas `/fasilitas`

**Akses/entry:** navbar, P01, P04. **Tujuan:** menemukan resource bookable.
- Header, filter keyword, tipe umum/fakultas, fakultas/gedung (dependent), minimum kapasitas, fasilitas wajib, tanggal dan jam opsional; sorting nama/kapasitas. Filter tanggal tanpa waktu hanya ringkasan, bukan jaminan slot.
- Cards: foto/placeholder, nama room, gedung, jenis/unit, kapasitas, fasilitas utama, jam operasional singkat, status availability untuk interval terpilih. Skeleton untuk hasil.
- Klik kartu/Lihat Detail → P03. CTA Ajukan → P05 dengan room ID dan slot valid bila tersedia. Pending → M02; confirmed/blocked → arahkan pilih slot lain di P03/P04. Filter clear mempertahankan hasil non-sensitif di URL.
- Empty filter → reset. Nonaktif tidak muncul. Jika room dinonaktifkan saat user memilih, API mengembalikan unavailable dan tampilkan P02 lagi.

### P03 — Detail fasilitas `/fasilitas/[slug]`

**Akses/entry:** semua, P02/P04. **Tujuan:** memahami fasilitas, syarat dan slot.
- Breadcrumb Beranda/Fasilitas/Nama; foto galeri (M01), nama/gedung/unit, kapasitas, amenities, jam operasional, lokasi deskriptif, aksesibilitas fasilitas bila tersedia, ketentuan peminjaman, daftar dokumen sesuai policy, jalur persetujuan.
- Kalender embedded, pilih tanggal dan start/end, tampilkan status slot + pending count tanpa identitas. CTA Ajukan Peminjaman → P05; jika pending overlap, M02 lanjut/ganti. Bila slot confirmed/blocked, CTA disabled dengan alasan. CTA Lihat Kalender → P04 dengan filter room.
- Jika room tidak dapat dipinjam, tampilkan status tidak tersedia dan alternatif katalog; tidak membuat pengajuan. Slug tidak valid → X02. Data policy di-refresh sebelum wizard submit.

### P04 — Kalender fasilitas `/kalender`

**Akses/entry:** navbar, P01/P03. **Tujuan:** melihat ketersediaan lintas fasilitas.
- Filter tipe/fakultas/gedung/room, tanggal, hari/minggu/bulan, legenda status. Default pilih room pertama yang aktif (jika ada), dapat ubah; month menampilkan ringkasan tanggal, klik tanggal ke day/week.
- Klik slot → M04 detail availability (tanpa identitas), pilih interval, Ajukan → P05 atau Lihat Fasilitas → P03. Pending memunculkan M02; confirmed/blocked hanya informasi. Jam di luar operasional disabled.
- Navigation prev/next/today; URL menyimpan filter non-sensitif. Refresh kalender saat kembali dari P05 atau setelah error konflik; data kosong bukan otomatis tersedia (harus ada response availability valid).

### P05 — Wizard pengajuan baru `/pengajuan/baru`

**Akses/entry:** publik, CTA navbar, P02–P04. **Tujuan:** submit satu permohonan tanpa login. Stepper 5 langkah, Back/Next; `step` internal bukan otorisasi. Draft hanya in-memory/session browser yang aman untuk data non-sensitif; file dan token tidak di localStorage. Refresh dapat meminta input ulang jika belum tersimpan; beri peringatan M23 saat meninggalkan draft. Tidak membuat record aktif sebelum submit akhir.

| Step | Komponen dan validasi | Aksi dan perpindahan |
|---|---|---|
| 1 Fasilitas & jadwal | Jenis fasilitas, fakultas/gedung, room, tanggal, jam mulai/selesai, kapasitas, fasilitas wajib; room prefill dari katalog; jam WIB, availability dan policy. | Next jika valid; M02 pending warning, confirmed/blocked pilih ulang. Tampilkan jalur umum/fakultas secara otomatis. |
| 2 Data pemohon | Nama, NIM/identitas sesuai policy, organisasi/unit, email dan kontak; jika pemohon perorangan pilih kategori sesuai aturan. | Validasi field §15. Back tetap simpan input memori. |
| 3 Detail kegiatan | Nama event, jenis, deskripsi/tujuan, peserta, kebutuhan wajib, alternatif waktu/room opsional, fleksibilitas (tanggal/jam pasti atau rentang). | Tampilkan kapasitas dan constraints; jika peserta melebihi room kembali step 1. |
| 4 Dokumen | Daftar persyaratan dinamis per room, upload surat/proposal/bukti tanda tangan bila diwajibkan. Preview M01, ganti/hapus M25. | Next jika required files valid; upload error inline. Tidak meminta ACC pembina dalam aplikasi. |
| 5 Review & submit | Ringkasan seluruh data per section, Edit kembali step terkait, surat/booking timeline, consent privasi, warning pending, pernyataan keakuratan. | M03 konfirmasi, revalidasi server, sukses P06. Jika error tetap step 5 atau fokus step invalid. |

**Aksi tambahan:** simpan preferensi jadwal untuk optimizer, bukan pemesanan; jika flexible off, optimizer tidak boleh memindahkan waktu. Tombol Batal → M23 → P02/P01. Submit idempotent, disable ganda, jika response timeout cari status request via idempotency key sebelum retry. Jika pengajuan umum, tampilkan jelas bahwa masih perlu submit ke gedung setelah ACC. Fakultas cukup sekali submit. Jangan mengirim dokumen ke LOGAS sebelum tahap kedua.

### P06 — Pengajuan diterima `/pengajuan/berhasil`

**Akses/entry:** setelah P05 sukses, receipt session scoped. **Tujuan:** memastikan permohonan tercatat dan pemohon menyimpan kredensial.
- Ikon sukses, label “Pengajuan diterima — belum booking”, nama event, fasilitas, waktu, tahap awal, nomor referensi non-secret dan kode akses privat terpisah (mask/unmask, Copy), tautan privat Copy. Jangan memasukkan secret pada link berbagi publik.
- CTA Lihat detail → P09 (guest session), Lacak Pengajuan → P07, Kembali Beranda → P01. Panduan simpan kode; P1 email receipt jika konfigurasi valid.
- Refresh aman menggunakan receipt session; jika tidak ada receipt, redirect P07 tanpa membuat pengajuan baru. Kegagalan copy → teks seleksi manual. Tidak menyebut “booking berhasil”.

### P07 — Cari pengajuan `/lacak`

**Akses/entry:** navbar, P06/P08. **Tujuan:** tracking tanpa akun sesuai keputusan owner.
- Form nama pemohon dan nama event, required, exact normalized match. Input tidak masuk URL, history, log analytics atau autocomplete lintas pengguna. CTA Cari → P08 melalui server; akses alternatif **Saya punya kode akses** → M05.
- Link bantuan kehilangan kode → M06; link panduan P15. Loading disable submit. Jika hasil kosong, pesan generik tidak mengonfirmasi identitas, input tetap. Jika rate-limited, tampilkan retry_after.

### P08 — Hasil tracking ringkas `/lacak/hasil`

**Akses/entry:** hasil P07 yang valid, data session-only. **Tujuan:** memberi status minimum, bukan akses pribadi.
- Hasil tunggal: status surat/booking ringkas, langkah berikutnya (misal “Perlu melanjutkan ke pengelola gedung”), tanpa data kontak, file, detail tanggal/jam, catatan atau nama lengkap tambahan. CTA Lihat Detail / Lanjutkan → M05 → P09.
- Hasil ganda: pesan “Masukkan kode akses untuk membuka pengajuan yang tepat”, tanpa menampilkan daftar record atau jumlah spesifik. Tidak ditemukan: pesan generik + cari ulang P07 + M06.
- Direct route tanpa sesi hasil → P07. Tidak ada aksi mutasi sebelum token. Bila kebijakan kampus menuntut, seluruh hasil hanya generic dan M05 wajib bahkan untuk status.

### P09 — Detail privat dan tracking `/pengajuan/[id]`

**Akses/entry:** guest session pemilik satu request, P06/P08/private link, kembali dari P10–P14. **Tujuan:** pusat kendali pengajuan tanpa akun.
- Header referensi, event, room/gedung, interval, badge surat dan booking terpisah, conflict badge, status gabungan dan CTA utama sesuai §4.3. Ringkasan pemohon dan event; timeline (surat, submit gedung khusus umum, konfirmasi, revisi/alternatif/pembatalan); catatan publik admin; dokumen P14; informasi bantuan.
- Section “Apa yang perlu dilakukan?”: ACC umum + NOT_SUBMITTED → P11; revision → P10; conflict/offer → P12/P13; confirmed → P14; cancellation requested → menunggu; terminal → kembali katalog/P05. Tampilkan seluruh CTA yang relevan tetapi hanya satu primary berdasarkan prioritas.
- Aksi sekunder: lihat bukti P14; minta/batalkan M21 jika sah; bantuan M06; Kembali Lacak P07. Tidak ada tombol submit gedung untuk fakultas, tidak ada edit bebas pada confirmed/closed, tidak ada approve oleh pemohon.
- Jika status berubah pada refresh, update timeline + CTA. Jika token expired → M05, jangan menampilkan cached private data. URL tidak mengandung secret setelah exchange. Jangan mengekspos internal notes/audit user lain.

### P10 — Revisi pengajuan `/pengajuan/[id]/revisi`

**Akses/entry:** P09 ketika revisi atau recovery yang memerlukan dokumen; token + state guard. **Tujuan:** memperbaiki data tanpa mengulang dari awal.
- Header versi dan alasan publik admin, daftar field/dokumen yang diminta, form prefill, label “dipertahankan / perlu diganti / perlu review”, diff sederhana nilai lama dan baru. Field yang tidak diizinkan readonly.
- Preview dokumen M01, ganti M25. Jika perubahan room/time diizinkan, arahkan P13 agar dampak approval jelas. CTA Kirim Revisi → M11; sukses P09 dengan state sesuai B07. Batal/Kembali → M23 jika dirty.
- Jika revisi sudah diproses atau ditarik, M20 dan kembali P09; tidak membuat versi baru saat gagal. Jika perlu dokumen baru, jangan menganggap file lama valid otomatis. Penggantian material pada P10 memperlihatkan dampak sebelum submit; jika room/time berubah, gunakan P13.

### P11 — Ajukan ke gedung `/pengajuan/[id]/ajukan-gedung`

**Akses/entry:** P09, hanya fasilitas umum ACC aktif dan booking NOT_SUBMITTED, token valid. **Tujuan:** submit kedua tanpa input ulang.
- Ringkasan room/gedung/slot, surat ACC versi aktif, data kegiatan readonly, dokumen yang diteruskan, persyaratan tambahan gedung bila ada, cek availability terbaru. Info “ACC surat bukan konfirmasi booking”.
- CTA Ajukan ke Pengelola Gedung → M12. Sukses P09 (PENDING). Kembali P09; dokumen → M01/P14; jika slot unavailable → M02 dan P12/P13; jika ACC tidak aktif/stale → M20/P09. Tidak ada akses bagi fakultas.
- Jika submit sudah pernah dilakukan, redirect P09 dan tampilkan status terkini; jangan duplicate. Dokumen tambahan hanya field yang benar-benar diperlukan oleh policy gedung.

### P12 — Alternatif peminjaman `/pengajuan/[id]/alternatif`

**Akses/entry:** P09 konflik/offer, P11 slot berubah. **Tujuan:** melihat alternatif yang feasible dan memilih secara sadar.
- Header slot awal, alasan konflik, status surat/booking, kartu offer dari pengelola atau alternatif self-service yang divalidasi (khusus stage sesuai B08), waktu berlaku, room/gedung/unit, jam, kapasitas, fasilitas, alasan cocok dan perubahan approval. Jangan tampilkan data pemohon lain.
- CTA Pilih Alternatif → P13 dengan offer ID/target reference. Tolak tawaran → M29 (tetap aktif), Refresh → fetch, Kembali → P09. Jika opsi kosong, tampilkan “Belum ada alternatif yang memenuhi kebutuhan” + ubah preferensi yang diizinkan di P13 atau bantuan M06.
- Opsi expired/invalidated disabled, tampilkan alasan; jangan menampilkan slot seolah sudah dipesan. Jika operator hanya menawarkan scope sendiri, target lintas unit hanya dari pencarian publik self-service yang diizinkan dan reroute.

### P13 — Pemulihan pengajuan `/pengajuan/[id]/pemulihan`

**Akses/entry:** P12 memilih opsi atau P09/P11 ketika perubahan slot diizinkan, token + ACTIVE dan belum confirmed. **Tujuan:** menerapkan alternatif dengan menjaga data valid.
- Panel sebelum/sesudah room, tanggal, jam, unit, kapasitas, kebutuhan. Jika belum memilih alternatif, tampilkan selector room/tanggal/jam/fleksibilitas yang valid dan cari kandidat; bukan arbitrary edit semua field.
- Checklist dampak: data dipertahankan, dokumen valid/review/ganti, approval yang harus diulang, jalur tujuan, deadline/offer. Jika lintas unit/jenis, jelaskan Ditmawa/fakultas baru dan perubahan submit tahap kedua. Upload dokumen yang diperlukan via M25.
- CTA Terapkan Perubahan → M19; backend revalidasi offer, slot, versi dan policy. Dokumen wajib harus lengkap sebelum apply; sukses selalu P09 (versi baru). Back → P12/P09; dirty → M23.
- Jika target tidak valid atau offer kedaluwarsa, M20 → P12; data awal dan versi lama tetap. Tidak menerima alternatif tanpa persetujuan eksplisit, tidak membuat booking otomatis, tidak memindah confirmed.

### P14 — Bukti dan dokumen `/pengajuan/[id]/bukti`

**Akses/entry:** P09, token pemilik. **Tujuan:** melihat dokumen aktif dan bukti keputusan yang sah.
- Tab Dokumen pengajuan, Surat ACC (jika tersedia), Ringkasan booking (jika CONFIRMED atau historis), Versi sebelumnya (read-only milik sendiri). Nama file, jenis, versi, status, tanggal, issuer/actor label yang boleh ditampilkan. Preview M01, download via signed short-lived URL; bukti historis diberi watermark/status tidak aktif jika revisi/cancel.
- Ringkasan booking memuat referensi, fasilitas, slot, status, bukan surat resmi institusi kecuali ada bukti institusional yang diotorisasi. Tidak menyediakan template tanda tangan digital palsu. Bila bukti belum terbit, tampilkan “Belum tersedia”. Kembali → P09.

### P15 — Panduan dan FAQ `/panduan`

**Akses/entry:** navbar/footer, P01/P07. **Tujuan:** menjelaskan perbedaan jalur, dokumen, status dan bantuan.
- Sections: cara mengajukan umum, fakultas, tracking tanpa akun, arti pending/ACC/confirmed, cara submit gedung, konflik dan alternatif, revisi/pembatalan, privasi dan kehilangan kode. Accordion dapat dibuka keyboard.
- CTA Ajukan → P05, Lacak → P07, Lihat Fasilitas → P02, Privasi → P16. Kontak hanya data resmi terkonfigurasi; jika tidak ada, tampilkan arahan “Hubungi pengelola fasilitas terkait”.

### P16 — Privasi & ketentuan `/privasi`

**Akses/entry:** footer, consent P05. **Tujuan:** transparansi data dan syarat.
- Jelaskan data yang dikumpulkan, tujuan, siapa yang dapat melihat, status publik minimal, kode privat, keamanan dokumen, retensi sesuai kebijakan, pengajuan koreksi/penghapusan, penggunaan prototype dan bukan booking kampus asli jika demo. Ketentuan penggunaan, pembatalan, dan tanggung jawab pemohon.
- Tampilkan versi policy dan tanggal berlaku; jangan mengarang dasar hukum atau masa retensi resmi. Kembali ke wizard tanpa kehilangan input (link tab baru aman atau router preserving state). CTA Panduan P15. Legal/policy final perlu review kampus sebelum produksi.

## 9. Autentikasi petugas dan halaman sistem

### A01 — Login petugas `/admin/login`

**Akses/entry:** publik khusus petugas, navbar/footer, guard admin. Layout terpisah tanpa sidebar. Logo → P01, email/username, password, show/hide, tombol Masuk, pesan “Khusus petugas kampus”, bantuan aktivasi/reset → M06 versi admin (kontak pengelola akun). Tidak ada register publik. Validasi required, error kredensial generik, rate limit dan loading. Sukses → A04 atau return route yang memang diizinkan; bila role/assignment tidak valid → X01. Pengguna yang sudah login diarahkan ke dashboard. Jangan menyimpan password/token pada localStorage.

### A02 — Aktivasi akun / reset `/admin/aktivasi`

**Akses/entry:** token privat sekali pakai yang dikeluarkan Super Admin melalui M26. Tampilkan identitas akun minimum setelah token tervalidasi, password baru dan konfirmasi, aturan password dari server, show/hide. Submit → backend aktivasi/reset, invalidasi token/sesi lama sesuai policy, toast lalu A01. Token expired/used → pesan generik + bantuan admin, tidak mengungkap akun. Tidak menyediakan reset publik yang mengirim token ke sembarang email. Hapus token URL setelah exchange; jangan masuk analytics.

### A03 — Profil admin `/admin/profil`

**Akses/entry:** semua admin login, dropdown topbar/sidebar. Shell mengikuti role. Tampilkan nama, email, role, assignment gedung/fakultas, status akun (readonly untuk role/scope/email); edit nama display jika policy izinkan, Simpan → server + toast. Ubah password → M27. Kembali ke dashboard → A04, Keluar → M07. Jika akses dicabut saat membuka profil, logout/guard. Tidak ada edit role sendiri.

### A04 — Role redirect `/admin`

**Akses/entry:** login sukses, logo admin, root admin. Loading singkat saat verifikasi sesi, redirect replace ke D01/L01/F01/S01. Guest → A01; role tidak dikenal atau scope kosong yang wajib → X01 dengan kontak admin; LOGAS dengan izin create gedung tetap dapat membuka L01/L06 untuk onboarding. Tidak membuat halaman overview kelima. Validasi route target server-side.

### X01 — Akses ditolak `/403`

**Akses/entry:** admin yang tidak punya hak. Tampilkan pesan tidak berwenang, tanpa menampilkan detail entitas/owner. CTA Dashboard Saya → A04, Beranda Publik → P01, Keluar → M07. Scope hilang → bantuan admin. Tidak mengizinkan retry mutasi tanpa izin.

### X02 — Halaman tidak ditemukan `not-found`

**Akses/entry:** 404, slug tidak valid, guest mencoba resource privat yang tidak berhak. Pesan generik, CTA Beranda P01 dan Lacak P07; admin CTA Dashboard Saya A04 bila sesi valid. Jangan membedakan “ID ada tapi bukan milik Anda” untuk guest. Tidak ada data privat.

### X03 — Kesalahan layanan `error`

**Akses/entry:** error boundary dan network fatal. Pesan dapat dipahami, ID insiden non-sensitive bila tersedia, Coba Lagi (reload/fetch), Kembali P01/A04 sesuai shell. Tidak memperlihatkan stack trace, secret, atau body API. Error lokal pada form tetap inline; jangan gunakan halaman ini untuk validation error biasa. Bila error terjadi saat submit, cek outcome server sebelum pengguna mengulang.

## 10. Dashboard Ditmawa

Scope: surat fasilitas umum dari pengajuan awal. Tidak mengelola gedung, tidak konfirmasi booking, tidak menerbitkan penawaran optimizer. Semua list memiliki loading/empty/error/pagination §7.

### D01 — Overview `/admin/ditmawa`

**Entry:** login DITMAWA, sidebar Overview. **Tujuan:** memprioritaskan pekerjaan administratif.
- Header “Dashboard Ditmawa”, tanggal WIB; kartu Surat Menunggu Review, Perlu Revisi (menunggu pemohon), Surat ACC Belum Submit Gedung, Konflik Terdeteksi (count request aktif umum), keputusan terbaru. Setiap kartu menuju D02 dengan filter; tidak menampilkan statistik durasi ACC.
- Tabel pengajuan perlu tindakan: referensi, event, organisasi, fasilitas, tanggal penggunaan, status surat, conflict flag, submitted_at. Lihat → D03; Lihat Semua → D02. Urut default paling lama submit (bukan aturan prioritas ACC).
- Ringkasan kalender umum hari ini → D04; riwayat keputusan → D06. Jika tidak ada actionable, tampilkan keadaan kosong dan CTA lihat daftar. Counter dihitung dengan scope yang sama dengan target filter.

### D02 — Pengajuan Surat `/admin/ditmawa/pengajuan`

**Entry:** sidebar, D01. **Tujuan:** inbox surat dan monitoring tahap selanjutnya.
- Tabs Semua, Menunggu Review, Perlu Revisi, ACC, Ditolak/Dibatalkan; subfilter ACC belum submit gedung; filter search ref/event/organisasi, gedung/ruang umum, tanggal penggunaan, conflict, status booking; reset. Default Menunggu Review, query param status.
- Kolom referensi, event, organisasi, pemohon (admin authorized), gedung/room, jadwal, submitted_at, status surat, status booking, conflict, aksi Detail. Row → D03. Tidak ada inline ACC atau bulk approve.
- Empty inbox bukan error; filter kosong reset. Pencarian sensitif tidak dicatat analytics; hasil tidak keluar scope umum.

### D03 — Detail pengajuan `/admin/ditmawa/pengajuan/[id]`

**Entry:** D01/D02/D06. **Tujuan:** review surat versi aktif dan monitor status peminjaman.
- Header breadcrumb, referensi, event, status surat & booking, conflict flag, versi; primary action bar hanya saat PENDING_REVIEW + ACTIVE + boleh diputuskan. Tabs Ringkasan (pemohon/organisasi/event/room/jadwal/kebutuhan), Dokumen (jenis/versi/preview M01/download), Kalender & Konflik (read-only slot dan pending count, D04), Riwayat (perubahan/keputusan dengan actor berizin).
- Checklist administratif berdasarkan policy aktif: dokumen wajib, informasi lengkap, syarat yang berlaku; jika slot pasti tidak tersedia, warning dan arahkan minta revisi jadwal (M09). Pending overlap hanya warning. ACC M08, Minta Revisi M09, Tolak M10. Catatan publik terpisah dari internal; file ACC bila diwajibkan. Backend menentukan `allowed_actions`.
- Sukses tetap D03 refresh detail/timeline, CTA hilang ketika status berubah; tombol Kembali ke D02 dengan filter awal. Saat pemohon submit ke gedung, D03 hanya menampilkan status operasional dan tidak mengedit. Aksi pemulihan akses M38 hanya tersedia sebelum submit gedung, berdasarkan verifikasi identitas di luar aplikasi. Jika surat reroute ke fakultas, scope detail berakhir; gunakan riwayat keputusan redacted yang sah di D06, bukan membuka dokumen baru.

### D04 — Kalender Umum `/admin/ditmawa/kalender`

**Entry:** sidebar/D01/D03. **Tujuan:** melihat kondisi jadwal tanpa mengelola booking.
- Filter gedung/room umum, tanggal, hari/minggu/bulan, confirmed/blocked/pending overlay; legenda dan tooltip. Klik slot M16 read-only (metadata terbatas); link detail hanya untuk surat umum berizin. Tidak ada tambah booking, blokir, drag-and-drop, edit/delete.
- Jika room nonaktif, filter riwayat bila diperlukan; data unknown tidak tersedia. Kembali D03 melalui breadcrumb/link konteks jika datang dari detail.

### D05 — Direktori Fasilitas `/admin/ditmawa/fasilitas`

**Entry:** sidebar. **Tujuan:** referensi persyaratan fasilitas umum saat review.
- Search room/gedung, kapasitas, aktif/nonaktif, filter fasilitas; tabel nama, owner, kapasitas, jam, syarat, status. Klik detail → M28 read-only; CTA Lihat Kalender → D04 room filter. Tidak ada tombol CRUD, policy edit atau assignment. Fasilitas nonaktif berlabel jelas.

### D06 — Riwayat Keputusan `/admin/ditmawa/riwayat`

**Entry:** sidebar/D01. **Tujuan:** penelusuran keputusan administratif.
- Filter periode keputusan, status, gedung, referensi, actor jika berizin; tabel keputusan, versi, waktu, event/ref, alasan ringkas, status booking terbaru jika berizin. Klik → D03 bila masih scope; keputusan historis lintas unit → M28 tampilan redacted metadata historis saja. Tidak ada undo/re-approve keputusan final. Empty history informatif; ekspor redacted CSV hanya P1.

## 11. Dashboard LOGAS/ASUS

Scope: gedung umum yang ditugaskan. Admin dapat melihat pending aggregate sebelum surat diteruskan tetapi inbox surat pribadi hanya setelah tahap kedua. Konfirmasi final pada scope sendiri. Selector gedung diterapkan pada list, calendar, conflict dan history. Semua halaman menggunakan shell §6.7 dan state §7.

### L01 — Overview `/admin/logas`

**Entry:** login LOGAS, sidebar. **Tujuan:** antrean operasional per gedung.
- Kartu Pengajuan Gedung Menunggu Konfirmasi → L02 `booking=PENDING`; Perlu Revisi → L02; Konflik Aktif → L10; Booking Hari Ini → L04; Permintaan Pembatalan → L02 filter cancellation. Counter scope sesuai selector.
- Daftar booking actionable (ref, event, room/gedung, waktu, ACC surat, conflict, submitted_to_building_at) → L03. Panel jadwal hari ini → L04. Panel demand pending sebelum tahap kedua hanya agregat per room/slot → L10; tidak mengungkap identitas.
- Jika belum ditugaskan gedung, pesan hubungi Super Admin; jika izin create gedung tersedia, CTA → L06/baru. Tidak mengarang booking atau mengonfirmasi dari overview.

### L02 — Pengajuan per Gedung `/admin/logas/pengajuan`

**Entry:** sidebar/L01/L06. **Tujuan:** surat masuk untuk tahap kedua di gedung yang tepat.
- Selector gedung (semua assigned / satu), room, search ref/event, tanggal penggunaan, filter booking status, cancellation, conflict. Tabs Menunggu Konfirmasi, Perlu Revisi, Terkonfirmasi, Ditolak/Dibatalkan, Semua; default menunggu konfirmasi.
- Tabel referensi, event, organisasi, gedung/room, jadwal, tanggal submit gedung, status surat ACC aktif/historis, booking, conflict, detail → L03. Badge “Permintaan pembatalan” bila ada. Tidak mencampur surat yang baru ACC tapi belum disubmit; riwayat tahap sebelumnya yang sudah invalidasi tetap redacted/historis sesuai akses.
- Ganti gedung refetch dan reset pagination. Jika akses assignment dicabut, X01. Empty dengan pesan “Belum ada pengajuan yang diteruskan ke gedung ini”.

### L03 — Detail booking `/admin/logas/pengajuan/[id]`

**Entry:** L02/L01/L12/L11. **Tujuan:** keputusan operasional dengan surat ACC yang valid.
- Header ref, event, gedung/room, interval, badge surat + booking, conflict, versi. Tabs Ringkasan (pemohon, event, kebutuhan, submit gedung), Surat ACC & Dokumen (M01 preview/download), Jadwal & Konflik (calendar mini, fixed slots, pending overlap, L11), Riwayat (versi/keputusan).
- Checklist: ACC aktif sesuai versi, syarat gedung, kapasitas/fasilitas, slot dan dokumen tambahan. Aksi Konfirmasi Booking M13, Minta Revisi M09, Tolak M10, Tangani Konflik → L11/L10. Jika cancellation requested: M22 approve/deny; jika confirmed dan belum mulai: pembatalan operasional M22 dengan alasan. Setelah confirmed tidak boleh ubah jam lewat detail. Aksi bantuan pemulihan akses M38 hanya pada request yang telah diteruskan ke gedung dan masih dalam scope.
- Jika slot berubah, M20 + refresh; jangan konfirmasi bentrok. Jika surat diinvalidasi, semua aksi booking disabled/guard, tampilkan penjelasan (atau akses metadata historis saja bila scope sudah berakhir). Sukses tetap detail refresh; kalender L04, inbox L02 dan conflict query invalidated. Kembali sesuai filter asal.

### L04 — Kalender Booking `/admin/logas/kalender`

**Entry:** sidebar/L01/L03/L06/L08/L11. **Tujuan:** pengelolaan jadwal fasilitas umum.
- Filter gedung/room, view hari/minggu/bulan, tanggal, legend confirmed/blocked/external/pending overlay. Klik event → M16 (tipe record menentukan aksi); booking dari pengajuan → L03; pending agregat → L10/L11. Klik slot kosong → M15 Blokir Jadwal atau M24 Tambah Jadwal Eksternal; header juga menyediakan kedua CTA bila room terpilih.
- Tidak ada drag/drop yang langsung mengubah confirmed. Edit/hapus blokir/eksternal via M16/M17/M15/M24. Untuk conflict confirmed/block, server menolak dan modal mempertahankan input; pending terkena dampak → warning sebelum save dan update conflict setelah save. Jika room nonaktif, mode riwayat read-only. Scope gedung wajib untuk seluruh mutasi.

### L05 — Gedung `/admin/logas/gedung`

**Entry:** sidebar. **Tujuan:** mengelola master gedung umum.
- Filter keyword, aktif/nonaktif, assigned; kartu/tabel kode/nama gedung, lokasi, jumlah room bookable, status, owner, aksi Detail/Edit → L06. CTA Tambah Gedung → L06/baru hanya izin `manage_public_buildings`. Nonaktif → M17 dari detail atau row action, dependensi disajikan.
- Empty: jika izin create, CTA tambah; jika tidak, hubungi Super Admin. Tidak bisa menambah fasilitas fakultas, tidak bisa ubah owner langsung.

### L06 — Detail / form gedung `/admin/logas/gedung/[id]`, `/admin/logas/gedung/baru`

**Entry:** L05/L01. **Tujuan:** buat atau ubah gedung umum.
- Mode baru: nama, kode unik, lokasi/deskripsi, foto opsional, status awal draft/nonaktif, owner LOGAS readonly; field assignment ditetapkan server/Super Admin. Simpan → L06 detail ID baru dan L05 refresh; Batal → L05/M23. Izin create khusus.
- Mode detail: overview metadata + status, tab Ruangan (tabel scoped → L08; tambah → L08/baru dengan building), Pengajuan → L02 filter, Kalender → L04 filter. Edit inline/form section; Simpan M31 jika perubahan kritis, selain itu langsung validasi+save; aktifkan/nonaktifkan M17. Tidak menonaktifkan gedung dengan booking aktif atau pending yang belum diselesaikan. Gedung tidak boleh dipublikasikan tanpa room aktif yang memenuhi policy; boleh aktif sebagai master internal, katalog tetap hanya room aktif.
- Error duplikasi kode/owner scope → inline; hilang assignment → X01. Kembali L05; perubahan belum disimpan → M23.

### L07 — Ruangan `/admin/logas/ruangan`

**Entry:** sidebar/L06. **Tujuan:** daftar resource bookable umum.
- Filter gedung, keyword, capacity, status dan amenity; tabel nama/kode, gedung, kapasitas, fasilitas, jam operasional singkat, status dapat dipinjam, aksi Detail/Edit → L08, Kalender → L04, Aturan → L09. CTA Tambah Ruangan → L08/baru; building filter prefill. Nonaktif M17.
- Tidak bisa membuat duplikat resource fisik; warning jika nama/kode mirip (server unique code per gedung). Empty CTA sesuai assignment.

### L08 — Detail / form ruangan `/admin/logas/ruangan/[id]`, `/admin/logas/ruangan/baru`

**Entry:** L07/L06. **Tujuan:** konfigurasi informasi dan status room umum.
- Form nama, kode, building, kapasitas, fasilitas/amenities (multi-select dari katalog), lokasi lantai, deskripsi, foto, aksesibilitas opsional, status aktif/bookable. Owner/type readonly dari building. Route approval Ditmawa→LOGAS readonly. Untuk room existing, building tidak diubah lewat edit biasa; migrasi di luar MVP.
- Mode baru: simpan draft/nonaktif → L08 detail, CTA Atur Jam & Syarat → L09; publikasi hanya setelah valid. Mode detail: info, preview katalog M28, ringkasan aturan, kalender → L04, daftar pengajuan → L02, Edit/Simpan; nonaktif M17; publikasi M31 bila seluruh prasyarat lengkap. Perubahan kapasitas/amenity dengan booking/pending terdampak harus ditinjau; blokir perubahan yang membatalkan booking confirmed, tampilkan dependensi M31.
- Upload foto M25 (format dan batas §15), hapus foto lokal sebelum save. Error validation/duplicate inline. Kembali L07/M23.

### L09 — Aturan & jam operasional `/admin/logas/ruangan/[id]/aturan`

**Entry:** L08/L07. **Tujuan:** menetapkan hard constraints room.
- Form jam buka/tutup per hari WIB, hari tutup, lead time, max duration, buffer, tipe pemohon yang boleh, daftar dokumen wajib/opsional, persyaratan tambahan tahap gedung, kebijakan prioritas yang sudah disahkan global (pilih dari daftar, bukan membuat aturan rahasia). Preview ringkasan publik.
- Validasi interval dan hubungan dengan policy global; jika tidak ada policy lokal, tampilkan inheritance default. Simpan → M31 dengan dampak existing booking/pending, backend validasi; sukses tetap halaman atau Kembali L08. Jam khusus satu tanggal dikelola sebagai blokir L04, bukan menimpa aturan mingguan. Confirmed yang terdampak tidak diubah otomatis.

### L10 — Konflik Jadwal `/admin/logas/konflik`

**Entry:** sidebar, L01/L03/L04. **Tujuan:** daftar kelompok overlap dan kasus slot hilang.
- Filter gedung/room/tanggal, conflict_state, status penawaran, actionable vs agregat. Kartu/table group: room, interval, jumlah pending bersaing, jumlah yang bisa ditindak, ada confirmed/block atau tidak, last update, CTA Tangani → L11. Permintaan sebelum submit gedung hanya jumlah anonim; group tanpa actionable masih read-only.
- Refresh dari server; tidak menghapus group manual. Jika konflik terselesaikan, pindah ke riwayat/empty; status berdasarkan perhitungan terbaru, bukan klik UI. Tidak menampilkan identitas surat yang belum submit gedung.

### L11 — Detail konflik & optimasi `/admin/logas/konflik/[id]`

**Entry:** L10/L03/L04. **Tujuan:** membantu admin menemukan dan menawarkan alokasi feasible.
- Header room/interval, scope, fixed occupancy dan demand count; daftar request yang boleh diakses (ref, kebutuhan, preferensi, status, link L03), demand anonim sebelum tahap kedua, kalender overlap, constraint summary.
- Pilih request actionable yang ingin dianalisis (checkbox hanya scope sah), kandidat ruangan dalam scope, rentang waktu berdasarkan preferensi, prioritas policy yang berlaku, CTA Jalankan Optimasi → M32. Tampilkan progress job, retry/cancel polling; tidak ada auto-ACC. Hasil: assignment per request, perubahan, constraint validasi, objective summary, status feasible/no solution/time limit, input version, unallocated list; alternatif bukan reservation.
- Admin pilih satu atau beberapa hasil untuk ditawarkan **per pengajuan** (satu offer dapat memuat beberapa opsi feasible yang divalidasi); CTA Kirim Penawaran → M18 per request, review dampak surat dan masa berlaku. Tidak ada bulk approve. CTA alternatif manual → M33; sistem tetap memeriksa constraints. Scope lintas gedung hanya yang diizinkan, tidak menulis fakultas.
- Jika hasil stale → M20, rerun; optimizer gagal → pesan + manual. No solution → alasan yang diketahui, minta preferensi fleksibel atau lanjut keputusan; jangan mengarang opsi. Offer history (open/accepted/declined/expired) pada group, link L03. Kembali L10, refresh setelah keputusan.

### L12 — Riwayat Peminjaman `/admin/logas/riwayat`

**Entry:** sidebar/L01. **Tujuan:** penelusuran booking dan keputusan operasional.
- Filter gedung/room, status confirmed/rejected/cancelled/waktu berakhir, tanggal penggunaan/keputusan, search ref. Tabel ref, event, room, interval, status surat, booking, keputusan, actor berizin, jenis internal/external. Klik L03 bila request scope; external/block → M16. Tampilkan perubahan versi, bukan overwrite history. Tidak ada hard delete; ekspor P1.

## 12. Dashboard Kemahasiswaan Fakultas

Scope: fasilitas fakultas sesuai assignment. Fitur manajemen fasilitas dan kalender memakai komponen yang sama dengan LOGAS, tetapi aturan, copy dan permission berbeda. Tidak ada surat Ditmawa atau submit ke gedung. Berikut spesifikasi tiap halaman, termasuk perbedaan yang tidak boleh terlewat.

### F01 — Overview `/admin/fakultas`

**Entry:** login FACULTY/sidebar. Header fakultas aktif; selector bila multi-assignment. Kartu Menunggu Review → F02; Perlu Revisi → F02; Konflik Aktif → F10; Booking Hari Ini → F04; Pembatalan Menunggu → F02. Tabel actionable (ref/event/room/waktu/status surat & booking/conflict) → F03; jadwal hari ini → F04; CTA kelola ruangan → F07. Tidak ada kartu ACC belum submit gedung. Empty belum ada fasilitas → F06/baru atau F07 sesuai setup; tanpa scope → X01/hubungi admin.

### F02 — Pengajuan Fakultas `/admin/fakultas/pengajuan`

**Entry:** sidebar/F01/F06. Tabs Menunggu Review, Perlu Revisi, Terkonfirmasi, Ditolak/Dibatalkan, Semua; filter fakultas/gedung/room sesuai scope, ref/event, tanggal, conflict, cancellation. Tabel ref, event, organisasi, pemohon authorized, room, slot, submitted_at, status surat dan booking, aksi Detail → F03. Semua pengajuan fakultas masuk dari submit awal, bukan setelah tahap gedung. Tidak menampilkan surat umum. Tidak ada bulk ACC. Empty/reset filter/pagination sesuai §7.

### F03 — Detail pengajuan `/admin/fakultas/pengajuan/[id]`

**Entry:** F01/F02/F11/F12. Header ref/event/room/slot, dua status, conflict, versi. Tabs Ringkasan (pemohon/event/kebutuhan), Dokumen (M01, preview/download), Kalender & Konflik (F04/F11), Riwayat. Checklist dokumen dan kelayakan slot; CTA **Setujui Surat & Konfirmasi Booking** → M14, Minta Revisi → M09, Tolak → M10, Tangani Konflik → F10/F11. Aksi approve mengubah kedua status dalam satu transaksi; bila bentrok tidak mengubah surat menjadi ACC lewat aksi gagal. Cancellation → M22 bila sah. Sukses refresh F03/F02/F04/F10; tetap detail dan Kembali ke list terfilter. Jika reroute keluar fakultas, tidak membuka versi baru; audit historis sesuai izin. Tidak ada CTA submit gedung. Aksi bantuan pemulihan akses pemohon M38 tersedia bila admin berwenang.

### F04 — Kalender Ruangan `/admin/fakultas/kalender`

**Entry:** sidebar/F01/F03/F06/F08. Filter fakultas/gedung/room, hari/minggu/bulan, tanggal, pending overlay. Klik slot/event M16, booking request → F03, pending conflict → F10/F11. CTA Blokir M15, Tambah Jadwal Eksternal M24; edit/hapus melalui M16/M17. Gunakan validasi atomik B09, warning pending, larangan drag/drop confirmed, riwayat nonaktif read-only. Hanya scope fakultas; tidak mengubah kalender umum. Tidak ada filter LOGAS/submit tahap kedua.

### F05 — Gedung Fakultas `/admin/fakultas/gedung`

**Entry:** sidebar. Daftar gedung fakultas, search/aktif filter, kolom nama/kode/lokasi/jumlah room/status. Tambah Gedung → F06/baru (fakultas assigned), Detail → F06, Nonaktif → M17. Tidak dapat membuat gedung umum. Jika fakultas menggunakan satu gedung, daftar tetap valid; setup pertama CTA tambah. Tidak ada assignment unit bebas.

### F06 — Detail / form gedung `/admin/fakultas/gedung/[id]`, `/admin/fakultas/gedung/baru`

**Entry:** F05/F01. Form nama/kode/lokasi/deskripsi/foto/status, owner fakultas aktif readonly. Create draft → detail; edit metadata → save; aktif/nonaktif M17, perubahan kritis M31. Tab Ruangan → F08/baru atau detail, Pengajuan → F02 filter, Kalender → F04. Dependensi aktif mencegah nonaktif, unique code dan scope server. Back F05/M23. Jika punya beberapa fakultas, pilih konteks sebelum create; tidak memindahkan gedung lintas fakultas melalui edit.

### F07 — Ruangan `/admin/fakultas/ruangan`

**Entry:** sidebar/F06. Filter fakultas/gedung/search/kapasitas/amenity/status; tabel kode/nama/gedung/kapasitas/fasilitas/jam/status. Tambah → F08/baru; Detail/Edit → F08; Aturan → F09; Kalender → F04; nonaktif M17. Hanya resource fakultas assigned; empty CTA tambah; larangan duplikasi ruang fisik seperti BR05/§2.3.

### F08 — Detail / form ruangan `/admin/fakultas/ruangan/[id]`, `/admin/fakultas/ruangan/baru`

**Entry:** F07/F06. Form nama/kode/building/kapasitas/amenities/lokasi/deskripsi/foto/aksesibilitas/status bookable. Owner fakultas dan route kemahasiswaan readonly. Create draft → detail → F09; edit, preview publik M28, foto M25, publikasi M31, nonaktif M17; link F04/F02. Building existing tidak bisa diubah bebas. Validasi dampak kapasitas/amenity/booking seperti L08; tidak memindahkan booking yang sudah sah. Back F07/M23.

### F09 — Aturan & jam operasional `/admin/fakultas/ruangan/[id]/aturan`

**Entry:** F08/F07. Form jam per hari, hari tutup, lead time/duration/buffer, kategori pemohon, dokumen surat wajib/opsional, prioritas resmi yang diwarisi global. Tidak ada field “dokumen tahap kedua” karena fakultas satu submit. Preview publik, validasi, save M31 dengan dampak, sukses tetap/F08. Jadwal khusus F04. Scope fakultas dan larangan mengubah confirmed otomatis.

### F10 — Konflik Jadwal `/admin/fakultas/konflik`

**Entry:** sidebar/F01/F03/F04. Filter fakultas/gedung/room/tanggal/state/offer; group overlap, jumlah request, fixed occupancy, last update, CTA Tangani → F11. Karena semua request fakultas masuk sejak submit awal, identitas dapat dilihat oleh reviewer fakultas yang berwenang (tidak seperti pending pra-submit LOGAS). Jangan tampilkan data fakultas lain. Refresh/empty jika selesai; no manual clear flag.

### F11 — Detail konflik & optimasi `/admin/fakultas/konflik/[id]`

**Entry:** F10/F03/F04. Kalender konflik, list request authorized → F03, hard constraints dan pilihan kandidat scope fakultas. Jalankan Optimasi M32, hasil per request/score/constraint/unallocated, kirim offer M18, alternatif manual M33. Admin fakultas boleh menangani pengajuan aktif pada tahap awal/revisi yang memang diizinkan, tidak auto-ACC setelah optimasi; pemohon memilih dan review kembali fakultas. Stale M20; no solution/error dengan manual dan ubah preferensi via pemohon. Tidak merekomendasikan fasilitas di luar scope sebagai keputusan operasional; pencarian publik lintas unit akan reroute B08. Back F10.

### F12 — Riwayat Peminjaman `/admin/fakultas/riwayat`

**Entry:** sidebar/F01. Filter scope/room/status/tanggal/ref. Tabel ref/event/room/interval/status surat & booking/actor/jenis eksternal. Klik F03 bila scope masih berlaku atau M16 untuk eksternal/blokir; metadata historis redacted jika scope versi aktif berubah. Tidak ada hard delete/undo langsung. Ekspor P1; empty dan pagination sesuai §7.

## 13. Dashboard Super Admin

Scope global konfigurasi dan metadata. Tidak melakukan persetujuan surat, booking atau penawaran alternatif. Semua perubahan kritis diaudit. Komponen pengaturan menggunakan modal untuk form pendek; perubahan kompleks menggunakan sections pada halaman yang sama.

### S01 — Overview Sistem `/admin/super`

**Entry:** login SUPER_ADMIN/sidebar. Kartu Unit Aktif → S03, Akun Aktif → S02, Gedung/Ruangan Aktif → S07, Assignment Perlu Perhatian (misal gedung tanpa pengelola) → S04. Panel perubahan konfigurasi terbaru → S06. Tidak menampilkan detail surat, data pribadi pemohon, durasi proses atau tombol approve. Empty onboarding → buat unit/akun. Jika API count gagal, tampilkan unknown bukan nol.

### S02 — Akun Petugas `/admin/super/akun`

**Entry:** sidebar/S01. Search nama/email admin, filter role/unit/status, tabel nama/email, role, assignment count, aktif/invited/nonaktif, last activity jika tersedia, aksi Detail/Edit M26, Buat Akun M26, Reset/Aktivasi Ulang M26, Nonaktif M17. Role/scope change menampilkan dampak dan invalidasi sesi. Cegah hapus super admin terakhir, mencegah unit aktif tanpa pengelola jika policy mensyaratkan. Akun baru mendapatkan activation link sekali pakai; jangan menampilkan password plaintext. Empty CTA buat akun; tidak ada self-registration.

### S03 — Unit & Fakultas `/admin/super/unit`

**Entry:** sidebar/S01. Tabs Unit Pusat (Ditmawa, LOGAS) dan Fakultas; search/status, tabel kode/nama/jenis/jumlah admin/fasilitas/status. Tambah/Edit → M34; Lihat Assignment → S04 filter unit; nonaktif → M17 dengan dependensi. Owner institusional tidak dipindahkan sembarangan. Tidak menghapus unit yang memiliki riwayat; unit aktif wajib assignment sebelum dipublikasikan. Tidak membuat role baru untuk tiap fakultas.

### S04 — Hak Akses & Assignment `/admin/super/assignment`

**Entry:** sidebar/S01/S03/S02/S07. Tabs Matriks Role (read-only baseline §2; tidak arbitrary grant), Assignment Admin, Gedung Tanpa Pengelola. Filter akun/role/unit/gedung; tabel akun, role, scope, izin create gedung, status. Tambah/Edit assignment → M35, Cabut → M17/M35 dengan dampak. Role Ditmawa tidak mendapat write kalender; LOGAS hanya umum; FACULTY hanya fakultas. Hak khusus `manage_public_buildings` hanya LOGAS. Reassignment harus memastikan continuity dan audit, invalidate sesi/cache. CTA ke S02 bila akun belum ada, S07 bila perlu cek fasilitas.

### S05 — Konfigurasi `/admin/super/konfigurasi`

**Entry:** sidebar. Tabs/sections: kategori fasilitas dan master amenities (M36 tambah/edit/nonaktif), policy global (lead time, buffer/duration default, tipe file dan ukuran, masa berlaku offer/token, batas tracking, aturan prioritas resmi, default dokumen), konten publik (panduan/kontak resmi/versi privasi), mode demo. Label satuan/validasi server, preview perubahan, Simpan → M31. Jangan expose secret/backend credentials. Tidak mengubah routing dasar tanpa keputusan produk. Policy yang berdampak confirmed harus ditolak atau dijadwalkan untuk permohonan baru; tampilkan effective date dan dampak. Tidak mengaktifkan prioritas tak terverifikasi. Reset unsaved form via M23, bukan reset seluruh konfigurasi.

### S06 — Audit Log `/admin/super/audit`

**Entry:** sidebar/S01. Filter tanggal, actor admin, role, unit, action type, entity ref, outcome; tabel timestamp WIB, actor ID/display, action, entity type/ref, unit, outcome, versi. Klik row → M37 (before/after redacted, reason metadata, correlation ID). Read-only; tidak bisa edit/delete audit, tidak membuka dokumen pemohon. Ekspor metadata P1. Empty/error/pagination. Jangan tampilkan token, password, file body atau catatan privat di audit global.

### S07 — Direktori Global `/admin/super/fasilitas`

**Entry:** sidebar/S01/S04. Filter type/unit/building/status/assignment; tabel gedung/room, owner, kapasitas, status, jumlah pengelola, approval route, metadata. Klik M28 read-only; CTA Kelola Assignment → S04 filter owner/gedung. Tidak ada CRUD operasional room, tidak ada booking/block/ACC. Jika data belum memiliki pengelola, tampilkan warning dan arahkan S04. Super Admin dapat mengelola unit/assignment, bukan menggantikan tanggung jawab LOGAS/fakultas.

## 14. Registry modal, popup, drawer dan dialog

Gunakan satu sistem dialog yang konsisten. Setiap ID di bawah adalah satu pola UI yang dapat dipakai ulang; field dan permission ditentukan konteks. Modal bukan route baru kecuali viewer fullscreen tetap mempertahankan halaman asal. Mobile: dialog panjang menjadi full-screen sheet, tombol utama sticky. Dialog tidak membuka dialog bertumpuk; jika perlu preview file di dalam form, pindah panel dan kembali dengan state form terjaga. Semua success berdasarkan respons backend; close/cancel tidak melakukan mutasi.

| ID | Nama dan pemicu | Isi, tombol, validasi, hasil |
|---|---|---|
| M01 | Preview foto/dokumen — P03/P05/P10/P11/P14/D03/L03/F03 | Header nama/jenis/versi, viewer gambar/PDF, zoom atau fallback download terotorisasi, close. Public hanya foto katalog; dokumen perlu sesi dan URL temporer. Jika preview gagal, tampilkan fallback aman, tidak expose raw storage URL. Kembali ke posisi sebelumnya. |
| M02 | Peringatan konflik/ketersediaan — P02–P05/P11 | Tampilkan room, interval, jenis pending vs confirmed/blocked, jumlah anonim jika ada, copy pending bukan booking. Pending: “Tetap Ajukan” atau “Pilih Jadwal Lain”; confirmed/blocked: hanya pilih ulang/lihat alternatif, tidak ada bypass. Pada submit server berubah, reload availability, pertahankan input. |
| M03 | Konfirmasi pengajuan awal — P05 step 5 | Ringkasan event/room/slot, jalur umum/fakultas, jumlah file, consent checked, warning bahwa belum booking. Tombol Kirim Pengajuan dan Periksa Lagi. Disable saat request; sukses P06; error inline/ M02 bila slot berubah. |
| M04 | Detail slot publik — P04 | Room, tanggal/jam WIB, status dan legend, pending count anonim, tanpa pemohon/event. Pilih waktu → P05 jika feasible, pending via M02; Lihat Ruangan → P03; tutup. |
| M05 | Verifikasi akses privat — P07/P08/P09 | Input kode akses (paste, show/hide), referensi internal jika diperlukan tanpa menampilkan data, submit Verifikasi, bantuan M06, batal. Kode valid → session guest satu request → P09 atau return route sah. Error generic/rate limit; tidak mengirim token di query pencarian. |
| M06 | Bantuan/pemulihan akses — P07–P13/A01 | Informasi prosedur pemulihan, kontak resmi terkonfigurasi, petunjuk verifikasi identitas oleh petugas. Admin: hubungi Super Admin untuk aktivasi/reset. Guest: hubungi reviewer/unit yang berwenang; tidak menampilkan kode atau mengklaim mengirim email. Tutup / Panduan P15 (guest). |
| M07 | Logout admin — topbar/A03/X01 | Konfirmasi “Keluar dari akun petugas?”; Batal/Keluar. Jika dirty, selesaikan M23 sebelum logout. Server revoke session, bersihkan cache privat, redirect A01; kegagalan tidak mengklaim sesi berakhir. |
| M08 | ACC surat Ditmawa — D03 | Ref/versi, checklist administratif, catatan publik opsional, internal opsional, lampiran bukti ACC jika diwajibkan policy. Tombol Setujui Surat (bukan booking) dan Batal. Wajib checklist/required attachment; sukses tetap D03. |
| M09 | Minta revisi — D03/L03/F03 | Pilih kategori field/dokumen yang perlu diperbaiki, alasan/instruksi publik wajib, internal note opsional, indikasi dampak approval. Kirim Permintaan Revisi/Batal. Backend menentukan route/state. Sukses detail refresh, pemohon P10. |
| M10 | Tolak surat/booking — D03/L03/F03 | Ringkasan tahap yang ditolak, alasan publik wajib, internal opsional, konsekuensi terminal dan tidak menghapus data. Tombol Tolak Pengajuan/Batal. LOGAS tidak membatalkan ACC historis. Sukses refresh detail/inbox. |
| M11 | Submit revisi — P10 | Daftar perubahan dan dokumen diganti, reviewer tujuan, approval yang perlu diulang, consent perubahan. Kirim Revisi/Batal. Validasi seluruh versi; sukses P09. Slot/versi stale M20. |
| M12 | Submit ke gedung — P11 | Gedung, room, slot, ACC aktif, daftar file diteruskan, dokumen tambahan. Copy “Belum menjadi booking resmi”. Ajukan ke Pengelola Gedung/Batal. Sukses P09, inbox L02 muncul; stale M20/M02. |
| M13 | Konfirmasi booking umum — L03 | Ref, room/slot, checklist ACC dan operational, warning pending lain (bukan blocker), catatan publik opsional. Konfirmasi Booking/Batal. Backend atomik; konflik fixed → M20, tidak sukses parsial. Sukses L03 refresh kalender. |
| M14 | Setujui surat & konfirmasi fakultas — F03 | Ringkasan surat, room/slot, checklist dokumen/slot, dampak pending lain. Setujui & Konfirmasi/Batal. Backend satu transaksi, dua status berubah bersama, conflict rollback; sukses F03. |
| M15 | Tambah/edit blokir jadwal — L04/F04 | Room scope, start/end WIB, tipe maintenance/kegiatan internal/lainnya, alasan internal wajib, label publik opsional tanpa PII, warning pending terdampak. Simpan/Batal. Fixed overlap ditolak; sukses kalender refresh. Edit dari M16 dengan expected version. |
| M16 | Detail event kalender — D04/L04/F04/L12/F12 | Jenis event, room, interval, status, sumber; izin menentukan metadata. Booking request: buka D03/L03/F03 jika berizin. External/block: Edit M24/M15 atau Hapus M17 jika writable; Ditmawa read-only. Pending anonim: count dan arah konflik sesuai role, tanpa identitas. Tutup. |
| M17 | Konfirmasi nonaktif/hapus record/cabut akses — L/F05–08/S02–04/M16/M36 | Judul sesuai objek, dependensi, dampak, alasan wajib untuk perubahan kritis. Nonaktif/Arsip/Cabut/Hapus Blokir atau Eksternal sesuai jenis, Batal. Tidak hard-delete master/history; blokir aksi bila dependensi unresolved. Sukses list/detail refresh. |
| M18 | Kirim penawaran alternatif — L11/F11 | Satu request berizin, target option(s), perubahan slot/room, dampak surat, masa berlaku, pesan publik, validasi scope/constraint/input version. Kirim Penawaran/Batal. Sukses offer OPEN, tidak mengunci slot, P12 tersedia. Jika sudah ada offer aktif, invalidasi versi lama dengan konfirmasi. |
| M19 | Terapkan alternatif/recovery — P13 | Perbandingan asal/target, data/dokumen dipertahankan atau direview, approval yang harus diulang, route tujuan, warning tidak menjamin booking. Terapkan/Batal, checkbox konfirmasi dampak. Sukses P09; stale M20/P12, versi lama tetap. |
| M20 | Data berubah / stale conflict — seluruh mutasi | Jelaskan data/slot/izin berubah sejak dibuka, tampilkan delta aman bila tersedia. Muat Data Terbaru atau Kembali; tidak auto-retry. Untuk form, simpan input aman dan minta review ulang; untuk recovery/optimizer, kembali ke kandidat terbaru. |
| M21 | Batalkan pengajuan / minta pembatalan — P09 | Ringkasan pengajuan, alasan, dampak. Sebelum confirmed: Batalkan Pengajuan (terminal); setelah confirmed: Ajukan Pembatalan (slot belum dilepas). Batal. Sukses refresh P09; tidak menghapus surat. |
| M22 | Putusan pembatalan / pembatalan operasional — L03/F03 | Ref, slot, alasan pemohon (jika ada), catatan publik wajib untuk penolakan/operasional, konfirmasi pelepasan slot. Setujui Pembatalan/Tolak Permintaan (sesuai mode) atau Batalkan Booking (operasional), Batal. Sukses atomik; tolak tetap confirmed. |
| M23 | Perubahan belum disimpan — wizard/revisi/form master/policy/profile | “Perubahan belum disimpan”, Tetap di Halaman atau Keluar Tanpa Menyimpan. Saat leave, buang draft yang belum dikirim; jangan menghapus pengajuan existing. Browser refresh/back menggunakan beforeunload bila dirty; tidak menjanjikan autosave. |
| M24 | Tambah/edit jadwal eksternal — L04/F04/M16 | Room, interval, sumber/referensi internal wajib, kategori, judul internal opsional, catatan, checkbox sumber sah. Simpan/Batal. Tidak membuat surat ACC/pemohon palsu. Validasi overlap fixed atomik; warning pending; sukses calendar refresh. |
| M25 | Ganti/hapus file — P05/P10/P13/L08/F08 | Nama file, jenis, versi, batas format/ukuran; pilih file pengganti atau hapus draft. Upload progress dan retry; file lama tetap sampai submit berhasil. Jika required dihapus, Next/Submit disabled dengan alasan. Dokumen existing tidak hard-delete. |
| M26 | Buat/edit/aktivasi ulang akun — S02 | Mode create/edit/reset. Nama, email, role, unit/assignment, status; tidak ada password plaintext. Validasi unique email, role scope, last admin. Buat/Simpan/Generate Link Sekali Pakai/Batal. Sukses tampil link aktivasi dalam panel aman copy sekali, tidak menyebar otomatis; edit menginvalidasi sesi jika perlu. |
| M27 | Ubah password sendiri — A03 | Password saat ini, baru, konfirmasi, show/hide, aturan strength. Simpan/Batal. Server reauth, rate limit, invalidasi sesi sesuai policy; sukses toast dan login ulang bila diperlukan. |
| M28 | Detail referensi read-only — D05/D06/L08/F08/S07 | Mode fasilitas: metadata, jam, persyaratan, owner/status, preview publik. Mode keputusan historis: metadata yang sudah direduksi, versi/waktu, tanpa dokumen lintas unit. Tutup, Lihat Kalender atau Kelola Assignment jika izin. Tidak ada edit pada mode read-only. |
| M29 | Tolak alternatif — P12 | Ringkasan offer, alasan opsional, copy bahwa pengajuan tetap aktif tetapi slot awal mungkin tidak tersedia. Tolak Tawaran/Batal. Sukses offer DECLINED, refresh P12/P09; bukan penolakan seluruh pengajuan. |
| M30 | Navigation drawer — mobile navbar/sidebar | Menu sesuai role/publik, active route, unit selector jika berizin, profil/logout hanya admin. Klik route → close + navigate; backdrop/ESC close; trap focus, restore focus. Jika form dirty, M23 sebelum navigasi. |
| M31 | Konfirmasi perubahan master/policy — L/F06/08/09/S05 | Diff before/after, effective date bila tersedia, daftar dependensi/booking terdampak, alasan bila kritis. Simpan Perubahan/Batal. Backend menolak perubahan yang merusak confirmed; policy baru tidak mengubah approval historis. Sukses halaman refresh. |
| M32 | Jalankan optimizer — L11/F11 | Scope gedung/unit, request actionable terpilih, fixed obstacles, kandidat dan batas waktu, policy prioritas, penjelasan tidak auto-ACC. Jalankan/Batal. Sukses job ID, tutup modal ke panel progress; failure inline. Penghentian polling bukan pembatalan booking. |
| M33 | Alternatif manual — L11/F11 | Pilih satu request, room dalam scope, interval, cek hard constraints dan preferensi, alasan. Validasi Kandidat → bila feasible masukkan draft offer dan buka M18 (tidak bertumpuk). Jika tidak feasible tampilkan alasan; tidak bisa override. |
| M34 | Tambah/edit unit — S03 | Kode/nama/jenis unit, deskripsi opsional, status; unique dan dependensi. Simpan/Batal. Unit pusat yang sudah ada tidak dibuat duplikat; faculty unit aktif memerlukan assignment untuk operasional. |
| M35 | Kelola assignment — S04 | Akun, role read-only, unit/gedung/fakultas sesuai role, izin create gedung khusus LOGAS, dampak pencabutan/penambahan. Simpan/Cabut/Batal. Tidak arbitrary cross-role permission; cek last responsible admin, audit dan invalidate sesi. |
| M36 | Master kategori/amenity — S05 | Nama/kode, tipe (kategori atau amenity), status. Simpan/Batal; nonaktif via M17; referensi existing tetap tampil, tidak hard-delete. Unique dan dampak room existing. |
| M37 | Detail audit — S06 | Timestamp, actor/role/unit, entity ref, action, outcome, correlation ID, before/after metadata redacted. Tutup; copy correlation ID jika tersedia. Tidak ada edit/delete atau raw secret. |
| M38 | Terbitkan ulang akses privat — D03/L03/F03 | Hanya reviewer yang menguasai stage aktif, setelah verifikasi identitas di luar aplikasi sesuai prosedur yang disahkan. Ringkasan ref, alasan wajib, metode verifikasi (kategori non-sensitif, tanpa salinan identitas), checkbox verifikasi selesai, Terbitkan Ulang/Batal. Backend mencabut token/sesi guest lama, mencatat audit dan menerbitkan token baru sekali tampil untuk diserahkan melalui kanal aman. Jika policy verifikasi belum tersedia, fitur dinonaktifkan pada produksi; demo memakai skenario simulasi. |

### 14.1 Popup non-blocking dan inline feedback

| Bentuk | Pemicu | Perilaku |
|---|---|---|
| Toast sukses | Submit/revisi/ACC/booking/save/copy berhasil | 3–5 detik, aria-live polite, satu kalimat spesifik, tidak menggantikan status halaman. Copy gagal punya pesan manual. |
| Toast error | Aksi gagal tanpa field error | Pesan aman, retry hanya jika idempotent; jangan tampilkan stack trace. Error form tetap inline. |
| Banner warning | Pending overlap, stale offer, scope/policy change | Persisten sampai kondisi berubah atau user meninggalkan konteks; CTA terkait. Tidak bisa dismiss warning kritis untuk menghindari validasi. |
| Tooltip | Status, ikon, kalender ringkas | Hover/focus; mobile tap; informasi penting tetap ada sebagai teks. |
| Dropdown | Avatar, scope selector, filter, row action | Close on selection/outside/ESC, keyboard nav, hanya item berizin. Tidak mengubah role melalui scope selector. |
| File upload progress | P05/P10/P13/master | Per file pending/uploading/success/error, retry/remove; jangan submit saat required file belum selesai. |
| Job progress panel | Optimizer L11/F11 | Queued/running/succeeded/no-solution/failed/stale, spinner dan elapsed UI tanpa ETA palsu; refresh/retry, stop polling saat keluar. |
| Inline validation | Form field dan submit | Field error dan summary, aria-describedby, fokus error pertama; preserve valid fields. |

## 15. Spesifikasi form dan validasi

Semua batas di bawah adalah default MVP usulan yang dapat dikonfigurasi; backend authoritative. Jangan menganggap persyaratan surat kampus final tanpa validasi. Sanitasi teks, escape output, jangan render HTML mentah dari user.

### 15.1 Form pemohon dan event (P05/P10/P13)

| Field | Tipe / default | Validasi dan UX |
|---|---|---|
| Nama pemohon | Text, wajib | Trim, 2–120 karakter, dukung Unicode; tidak membatasi nama ke huruf ASCII. |
| NIM/identitas | Text, sesuai policy | String (leading zero dipertahankan); format kampus configurable, tidak mengarang panjang NIM. Tidak tampil pada lookup publik. |
| Kategori pemohon | Select, wajib | UKM/Ormawa/mahasiswa/unit lain jika policy mengizinkan; opsi berdasarkan room. |
| Organisasi/unit | Text/select, conditional | Wajib untuk kategori organisasi, max 160; tidak mewajibkan fakultas asal sebagai owner target. |
| Email | Email, wajib untuk kontak MVP | Format wajar, max 254, tidak menyatakan email terverifikasi jika belum. Domain kampus hanya jika policy resmi. |
| Nomor kontak | Tel/text, sesuai policy | Format +62/lokal, normalisasi aman, max 25; jangan expose publik. |
| Nama event | Text, wajib | Trim 3–160; pencarian exact normalized, tidak harus unik. |
| Jenis kegiatan | Select, wajib | Kategori konfigurasi; Lainnya memerlukan deskripsi. |
| Tujuan/deskripsi | Textarea, wajib | 10–2000 karakter default, plain text, counter. |
| Jumlah peserta | Integer, wajib | >=1 dan <= kapasitas room; data kebutuhan berasal dari jumlah peserta yang sama di wizard. |
| Fasilitas wajib | Multi-select | Master amenities; room harus memiliki semua wajib. Fasilitas nice-to-have terpisah bila diaktifkan, bukan hard constraint. |
| Fasilitas/room | Dependent select, wajib | Aktif/bookable, owner dan route otomatis, policy akses valid. |
| Tanggal, start/end | Date + time, wajib | WIB, start < end, tidak masa lalu, interval kontinu dalam hari yang sama pada MVP, jam operasional, lead time/duration/buffer, blocked/confirmed tidak boleh. |
| Fleksibilitas waktu | Toggle + range | Default tidak fleksibel; jika aktif, earliest/latest dan durasi event tetap, minimal satu kandidat feasible jika ada. Jangan pilih waktu di luar range. |
| Fleksibilitas ruangan | Toggle / kandidat | Default room asal; jika aktif, allowed candidates/jenis/area, kapasitas dan fasilitas tetap wajib. Perubahan lintas unit memerlukan reroute. |
| Dokumen | File upload per requirement | Default PDF, maksimal 10 MB/file, configurable; jenis/ukuran/MIME dan pemeriksaan server, required dinamis. Surat/proposal/pendukung sesuai policy. |
| Catatan tambahan | Textarea, opsional | Max 1000, plain text. |
| Consent | Checkbox, wajib | Link P16, versi policy tercatat, tidak dicentang otomatis. |

Upload: backend menyediakan upload session dengan TTL, file sementara tidak menjadi publik. Validasi ekstensi, MIME/content, ukuran, malware scan bila tersedia; jika belum tersedia pada prototype, catat gap sebelum produksi. Signed URL tidak diberikan pada lookup publik. File tidak disimpan permanen di client; temporary file dibersihkan sesuai backend policy. Untuk foto fasilitas default JPG/PNG/WebP max 5 MB, alt text opsional yang dianjurkan; resize/preview tanpa mengubah isi dokumen surat.

### 15.2 Form operasional dan administrasi

| Form | Field utama | Aturan |
|---|---|---|
| Gedung L06/F06 | nama, kode, lokasi, deskripsi, foto, status, owner | Kode unik dalam namespace unit; owner readonly, assignment sah; nonaktif jika tidak ada dependensi aktif. |
| Ruangan L08/F08 | nama, kode, building, kapasitas, amenities, lokasi, foto, status | Kode unik per gedung; kapasitas integer positif; building aktif dan scope cocok; required policy sebelum publikasi. |
| Aturan L09/F09 | jam per hari, lead time, max duration, buffer, dokumen, kategori | Tidak overlap interval operasional yang bertentangan, satuan jelas menit/jam/hari, inherit global, nilai nonnegatif; validasi existing bookings. |
| Blokir M15 | room, start/end, tipe, alasan | Scope sah, start<end, tidak overlap fixed; pending warning. |
| Eksternal M24 | room, interval, source/ref, kategori, alasan | Scope sah dan referensi sumber wajib; tidak membuat ACC; fixed overlap ditolak. |
| Approval M08/M13/M14 | checklist, catatan, bukti ACC sesuai policy | Expected version, status dan scope, reason bila policy; booking wajib recheck. |
| Revisi/tolak M09/M10 | field/dokumen, alasan publik, internal note | Alasan 5–1000 karakter default; revisi butuh minimal satu item; tidak memuat data privat orang lain. |
| Penawaran M18 | request, opsi, expiry, note | Opsi feasible, request aktif, scope valid, expiry di masa depan, bukan hold. |
| Cancel M21/M22 | reason, keputusan | Alasan wajib untuk pembatalan; tolak/operasional catatan publik; status valid dan slot belum mulai untuk permintaan pemohon. |
| Akun M26 | nama, email, role, assignment, status | Unique email, valid role, scope match, tidak password plaintext. |
| Unit M34 | kode, nama, tipe, status | Kode unik, tipe valid, dependencies checked. |
| Assignment M35 | account, scope IDs, create-building permission | Role-compatible scope, last admin guard, audit. |
| Konfigurasi S05 | nilai, unit, effective date | Schema dan range server, impact preview, no secrets. |

## 16. Conflict detection dan OR-Tools

### 16.1 Pemisahan rule-based dan optimizer

Rule-based berjalan pada katalog availability, form, submission, review, booking, blokir, recovery. Memastikan input valid dan menghitung overlap. OR-Tools hanya digunakan ketika alternatif perlu dialokasikan pada beberapa demand; tidak diperlukan untuk validasi field tunggal. Frontend tidak menghitung solusi OR-Tools sendiri, tidak menyebut AI prediktif, tidak membutuhkan LLM.

| Kondisi | UI publik | UI reviewer |
|---|---|---|
| Tidak ada occupancy/demand | Tersedia (saat data valid) | Slot feasible |
| Pending vs pending | Ada pengajuan bersaing, boleh lanjut M02 | POTENTIAL, jumlah dan group konflik |
| Pending vs confirmed/block/external | Slot tidak tersedia, recovery | SLOT_UNAVAILABLE, rekomendasi/keputusan |
| Confirmed | Terpesan | Fixed booking, tidak dipindahkan otomatis |
| Jam tutup/room nonaktif | Tidak tersedia | Alasan operasional |
| Availability gagal dimuat | Tidak dapat memastikan | Error/retry; tidak approve dari data stale |

### 16.2 Input optimizer (backend contract)

- Request actionable: ID internal, active revision/version, target asal, durasi, peserta, fasilitas wajib, allowed rooms/time windows, fleksibilitas, policy priority, stage/owner.
- Candidate resources: room ID, capacity, amenities, opening hours, access/policy, owner scope, available time grid. Default discretization usulan 30 menit, konfigurasi dan validasi terhadap jam aktual; tidak membulatkan event hingga mengubah durasi tanpa izin.
- Fixed occupancy: confirmed, blocked, external + policy buffer; demand anonim pra-submit boleh tampil sebagai konteks/risk, tidak dianggap fixed dan tidak menjadi target keputusan atau penawaran LOGAS.
- Hard constraints: satu alokasi maksimum per request; non-overlap antarhasil dalam room; tidak bertabrakan fixed; capacity dan semua amenity wajib; waktu dalam preference; policy dan scope; durasi utuh. Unallocated sah bila tidak feasible.
- Objective lexicographic usulan: (1) maksimalkan jumlah kegiatan feasible, dengan kebijakan prioritas resmi jika diterapkan sebagai aturan yang disetujui; (2) minimalkan perubahan room/waktu dan disruption pada solusi yang memenuhi tujuan utama. Prioritas tidak dibuat sendiri berdasarkan identitas organisasi. Jika policy resmi mensyaratkan prioritas mendahului jumlah, konfigurasi dan pengujian perlu disesuaikan; tampilkan policy aktif di L11/F11.

### 16.3 Output dan perilaku UI

`job_status`: QUEUED/RUNNING/SUCCEEDED/NO_SOLUTION/FAILED/STALE. `solver_status` (setelah job berhasil): OPTIMAL/FEASIBLE/INFEASIBLE/UNKNOWN. FEASIBLE bukan bukti optimum; UNKNOWN/time limit tanpa solusi tidak sama dengan infeasible. Tampilkan kandidat tervalidasi, jumlah teralokasi dan tidak teralokasi, perubahan dibanding asal, alasan constraint yang diketahui (jangan mengarang penjelasan solver), input version/timestamp dan scope. Jika solusi tidak ditemukan, tampilkan keterbatasan dan alternatif manual M33.

Admin dapat meninjau rekomendasi gabungan, tetapi saat mengirim penawaran atau pemohon menerima opsi, backend revalidasi. Penawaran kepada beberapa pemohon tidak menjamin semuanya tetap feasible karena perubahan concurrent atau pilihan alternatif berbeda. Setiap konfirmasi booking tetap atomik. Tidak ada tombol “Approve All” atau “Auto-book”.

### 16.4 Contoh skenario simulasi

Lima event A–E mengajukan GSG 20 Des 09.00–12.00. A mendapat booking confirmed oleh LOGAS; B–E tetap aktif dengan conflict flag. Optimizer melihat A sebagai fixed obstacle, kebutuhan B–E dan slot lain yang sesuai. Jika B hanya fleksibel room dan C fleksibel tanggal, model tidak boleh menukar preferensi mereka. Admin menawarkan kandidat untuk B dan C bila feasible; D/E mungkin tidak mendapat solusi. Pemohon menerima secara privat, surat yang terpengaruh kembali direview. Contoh ini bukan bukti frekuensi atau hasil produksi.

## 17. Application Recovery dan approval awareness

| Perubahan | Default MVP | UI |
|---|---|---|
| Tidak ada perubahan material, hanya catatan/lampiran operasional yang tidak memengaruhi ACC | ACC aktif dapat tetap jika reviewer/policy menyatakan valid | P10 menunjukkan ACC dipertahankan, kembali tahap booking terkait. |
| Ganti room dalam gedung yang sama | Review surat ulang default | P13 tampil diff dan dokumen yang perlu review. |
| Ganti tanggal/jam | Review surat ulang default | P13 dan timeline baru. |
| Ganti gedung umum | Reset approval aktif, kembali Ditmawa lalu submit gedung baru | Owner/target baru terlihat, inbox lama tidak bisa memutuskan versi baru. |
| Umum → fakultas | Reroute review fakultas, tanpa submit gedung | P13 jelaskan perubahan jalur. |
| Fakultas → umum | Reroute Ditmawa, tahap kedua wajib | P13 jelaskan tahap tambahan. |
| Fakultas A → fakultas B | Reroute fakultas B | A hanya audit historis yang sah. |
| Ganti identitas/event/dokumen inti | Review administratif ulang | P10 diff, validasi versi. |
| Booking sudah confirmed | Tidak recovery langsung dalam MVP | M21 pembatalan, lalu pengajuan baru bila perlu. |

Data yang biasanya reusable: identitas pemohon, organisasi, deskripsi event, peserta, kebutuhan, dokumen yang tidak terpengaruh. Validitas file bergantung isi/policy, bukan nama file atau tebakan frontend. Backend menyediakan `document_impact[]` (KEEP/REVIEW/REPLACE) dan `approval_impact` sebelum apply. Jika belum tahu, gunakan REVIEW, jangan klaim masih sah. P13 membutuhkan konfirmasi eksplisit. Data tidak disalin ke pengajuan duplikat; gunakan revision snapshot dan link dokumen versi sah.

## 18. Kontrak integrasi frontend–backend (usulan)

Ini bukan PRD backend final atau API yang sudah tersedia. Nama endpoint dan payload untuk menyelaraskan implementasi. Frontend mock dapat menggunakan struktur sama. Backend harus menyediakan scope, allowed actions dan version; jangan mengandalkan UI sebagai authorization.

### 18.1 Data model yang dibutuhkan UI

| Resource | Field minimum yang UI butuhkan |
|---|---|
| Facility/Room | id, slug, name, code, building, type, owner_unit, capacity, amenities, photos, opening_hours, bookable, status, policy_summary, approval_route |
| Availability | room_id, interval_start/end, timezone, state, pending_count, fixed_type bila berizin, fetched_at/version |
| Application | id (opaque), reference, applicant (authorized), event, requested_room/time, flexibility, active_revision, version, letter_status, booking_status, conflict_state, cancellation_status, lifecycle, allowed_actions |
| Document | id, kind, filename, version, status/impact, uploaded_at, access endpoint; no permanent public URL |
| Decision | id, stage, result, reason_public, reason_internal (authorized), actor_label, timestamp, revision_id |
| Booking/Block | id, source_type (REQUEST/EXTERNAL/BLOCK), room_id, start/end, status, request_ref jika berizin, version |
| ConflictGroup | id, scope, room/interval, pending_count, actionable_count, fixed occupancy, accessible_requests, version |
| OptimizationJob | id, status, solver_status, input_version, result_assignments, unallocated, warnings, timestamps |
| Offer | id, request_id, option targets, expiry, status, impact_preview, version |
| Admin/Unit/Assignment | id, display, role, active, unit_ids, building_ids, permissions, version |
| Audit | id, actor metadata, action, entity_ref, unit, timestamp, outcome, redacted_diff, correlation_id |

### 18.2 Endpoint map

| Endpoint contoh | Method | Pemakaian UI / aturan |
|---|---|---|
| `/api/public/facilities`, `/api/public/facilities/[slug]` | GET | P01–P03, metadata publik saja |
| `/api/public/availability` | GET | P03–P05, interval dan status anonim |
| `/api/public/uploads` | POST | P05/P10/P13; temporary scoped upload, guest protection |
| `/api/public/applications` | POST | P05, idempotency + validation, receipt dan guest token exchange |
| `/api/public/tracking` | POST | P07/P08, name+event minimal, rate limited, no raw ID leak |
| `/api/guest/access` | POST | M05/private link exchange, opaque token, session |
| `/api/guest/application` | GET | P09–P14, session satu request |
| `/api/guest/application/revise` | POST | P10, expected version |
| `/api/guest/application/submit-building` | POST | P11, ACC/version/idempotency |
| `/api/guest/application/offers` | GET | P12, scope guest |
| `/api/guest/application/recovery-preview` | POST | P13, dampak approval/docs, bukan mutasi |
| `/api/guest/application/recover`, `/api/guest/application/decline-offer` | POST | P13/M19, P12/M29; validate target/offer/version |
| `/api/guest/application/cancel` | POST | P09/M21, sebelum confirmed cancel / setelah confirmed request |
| `/api/documents/[id]/access` | POST | M01/P14/admin, auth/scope, URL singkat |
| `/api/auth/login`, `/api/auth/logout`, `/api/auth/activate`, `/api/auth/password` | POST | A01/A02/A03/M07/M27, session server |
| `/api/admin/me` | GET/PATCH | A03/A04, role/scope/allowed nav; patch profile field terbatas |
| `/api/admin/overview` | GET | D01/L01/F01/S01, role-specific counts |
| `/api/admin/applications`, `/api/admin/applications/[id]` | GET | D/L/F inbox/detail/history, scope dan stage guard |
| `/api/admin/applications/[id]/reissue-access` | POST | M38, scope stage, external verification, revoke old token/session, audit |
| `/api/admin/applications/[id]/decision` | POST | M08–M10/M13/M14/M22; action enum, expected version, reason/checklist |
| `/api/admin/calendar` | GET | D04/L04/F04, role-specific metadata |
| `/api/admin/calendar/blocks`, `/api/admin/calendar/external` | POST | M15/M24, atomic constraint validation |
| `/api/admin/calendar/[id]` | PATCH/DELETE | M15/M17/M24, hanya block/external scope; audit, soft-delete bila perlu |
| `/api/admin/buildings`, `/api/admin/rooms` | GET/POST | L/F05–08, D05/S07 read-only views |
| `/api/admin/buildings/[id]`, `/api/admin/rooms/[id]` | GET/PATCH | Master detail/edit/activation; dependensi dan scope |
| `/api/admin/rooms/[id]/policy` | GET/PATCH | L09/F09, impact validation |
| `/api/admin/conflicts`, `/api/admin/conflicts/[id]` | GET | L/F10–11, aggregate dan authorized data |
| `/api/admin/optimization/jobs`, `/api/admin/optimization/jobs/[id]` | POST / GET | M32, L/F11 job polling, scope+input version |
| `/api/admin/alternatives/validate` | POST | M33, manual candidate validation |
| `/api/admin/offers` | POST | M18, validate scope/stage/feasibility, not booking |
| `/api/super/accounts`, `/api/super/units`, `/api/super/assignments` | GET/POST/PATCH | S02–04/M26/M34/M35, permission guard, audit |
| `/api/super/accounts/[id]/activation` | POST | M26, one-time activation/reset token |
| `/api/super/config`, `/api/super/master-data` | GET/PATCH/POST | S05/M31/M36, validation/impact |
| `/api/super/audit`, `/api/super/audit/[id]` | GET | S06/M37, redacted read-only |

List envelope: `{items, page, page_size, total, filters}`; detail: `{data, version, allowed_actions}`; error: `{code, message, field_errors?, correlation_id?, retry_after?}`. HTTP 400/422 invalid, 401 no session, 403 scope forbidden, 404 not found/private generic, 409 stale/constraint conflict, 429 rate limit, 5xx server. Mutation payload minimal `action`, `expected_version`, `idempotency_key` where required, `reason`, field changes. Do not accept actor/role from user input as trusted.

### 18.3 Refresh/cache strategy

- Next.js App Router layouts for public/admin groups; public catalog cache may use short revalidation, availability and private/admin data dynamic/no-store. Do not cache personal data in CDN or cross-user server cache.
- Client query layer (library choice deferred) with keys containing role/scope/filter. Invalidate detail, inbox, overview counts, history, calendar and conflict groups after mutation. No optimistic approval/booking confirmation; only UI pending state before backend response.
- Availability refresh when selecting time, entering review, before submit, returning to tab, and before confirm. Poll active detail modestly (e.g. 30–60 seconds when visible, configurable) or manual refresh; stop on hidden tab/unmount. Realtime/websocket optional P1, not required for correctness.
- Optimizer polling by job ID, bounded/backoff, stop on terminal; stale inputs require rerun. Do not block navigation while background server job runs; returning page can fetch current job if authorized.
- Use backend version/ETag to handle two reviewers or applicant updating simultaneously. Atomic overlap enforcement is backend responsibility (transaction/locking or equivalent database constraint). Frontend tests must simulate conflict response.

## 19. Keamanan, aksesibilitas, responsif dan non-functional

### 19.1 Security & privacy

- Admin auth via secure session cookie (`HttpOnly`, `Secure` production, appropriate `SameSite`) and CSRF protection for cookie-auth mutations. Server authorization and row/field-level scope on every endpoint; route guards alone insufficient.
- Guest token random at least 128-bit entropy, hashed server-side, scoped per application, not guessable reference. Activation/reset token one-time; no permanent plaintext password or tokens in logs, URL queries, localStorage, analytics, screenshots, or error payload. Use token exchange and URL cleanup.
- Tracking exact name/event is low-assurance; generic responses, rate limits, no autocomplete/list enumeration. Status-only exposure requires privacy approval before production. Sensitive details/mutations require token, even if names are unique.
- Document access signed short-lived or streamed authorized; block arbitrary HTML/executable uploads, verify file type and size server, malware screening before production. Do not render untrusted HTML. Disable shared cache for private data. PII redaction in audit and telemetry.
- Public form anti-abuse (rate limit, honeypot/CAPTCHA if needed), input sanitization, no client-stored secret; do not leak hidden conflict participants. Test direct API unauthorized access even if buttons hidden.
- On logout/scope change, clear private query caches, revoke access where required. No direct production credentials in frontend. Retention/contact/consent policy needs campus approval.

### 19.2 Accessibility & responsive

Target WCAG 2.2 AA as design goal (not certification). Keyboard-operable navigation, tables, dialogs, dropdowns, calendar slot list and form wizard; semantic headings/labels, visible focus, contrast, status text + icons, reduced motion, aria-live updates. Modal focus trap/restore, error summary linked to fields. Calendar provides list/table alternative, not color-only. Touch targets recommended >=44px, no page-wide horizontal overflow; wide admin tables scroll within container or use card view. Breakpoints suggested: mobile <640, tablet 640–1023, desktop >=1024. Test 360px, 768px, 1440px widths. Mobile wizard one column with sticky action and clear stepper; admin sidebar drawer, filters collapsible. File names and long event names wrap or truncate with accessible full text.

### 19.3 Performance & reliability

Target UX on representative test device/network: responsive skeleton immediately, normal pages usable within approximately 3 seconds on reasonable connection (measure, not promise), image lazy loading and optimization, pagination for lists, server filters, debounced non-sensitive search. Do not load full campus booking history at once. Prevent duplicate submissions, handle offline/retry, ensure long-running optimizer UI nonblocking. All dates formatted `DD MMM YYYY, HH:mm WIB`; empty/unknown distinction. No external service dependency for demo. Test seeded dataset for two faculties, at least two public buildings, multiple rooms, four admin roles, pending/confirmed/blocked/external and conflict scenarios.

## 20. Acceptance criteria dan skenario QA

Format Given / When / Then; seluruh P0 harus lulus sebelum demo final. Data uji sintetis, tidak gunakan identitas nyata tanpa persetujuan. QA mencatat expected/actual, environment, evidence dan defect severity. Ini adalah rencana pengujian implementasi, bukan klaim aplikasi sudah diuji.

| ID | Skenario / Given | When | Then (acceptance) | Halaman/proses |
|---|---|---|---|---|
| T01 | Guest membuka portal | navigasi navbar dan mobile menu | seluruh link aktif, tidak ada login wajib pemohon | P01–P05/P07/P15/M30, B02 |
| T02 | Dua fakultas dan dua gedung umum aktif | filter katalog/kalender | owner/type dan hasil benar, filter reset tersedia | P02–P04 |
| T03 | Room nonaktif atau jam tutup | buka slot/form | tidak bisa submit; alasan jelas | P03–P05, BR05 |
| T04 | Slot pending overlap | pilih waktu sama | warning M02, boleh lanjut tanpa reserve | P05, B02 |
| T05 | Slot confirmed/block overlap | coba submit | ditolak, data form tidak hilang | P05, BR03 |
| T06 | Pengajuan umum lengkap | submit dua kali/retry | satu record, surat PENDING_REVIEW, booking NOT_SUBMITTED, D02 inbox, LOGAS hanya agregat | B02, P05/P06/D02/L10 |
| T07 | Pengajuan fakultas lengkap | submit | F02 scope tepat, surat PENDING_REVIEW, booking PENDING, tidak masuk D02/L02 | B02, F02 |
| T08 | Ditmawa review surat umum | ACC M08 | surat APPROVED, belum booking, kalender tidak confirmed | B03, D03/P09 |
| T09 | Surat umum ACC | pemohon belum submit ke gedung | tidak tampil sebagai surat masuk di L02, CTA P11 tampil | B04 |
| T10 | Surat ACC dan token valid | submit tahap kedua | reuse data & file, PENDING, inbox gedung benar, tidak duplicate | P11/L02, B04 |
| T11 | Akses LOGAS gedung lain | buka direct detail/API | 403/404, dokumen dan action tidak terlihat | L03, BR14 |
| T12 | Dua pending sama slot | dua LOGAS konfirmasi bersamaan | satu berhasil, lainnya 409, tidak double booking, pending terdampak ditandai | L03/M13/M20, B05 |
| T13 | Fakultas review valid | approve M14 | surat APPROVED dan booking CONFIRMED atomik, jadwal otomatis, tidak P11 | F03/F04/P09, B06 |
| T14 | Fakultas review slot stale | approve M14 | transaksi gagal tanpa ACC parsial, UI reload/recovery | B06, M20 |
| T15 | Reviewer minta revisi | pemohon ubah field yang diminta | versi lama tersimpan, route sesuai tahap, alasan publik terlihat | D03/L03/F03/P10, B07 |
| T16 | Surat ditolak Ditmawa | pemohon cek detail | CLOSED, tidak bisa submit gedung, alasan dan CTA pengajuan baru | P09, B03 |
| T17 | Booking ditolak LOGAS | pemohon cek detail | booking REJECTED, ACC surat historis tetap, tidak reserve | P09, B05 |
| T18 | Konflik 5 event, opsi terbatas | optimizer dijalankan | output feasible/partial/no-solution, tidak ada auto-ACC, fixed tidak dipindah | L11/F11/M32, B08 |
| T19 | Event tidak fleksibel | optimizer mencoba alternatif | tidak mengubah waktu/room yang terkunci, unallocated bila perlu | §16 |
| T20 | Solver timeout/failed | job berakhir | bedakan UNKNOWN dan INFEASIBLE, manual alternative tersedia | L11/F11/M33 |
| T21 | Offer valid | pemohon accept material room/time change | data valid dipertahankan, ACC aktif reset default, kembali reviewer yang tepat | P12/P13, B08 |
| T22 | Offer stale/expired | pemohon accept | tidak overwrite, M20, reload alternatif, data lama utuh | P12/P13 |
| T23 | Recovery lintas fakultas/jenis | apply target valid | approval route baru, unit lama tidak dapat melihat versi baru, surat review ulang | P13, §17 |
| T24 | Offer ditolak/no solution | pemohon tolak/lihat kosong | request tidak otomatis rejected, pilihan bantuan/ubah preferensi | P12/M29 |
| T25 | Slot pending ada | admin tambah blokir | warning, save bila no fixed overlap, pending conflict berubah | L04/F04/M15 |
| T26 | Ada booking confirmed | admin tambah blokir/external overlap | server menolak, tidak ada overwrite | M15/M24 |
| T27 | Booking eksternal sah | input/edit/hapus | kalender update, audit, tidak membuat surat ACC palsu | L04/F04/M24/M17 |
| T28 | Pengajuan belum confirmed | pemohon cancel | CLOSED, demand berhenti, riwayat tetap | P09/M21 |
| T29 | Booking confirmed | pemohon minta cancel | slot tetap terkunci sampai admin approve; deny tetap confirmed | P09/L03/F03/M22 |
| T30 | Guest tahu nama/event orang lain | lookup lalu coba akses/mutasi | hanya status minimal bila policy, token wajib untuk detail dan tindakan | P07/P08/M05, B11 |
| T31 | Dua nama/event identik | lookup | tidak menampilkan daftar PII, minta kode akses | P08 |
| T32 | Token salah/expired/revoked | buka detail/download | generic/401, tidak ada cache privat atau file bocor | P09/P14/M05 |
| T33 | Guest kehilangan kode dan prosedur aktif | admin reissue setelah verifikasi sah | token lama dicabut, token baru sekali tampil, audit tanpa secret | M38, B11 |
| T34 | Admin salah role | akses direct route dan API mutation | 403, tidak ada CRUD/approval lintas scope | A04/X01, §2 |
| T35 | Super Admin login | coba ACC atau booking | tidak ada tombol dan API menolak | S01–S07 |
| T36 | LOGAS punya izin create | tambah gedung/room, publish | katalog muncul setelah lengkap, scope assigned, owner tepat | L05–L09, B01 |
| T37 | Fakultas A mengelola fasilitas | buat/ubah ruang fakultas B | UI tidak menawarkan, API menolak | F05–F09 |
| T38 | Ruang punya booking aktif | nonaktif/ubah kapasitas invalid | dependensi muncul, mutasi ditolak tanpa menghapus booking | M17/M31 |
| T39 | Admin terakhir unit aktif | nonaktif/cabut assignment | warning dan gagal sampai pengganti sah | S02–S04 |
| T40 | Super Admin buat akun | aktivasi token sekali pakai | login role tepat; token reuse gagal | S02/M26/A02/A04 |
| T41 | Form dirty | klik back/sidebar/mobile drawer | dialog M23, tetap atau keluar tanpa mengirim | P05/P10/master |
| T42 | File terlalu besar/salah tipe | upload | error per file; required submit tertahan; valid file bisa dipreview | M25/M01 |
| T43 | Session habis / role scope dicabut | navigasi/detail/mutasi | guard, cache dibersihkan, tidak ada stale approval | A01/X01/M20 |
| T44 | Network error/timeout submit | retry | pesan jujur, idempotency, cek outcome, tidak duplicate | §7/P05/M03 |
| T45 | Admin filter dan buka detail | kembali setelah keputusan | filter/pagination dipertahankan, badge count update | D02/L02/F02 |
| T46 | Desktop/mobile + keyboard | seluruh dialog, navbar/sidebar, wizard | focus order/trap/restore, status bukan warna saja, tidak horizontal overflow | §19 |
| T47 | Audit perubahan | buka timeline/audit | versi, actor, timestamp, alasan sesuai scope; tidak ada secret | S06/M37/P09 |
| T48 | Dua slot bersebelahan | 08–10 dan 10–12 tanpa buffer | keduanya feasible; dengan buffer sesuai policy ditolak | BR01 |
| T49 | Booking telah lewat waktu | buka P09 dan riwayat | label waktu berakhir, tidak klaim serah terima fisik | B10 |
| T50 | Data optimizer/counter/availability tidak tersedia | buka halaman terkait | loading/error/unknown, tidak menampilkan hasil palsu atau 0 seolah data valid | §7/§16 |
| T51 | Approval atau booking belum sah | buka bukti | surat/booking yang belum tersedia tidak dibuat palsu, dokumen historis berlabel | P14 |
| T52 | Pending pra-submit Ditmawa | LOGAS lihat conflict group | agregat saja, tidak bisa offer personal/lihat surat sebelum submit gedung | L10/L11, BR08 |
| T53 | Pengelola approve satu request | pending lain dengan slot sama | pending lain conflict, bukan auto-reject atau auto-cancel surat | B05/B06 |
| T54 | User belum memverifikasi akses | mencoba link revisi/submit gedung | guard, tidak ada dokumen/action sebelum token | P10/P11/P13 |
| T55 | Admin tidak punya assignment | akses dashboard | pesan onboarding/hubungi super; khusus create building bisa onboarding | A04/L01/F01 |
| T56 | Perubahan konfigurasi | save policy yang merusak booking confirmed | preview impact dan reject/schedule untuk permohonan baru | S05/M31 |
| T57 | Katalog kosong | buka P01/P02/P04 | empty spesifik, tidak ada dummy room/slot available | P01–P04 |
| T58 | Dua reviewer memutus versi sama | salah satunya lebih dulu | reviewer kedua M20, tidak menimpa keputusan | D03/L03/F03 |
| T59 | Guest submit perubahan material | room/waktu target tidak sesuai kapasitas atau policy | invalid, versi lama tetap, field error | P13/M19 |
| T60 | LOGAS/Fakultas melihat booking terkonfirmasi | klik edit di kalender | tidak ada edit langsung/drag-drop; pembatalan melalui keputusan | L04/F04/M16 |

### 20.1 Uji halaman minimum (smoke checklist)

Untuk setiap ID route pada §6: (1) buka dari entry yang tercantum; (2) reload/deep link sesuai auth; (3) back/breadcrumb dan highlight nav benar; (4) loading/empty/error/403/404 yang berlaku; (5) aksi utama membuka modal/route yang benar; (6) sukses dan gagal sesuai spesifikasi; (7) mobile dan keyboard; (8) response data tidak melampaui scope. Untuk setiap modal §14: buka dari pemicu, validasi field, batal tanpa mutasi, keyboard/close, in-flight disabled, success/error, state setelah tutup. Route dinamis diuji ID valid, tidak ada, nonaktif, dan lintas scope.

## 21. Rencana implementasi frontend dan Definition of Done

### 21.1 Prioritas dan pembagian milestone

| Milestone | Deliverable | Dependensi / kriteria selesai |
|---|---|---|
| 1 Fondasi | Shell publik/admin, design components, route guards, mock API, auth, role routing | A01–A04, X01–X03, navigation semua role; schema status disepakati. |
| 2 Master & katalog | S02–S05/S07, L/F05–09, P01–P04, kalender dasar | Seed unit/assignment, gedung/room/policy aktif; filter dan scope tervalidasi. |
| 3 Core umum | P05–P11/P14, D01–D06, L01–L04/L12 | B02–B05, surat ACC bukan booking, submit kedua reuse data, atomic confirm. |
| 4 Core fakultas | F01–F04/F12, shared components | B06 satu jalur, approval+booking atomik; no P11. |
| 5 Konflik/recovery | L/F10–11, P12–P13, M18–M20/M29/M32/M33 | B08, rule-based, optimizer job, no solution, re-review material. |
| 6 Hardening | B07/B09–B12, audit S06, P15/P16, semua error/accessibility, smoke dan E2E | Cancel, blocks/external, revision, privacy, audit, T01–T60 dan regresi. |

Semua milestone adalah urutan kerja usulan, bukan estimasi waktu. Pengembangan dapat paralel setelah kontrak status/permissions disepakati. Core P0 tidak dianggap selesai bila hanya mock UI tanpa state/API behavior yang sesuai. P1: email receipt/notification, ekspor CSV ringkasan, realtime refresh, dashboard statistik operasional tambahan; bukan dependensi P0. P2: integrasi resmi dan fitur luar MVP di §1.3.

### 21.2 Struktur frontend usulan

```text
src/
  app/
    (public)/              # P01–P16, PublicLayout
    admin/
      login/ aktivasi/     # A01–A02
      profil/              # A03, role-aware shell
      ditmawa/             # D01–D06
      logas/               # L01–L12
      fakultas/            # F01–F12
      super/               # S01–S07
    403/                   # X01
    not-found.tsx          # X02
    error.tsx              # X03
  components/
    ui/ layout/ forms/ calendar/ status/ dialogs/
  features/
    auth/ public-catalog/ applications/ tracking/ approvals/
    facilities/ scheduling/ conflicts/ recovery/ administration/ audit/
  lib/
    api/ query-keys/ permissions/ validators/ date-time/ error-mapping/
  types/                   # shared DTO/status enums (generated if possible)
  mocks/                   # synthetic fixtures, no real PII
  tests/                   # unit, integration, e2e
```

Route tree rinci mengikuti §6, bukan folder tunggal berisi nama berjarak spasi pada pseudocode di atas. Gunakan shared page templates untuk L/F dengan capability flags, jangan menggandakan semua logic permission; role/stage tetap server-driven. Gunakan TypeScript strict, schema runtime validation, lint/format, accessibility checks dan test IDs stabil. Library UI/query/validation dipilih tim sesuai stack; tidak memaksakan vendor di PRD.

### 21.3 Definition of Done

- Semua P0 route memiliki desain desktop/mobile, state umum, akses dan navigasi; tidak ada menu mati.
- Role-based UI dan API authorization sesuai matriks, termasuk direct URL, file access dan scope unit/gedung.
- Umum: surat ACC → submit gedung oleh pemohon → konfirmasi; fakultas: satu tahap. Status surat dan booking terpisah dan benar.
- Konflik pending/confirmed, fixed occupancy, optimizer feasible/no solution, application recovery dan re-review berjalan tanpa auto-ACC.
- Revisi, pembatalan, blokir, external schedule, master data, assignment, audit dan error concurrency memenuhi acceptance criteria.
- Tidak ada data sensitif dalam lookup publik/log/cache; bukti dan mutasi memerlukan otorisasi. Demo diberi label simulasi.
- Semua tes P0 lulus pada dataset sintetis, bug blocker/high severity ditutup, review UI/UX dan backend sign-off. Belum ada klaim bahwa hasil pengujian implementasi atau dampak nyata tercapai sebelum benar-benar dijalankan.

## 22. Keputusan terbuka dan risiko yang harus divalidasi

| ID | Pertanyaan / risiko | Default PRD / mitigasi | Dampak jika berubah |
|---|---|---|---|
| O01 | Apakah LOGAS dan ASUS satu istilah organisasi atau petugas berbeda? Apakah per gedung ada pembagian petugas resmi? | Satu role LOGAS/ASUS dengan building assignment, label mengikuti istilah owner. | Ubah label/permission, bukan seluruh flow. |
| O02 | Apakah LOGAS dapat menolak booking setelah ACC Ditmawa dan siapa final signer? | LOGAS memeriksa dan mengonfirmasi operasional; reject/revisi diusulkan. | Sesuaikan tindakan M13/M09/M10 dan state. |
| O03 | Apakah surat ACC berupa file unggahan admin, hasil sistem lain, atau tanda tangan resmi? | Simpan bukti ACC sesuai policy; jangan membuat tanda tangan resmi palsu. | Dokumen M08/P11/P14 dan integrasi. |
| O04 | Perubahan room/tanggal: surat baru, revisi, paraf atau ACC tetap sah? | Review ulang default; simpan data/dokumen yang valid. | Rules B07/B08/§17. |
| O05 | Fasilitas fakultas dapat dipinjam lintas fakultas atau terbatas? | Policy room configurable, owner tujuan menentukan route. | Filter P02/P05 dan kandidat optimizer. |
| O06 | Dokumen wajib, kategori pemohon, jam, batas durasi/lead time, buffer dan prioritas yang berlaku? | Configurable; nilai default hanya untuk demo. Tidak mengarang kebijakan kampus. | Form, constraint, tests. |
| O07 | Apakah nama+event boleh membuka status minimal tanpa verifikasi? | Status minimal saja, kode privat untuk detail; siap ubah menjadi token-first. | P07/P08 dan API tracking. |
| O08 | Cara verifikasi pemohon kehilangan kode, retensi file, kontak resmi dan delivery token? | Verifikasi eksternal oleh petugas sesuai prosedur resmi; M38 aktif hanya setelah policy siap. | P06/M06/M38, privacy policy. |
| O09 | Apakah kalender fakultas juga harus mencatat jadwal kuliah/internal/maintenance dari luar? | Manual block/external, tanpa integrasi produksi. | Validitas availability dan workload pengelola. |
| O10 | Apakah booking boleh multi-room, lintas hari, recurring, atau sewa seluruh gedung dan ruang di dalamnya? | Satu resource fisik, satu interval dalam hari yang sama; tanpa resource overlapping. | Data model, optimizer, wizard, kalender. |
| O11 | Apakah kegiatan tertentu memerlukan approval pimpinan setelah LOGAS, atau persetujuan pembina in-app? | Tidak ada role tambahan MVP; dokumen pendukung/offline tetap dipenuhi. | Jika wajib, tambah stage terkonfigurasi setelah validasi, bukan bypass. |
| O12 | Apakah cancellation confirmed dan deadline pengajuan/offer punya SOP tertentu? | Permintaan cancel confirmed menunggu pengelola; expiry offer usulan 24 jam. | M21/M22, state dan policy. |
| O13 | Apakah pending pra-submit boleh dilihat LOGAS secara anonim? | Count agregat untuk early conflict, dokumen tetap tertutup sebelum submit. | Ketersediaan, permission, conflict UI. |
| O14 | Apakah kampus mengizinkan otomatisasi pencatatan booking di AlurRuang? | Database simulasi tunggal, kalender otomatis saat konfirmasi; tanpa menulis LOGAS nyata. | Integrasi produksi setelah izin. |

**Catatan sumber:** dokumen ini disusun berdasarkan alur dan klarifikasi yang sudah disampaikan dalam percakapan, terutama surat umum → Ditmawa → submit gedung LOGAS/ASUS, fakultas mengelola surat dan jadwal sendiri, dan LOGAS mengelola master fasilitas umum. Transkrip wawancara lama tidak tersedia untuk pembacaan ulang di sesi penyusunan ini; PRD tidak mengklaim SOP yang belum dikonfirmasi. Scope satu room, token privat, persetujuan fakultas atomik, external schedule, pembatalan, expiry dan izin admin merupakan keputusan desain usulan.

## 23. Cross-check dokumen (dua kali)

### 23.1 Pass 1 — kelengkapan coverage

Pemeriksaan pertama mencocokkan scope, daftar route pada sitemap, spesifikasi halaman, registry modal, role/navigation dan proses bisnis. Setiap halaman harus mempunyai ID unik, route/entry dan perilaku yang dideskripsikan. Setiap modal yang direferensikan harus didefinisikan dan memiliki pemicu. Semua role wajib memiliki akses serta batasan operasional. Hasil verifikasi otomatis dan catatan perbaikan dicatat di bawah setelah pengecekan aktual.

### 23.2 Pass 2 — konsistensi alur dan keamanan

Pemeriksaan kedua menelusuri jalur umum, fakultas, revisi, konflik, recovery, kalender, cancel dan otorisasi; membandingkan state transition dengan halaman/CTA, permission dan API contract. Pemeriksaan ini adalah review dokumen, bukan eksekusi frontend yang belum dibuat. Hasil dan keterbatasan dicatat setelah pengecekan aktual.

### 23.3 Hasil pemeriksaan aktual dokumen

| Pemeriksaan | Hasil | Bukti / perbaikan |
|---|---|---|
| Pass 1 — inventaris halaman | LULUS | 60 ID halaman pada sitemap = 60 spesifikasi unik: publik 16, auth 4, sistem 3, Ditmawa 6, LOGAS 12, Fakultas 12, Super Admin 7. Mode create/edit berbagi spesifikasi yang sama. |
| Pass 1 — modal, proses dan QA | LULUS | 38 modal unik dengan referensi di luar registry; 12 proses bisnis, 60 skenario QA, tidak ada referensi ID halaman/modal/proses yang tidak didefinisikan. Struktur kolom tabel Markdown konsisten. |
| Pass 2 — lifecycle | LULUS setelah revisi | Ditelusuri 9 kelompok alur: submit umum, submit gedung, fakultas, revisi, konflik/recovery, kalender, pembatalan, tracking guest, ownership/audit. Mempertegas guard `PENDING_REVIEW` di B03 dan perlindungan versi lama ketika recovery gagal di P13. |
| Pass 2 — kontrak mutasi dan scope | LULUS | 8 endpoint mutasi kunci direferensikan; pemisahan role, larangan ACC oleh Super Admin, larangan submit tahap kedua fakultas dan larangan auto-ACC tercantum. Menambahkan M38 untuk kehilangan akses, menyamakan P13 agar dokumen wajib lengkap sebelum apply, dan memperjelas onboarding LOGAS tanpa assignment bila berizin membuat gedung. |

Metode: pemeriksaan struktur dokumen menggunakan skrip pencocokan ID/heading, jumlah spesifikasi dan referensi, kemudian pemeriksaan jejak alur melalui state, halaman, modal dan kontrak API serta review semantik. Ini bukan bukti bahwa frontend/backend telah diimplementasikan, bahwa semua edge case dunia nyata telah diketahui, atau bahwa SOP kampus sudah disahkan. Semua pertanyaan §22 harus dituntaskan sesuai kebutuhan produksi; T01–T60 baru dieksekusi pada aplikasi setelah implementasi.

---

**End of PRD — AlurRuang Frontend v1.0.**
