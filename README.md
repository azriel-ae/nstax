# NSTAX

NSTAX aplikasi untuk mengecek data transaksi

## Menjalankan

```bash
npm ci --legacy-peer-deps   
npm run dev   
```

## Deploy dengan Docker

Prasyarat server: Docker. Aplikasi 100% statis di sisi browser (parsing berjalan di browser), tanpa database dan tanpa environment variable wajib.

```bash
docker build -t nstax:latest .                                   
docker run -d --name nstax --restart unless-stopped -p 3000:3000 nstax:latest  
docker logs -f nstax                                            
docker stop nstax && docker start nstax                         
```

- Port container: **3000** (env `PORT`, default 3000). Ganti port host: `-p 8080:3000`.
- Update setelah source berubah: `docker build -t nstax:latest . && docker rm -f nstax && docker run -d --name nstax --restart unless-stopped -p 3000:3000 nstax:latest`.
- Reverse proxy cukup meneruskan semua path ke port 3000 (server sudah fallback SPA ke `index.html`).
- Font Inter dimuat dari Google Fonts oleh browser pengguna; bila tidak ada internet, tampilan memakai font sistem.
- Detail dan verifikasi: lihat `docs/DOCKER.md`.

