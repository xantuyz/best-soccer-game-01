# PENDAR: Jalur Ketiga — Best Soccer Game

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/xantuyz/best-soccer-game-01/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/xantuyz/best-soccer-game-01/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

PENDAR: Jalur Ketiga — sepak bola 5v5 di Stadion Anyam malam hari, Bara Jingga melawan Arus Biru. Mekanik inti: perintah lari pemain ketiga (E) + garis bidik umpan (krem terbuka / merah koral bisa dipotong), tembakan isi-tenaga yang meninggi, stamina, tekel berdiri, kiper reaktif (reaksi 0,18 dtk), pertandingan 90 detik (tampil 00:00–03:00) + golden goal 20 detik.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Lalu buka `out/game/index.html` di browser. Game berupa file statis biasa (tanpa fetch, Worker, eval, atau cookie).

## Screenshots

- `screenshots/01-cover.jpg` — cover 1–1, garis bidik merah + chevron
- `screenshots/02-shot.jpg` — tembakan 1–1
- `screenshots/03-goal.jpg` — gol 2–1, banner GOL!
- `screenshots/04-fulltime.jpg` — full-time 2–1, SELESAI MENANG

## Entry

Dibangun untuk bounty [Best Soccer Game](https://make.fun/bounty/best-soccer-game-20261207-1600) di make.fun. `main.ts` (Node 22, standard library only) menyalin `game/` dan `screenshots/` ke output dan menulis `dossier.json` dengan library make.fun yang di-vendor di `vendor/`.
