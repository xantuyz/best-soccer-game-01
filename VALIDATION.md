# VALIDATION — PENDAR: Jalur Ketiga (best-soccer-game-01)

Tanggal: 7 Des 2026. Game: sepak bola 5v5, Bara Jingga vs Arus Biru, Stadion Anyam.
Semua uji di Chrome 158 headless (puppeteer-core, SwiftShader) + Node 24.

## Play-test interaktif (`node playtest.mjs`) — 19/19 LOLOS

Enter mulai; jam berjalan; K tembakan isi daya tercatat (shots=1); J umpan
tercatat + diterima rekan (passes=2, passesOk=2); Q ganti pemain; WASD gerak;
P pause (jam beku, bola beku) + P lanjut; R restart dari pause; M mute;
seri 90:00 → golden goal → SERI; Enter restart dari hasil; kalah → KALAH;
R restart dari hasil; tanpa page error / request eksternal.

## main.ts — deterministik

`MAKEFUN_OUTPUT_DIR=out1 node main.ts` dan `out2` → `diff -r` 0 beda.
dossier.json 595.787 byte (≤1,5 MiB), sha256
`1ae5bbbbfeac6227dbe68c10e025a3964f75336e54c492dcaf11d00ef2ccf96b`,
teks dossier 73.976 karakter (cap 163.840), 4 gambar, cover index 0.
Total source (game/ + main.ts) 81.807 byte (≤81.920).
`grep -r "http" game/` → 0 kemunculan. Tanpa fetch/Worker/eval/cookie.

## Screenshot (1280×720, ≤256 KiB, `node shots.mjs`, seed 17)

| File | Byte | Isi terverifikasi |
|---|---|---|
| 01-cover.jpg | 101.501 | 1–1, 02:14, carrier (730,410) bidik pelari (910,310), garis bidik merah + chevron, bek menekan, kedua gawang, label "PANCING · UMPAN · TEMBUS" |
| 02-shot.jpg | 99.391 | 1–1, 02:17, bola (1177,356) z=20 di garis gawang + jejak/bayangan, penembak berlingkar, kiper di gawang |
| 03-goal.jpg | 102.750 | 2–1, celebrate, bola (1184,365) z=21 di jaring, banner GOL!, tribun merayakan |
| 04-fulltime.jpg | 85.684 | 2–1, 03:00, SELESAI, MENANG, statistik nyata (tembakan tepat sasaran 1, umpan 1/1 100%, rangkaian operan 1), Main Lagi, lapangan + kedua gawang |

Cover pada lebar 384px: skor 1–1, jam 02:14, BARA/ARUS terbaca; bola +
jalur serangan (garis bidik merah) jelas; kedua gawang terlihat.

## Bug yang ditemukan & diperbaiki pada validasi ini

1. **Aksi tepi hilang di frame lambat** (`boot.js`): beberapa fixed-step per
   frame menimpa `actions`, Enter/J/P bisa hilang. Perbaiki: gabungkan aksi
   semua langkah dalam satu frame.
2. **Game membeku di fase celebrate/restart** (`boot.js`): loop frame tidak
   menjalankan langkah saat fase itu. Perbaiki: satu while untuk semua fase.
3. **Bola menggelinding saat pause** (`boot.js`): `simulateBallFlight` jalan
   terus saat pause sampai bola keluar + restart. Perbaiki: bekukan dunia saat
   `paused`/`title`/`over`; pause kini bisa dari `restart`/`celebrate` dan
   kembali ke fase asal.
4. **Umpan tak pernah diterima** (`teams.js`/`ball.js`): saat bola lepas,
   semua pemain pulang ke posisi awal, bukan mengejar bola; penerima umpan
   440 tidak bisa menangkap bola dari depan (kecepatan relatif >260).
   Perbaiki: pemain terdekat mengejar bola (titik potong bila lambat, dari
   belakang bila cepat); penerima umpan lari searah bola (target bergerak
   bola+v·0,5) dan mulai berlari saat umpan ditendang (`passTx/passTy`).
5. **Scene tembakan/gol gagal** (`scenes.js`): bek kini mengejar bola saat
   umpan melayang dan men-tackle pelari saat isi tembakan; tembakan dari jauh
   diselamatkan kiper. Perbaiki scene saja (bukan game): giring ke
   (1050,220) menjauhi bek, tembak ke tiang jauh atas (1176,355) — terbang
   0,14 dtk, lebih cepat dari reaksi kiper 0,18 dtk.

## Deviasi dari studi

- 02-shot jam 02:17 (target 02:18) dan 03-goal 02:17 (target 02:19): rangkaian
  tembakan lebih cepat 1–2 detik tampilan karena giring evasif lebih pendek.
- 02-shot: kiper TIDAK tampak menyelam — terbang bola 0,14 dtk < jeda reaksi
  kiper 0,18 dtk, jadi menyelam sebelum gol secara fisik mustahil. Bola,
  jejak, bayangan, penembak, gawang, skor/jam tetap terlihat.
- Tembakan skrip dilepas dari ~(1111,274) ke (1176,355) (bukan ~(995,320) ke
  tiang jauh bawah): geometri itu satu-satunya yang lolos dari bek penekan
  sekaligus lebih cepat dari reaksi kiper.
