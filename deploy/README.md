> **Cảnh báo bảo mật:** Compose ở đây chỉ dành cho development. NGINX HTTP nằm trong profile `dev-http`, bind cố định vào loopback; profile không hoạt động nếu không được bật rõ ràng. `deploy/up.sh` chỉ nhận `DEPLOYMENT_MODE=development` và từ chối production. Không có cấu hình TLS production trong base Compose. DB/Redis/worker không publish port; AI worker không có egress mặc định. Ứng dụng không dùng MariaDB root. Xem [NETWORK-SECURITY.md](NETWORK-SECURITY.md) trước khi triển khai; không coi stack này là production-ready.

> **Compose Moodle:** NGINX mount chỉ `public/` read-only; PHP-FPM và cron mount
> `deploy/moodle/config.docker.php` thay cho `config.php` trong container và dùng
> cùng biến môi trường. Cấu hình chạy tay trên host không bị thay đổi. Đây là
> cấu hình development-only, cần kiểm thử Docker thực tế trước khi sử dụng;
> WebSocket/Redis của plugin Moodle chưa được bật trong Compose. Tham chiếu
> `NETWORK-SECURITY.md` để biết giới hạn hiện tại và các kiểm tra còn thiếu.

# Triển khai — NGINX + Docker Compose

Hạ tầng **development-only** cho đồ án: khi chọn `dev-http`, NGINX phục vụ ba giao diện qua các port host 5176 / 8085 / 8001, bind loopback. Không có cấu hình TLS production đầy đủ trong repository; không public trực tiếp stack này.

## CPU/RAM budget — configured ceilings, not measured results

The base development Compose now gives every service an explicit runtime cgroup ceiling. The configured defaults sum to **13.5 GiB RAM** and **9.0 CPU quota units** across eight services (including the opt-in NGINX and both Moodle containers); the RAM ceiling is below the proposal's aggregate `<26 GB` budget. `nginx` is limited to 256 MiB / 0.5 CPU and uses one worker instead of spawning one worker per host CPU. MariaDB is 4 GiB / 2 CPUs; each Redis is 512 MiB / 0.5 CPU with `maxmemory 384mb` and `noeviction`; Spring backend is 2.5 GiB / 1.5 CPU; integrated AI worker is 3 GiB / 2 CPUs; Moodle PHP-FPM is 2 GiB / 1.5 CPU and cron 768 MiB / 0.5 CPU. The Moodle entries change Compose runtime limits only; no Moodle PHP source or UI files were edited.

`python3 deploy/tests/test_compose_resource_limits.py` checks the base Compose declarations, overlay behavior and aggregate RAM ceiling; `python3 deploy/tests/test_compose_resource_harness.py` checks the snapshot collector's parsing helpers. Compose service-level `mem_limit` / `cpus` are intended for Docker Compose runtime; verify the effective limits with the actual Docker Engine and Compose version before relying on them. The 9 CPU figure is an upper quota sum, not reserved host capacity or a host-sizing recommendation. Docker builds, the host, extra override files, and unrelated containers are outside this Compose budget. Redis `noeviction` intentionally returns write errors when maxmemory is reached rather than evicting sessions/queue data; alerting and failure behavior still need deployment testing.

These are **configured ceilings, not observed usage or thesis results**. No representative run has measured the current peak. Before asserting the proposal target was achieved, record host CPU/RAM, Docker/Compose and image versions, then collect per-container memory/CPU peaks under idle and representative concurrent load and compare the aggregate peak to the budget. A one-time `docker stats` snapshot is not a peak measurement.

### Supplied development-machine profile

The supplied machines and component details are:

| Machine | Reported configuration | Still to confirm |
|---|---|---|
| Dell Inspiron 15 3530 | Core i7-1355U, 32 GB RAM installed (upgraded from the listed 16 GB), 512 GB SSD, 15.6-inch FHD 120 Hz. | RAM type/speed, exact SSD model/interface, and discrete-GPU status. |
| Lenovo Legion 5 15IAH7H, MTM 82RB0047VN | 32 GB RAM; NVIDIA GeForce RTX 3060 Laptop GPU with 6 GB VRAM. User reports about 1.5 GB VRAM in use by the OS/desktop in the observed state. | Exact CPU SKU, SSD model/interface, and VRAM use under the intended workload. |

The earlier DDR4-3200 / DDR5-4800 and Gen 3 / Gen 4 sequential-speed figures are user-provided alternatives, but have not been mapped to either machine or verified against the installed modules/drives. The reported 1.5/6 GB VRAM use is a point-in-time observation, not a benchmark or a promise that 4.5 GB will remain free under application/model load.

Lenovo's PSREF for the Legion 5 15IAH7H lists discrete NVIDIA configurations, including RTX 3060/3070/3070 Ti variants ([Lenovo PSREF](https://psref.lenovo.com/syspool/Sys/PDF/datasheet/Lenovo_Legion_5_15IAH7H_datasheet_EN.pdf)); the user has confirmed RTX 3060 6 GB for MTM 82RB0047VN. This supersedes the earlier generic “no NVIDIA/VGA xanh” note for the Legion; the Dell's discrete-GPU status remains unconfirmed. The configured Compose RAM ceiling is 13.5 GiB (about 14.5 decimal GB), leaving nominal capacity for the host OS, IDE/browser and filesystem cache on a 32 GB-class machine; this is headroom from configuration, not measured free RAM. Dedicated GPU VRAM is a separate budget from Compose system-RAM limits.

The model name matters for CPU sizing: “12th/13th-generation i7” covers different core counts and power limits. The current **9 CPU quota units** are the sum of individual container maxima, not reserved cores and not a claim that a particular i7 can sustain the full quota under load. Record the exact CPU SKU and measure host/container CPU use before making a performance claim. RAM generation and SSD sequential read/write ratings do not change the cgroup limits; real application performance also depends on concurrent workload, IOPS and thermal/power limits.

Compose does not request a GPU. The AI worker connects to configured AI/LLM nodes; neither the iGPU nor any discrete NVIDIA GPU is automatically exposed for model inference, and local inference is not included in these resource totals. If local CPU/GPU inference is planned, budget its model/runtime as a separate workload and benchmark it before adding it to this stack.

A read-only point-in-time inventory is available as `python3 deploy/tests/collect_compose_resources.py --project-name project-thesis-ntt --env-file deploy/.env --out <restricted-path>/compose-snapshot.json` (repeat `--compose-file` for overlays). It records configured caps, one Docker stats sample, host capacity, Docker version and Compose-file hashes; it does not start/stop containers, enforce a threshold, or replace a peak/load test. It has not been run for this change.

---

## Vì sao NGINX nằm ở `deploy/` chứ không trong project con

NGINX ở deployment layer để phục vụ các giao diện trình duyệt và proxy API tới backend; AI worker không được expose qua NGINX.

| Project | Vai trò | Cổng **host** | Cổng nội bộ |
|---|---|---|---|
| `qbank-console-vue3` | Console quản trị chính (Vue 3) | **5176 (loopback dev only)** | tĩnh |
| `fe_web_admin` | Giao diện quản trị cũ (Vue 3) | **8085 (loopback dev only)** | tĩnh |
| `be-web-qbank` | Backend Spring Boot 3 (JDK 21) | qua NGINX dev | 8080 |
| `be-server-ai` | Worker AI tích hợp (Spring Boot, JDK 17; tách khỏi demo `server-ai-worker`) | không publish | 8082 |
| `php_moodle_503` | Moodle 5.3 (PHP 8.3) | **8001** (loopback HTTP dev) | 9000 (FastCGI) |
| MariaDB | DB backend / AI / Moodle, qua credentials riêng | không publish | 3306 |
| Redis | Hai Redis riêng: backend auth/session và AI worker | không publish | 6379 |

## Bảng cổng

| URL | Nội dung |
|---|---|
| `http://qbank.local:5176` | QBank Console + API (cùng origin, không CORS) |
| `http://admin.local:8085` | fe_web_admin + API |
| `http://moodle.local:8001` | Moodle |

**CSDL/Redis không được publish ra host** trong base Compose. Việc debug trực tiếp chỉ nên làm trên máy cá nhân đáng tin cậy, bằng `docker-compose.debug.yml`; overlay này bind port vào loopback và tuyệt đối không dùng production.

**Cổng phải có trong URL.** Tên miền giả `*.local` đều trỏ về `127.0.0.1`, mà
trình duyệt gọi cổng 80 — nên phải chỉ định cổng rõ ràng. Đã có trang 404 hướng
dẫn khi gõ sai cổng (không còn im lặng như trước).

**Cổng nội bộ KHÔNG đổi** so với cấu hình cũ: Spring Boot vẫn `server.port: 8080`,
worker vẫn `8082`. Chỉ có cổng nhìn từ máy host thay đổi, nên **không phải sửa
`application.yaml`** và vẫn giữ được cách chạy tay để demo (xem mục cuối).

**Về cổng 8001 của Moodle** — đây là cổng **host của NGINX**, không phải cổng
FastCGI. Container `moodle_php` vẫn nghe FastCGI trên 9000 nội bộ (không publish).
Nếu publish thẳng FastCGI ra ngoài thì trình duyệt không hiểu gì: nó gửi HTTP
vào một cổng chờ gói tin nhị phân. Xem mục "Vì sao cần biết Moodle dùng FastCGI".

**Vì sao Moodle dùng host port 8001:** NGINX nhận HTTP trên port 80 bên trong
container rồi proxy FastCGI tới PHP-FPM port 9000 trên mạng Docker. Host port
8001 chỉ là HTTP loopback cho NGINX; FastCGI port 9000 không được publish ra
host. Như vậy không phụ thuộc host có PHP-FPM nào đang chiếm port 9000.

## CSDL và Redis

### Ba CSDL

| CSDL | Dùng bởi | Tạo bảng bởi |
|---|---|---|
| `ntt_university` | be-web-admin và AI worker tích hợp | Migration SQL; JPA `update` chỉ dành cho dev |
| `moodle_503` | Moodle | Moodle lúc cài đặt |
| `ntt_demo_llm` | Sandbox tùy chọn cho demo worker độc lập | Không dùng cho luồng QBank tích hợp |

`mysql-init/01-create-databases.sql` tạo các database khi volume mới khởi tạo.
Trong Compose tích hợp, cả backend và worker đều dùng `MARIADB_DBS` để nhìn thấy
cùng các task và revision. `ntt_demo_llm` chỉ là sandbox tùy chọn cho module
`server-ai-worker/`; worker tích hợp không đọc/ghi database demo đó. Không tự
chuyển hoặc gộp dữ liệu giữa hai schema. Trước khi đổi tên schema trên hệ thống
có dữ liệu, sao lưu, kiểm kê, áp migrations/grants và kiểm thử trên staging.
Tên database tùy chỉnh phải được provision trước; init script chỉ tạo các tên
mặc định đã khai báo.

### Redis — hai instance, credential tách biệt

Base Compose chạy `redis` chỉ cho backend và `ai_redis` chỉ cho AI worker. Đây là hai process, volume, password và mạng riêng; **không dựa vào logical DB number như ranh giới bảo mật**. Backend Redis giữ session/auth/cache; AI Redis chỉ giữ queue/cache AI. Cả hai yêu cầu password ngẫu nhiên khác nhau, được truyền qua `REDIS_PASSWORD` và `AI_REDIS_PASSWORD`. Base Compose không publish port Redis.

Backend và worker giao tiếp HTTP qua mạng `worker_api` internal. Worker không nối vào mạng Redis backend; nó cũng không có Internet egress mặc định. `docker-compose.ai-egress.yml` là overlay tùy chọn nhưng chỉ thêm bridge tổng quát, không giới hạn hostname/port — không bật nếu chưa có firewall/egress gateway được kiểm thử.

### Tài khoản MariaDB và phạm vi quyền

Không service ứng dụng nào dùng MariaDB `root`. Root chỉ có host `localhost` cho volume mới, và dùng nội bộ container để quản trị. Base Compose yêu cầu credential riêng: `BE_MARIADB_*`, `AI_MARIADB_*`, `MOODLE_DB_*`; tài khoản root không được truyền cho ứng dụng. `be-web-qbank/sql/2026-11-19-04-grants.sql` là mẫu least-privilege cho production DBA: backend DML trên schema; AI worker chỉ thao tác các bảng/cột task, issue type và suggestion. Người quản trị phải tạo users với secret thật trước khi áp GRANT.

`deploy/up.sh` là tiện ích development-only. Nó tạo tài khoản backend có quyền DDL giới hạn schema để local `JPA_DDL_AUTO=update` hoạt động, rồi áp allow-list cho worker trước khi khởi động worker. Không dùng grant bootstrap của dev trên production. Mặc định ứng dụng và Compose là `validate`; chỉ `docker-compose.dev.yml` bật `update` cho backend trong local disposable DB. Đừng đổi `JPA_DDL_AUTO`/`AI_JPA_DDL_AUTO` sang `update` trên dữ liệu thật.

**Volume MariaDB cũ cần DBA kiểm tra riêng:** `MARIADB_ROOT_HOST=localhost` chỉ tác động khi khởi tạo volume mới. Nó không thu hồi `root@'%'`, không đổi password và không xóa grants cũ trong volume tồn tại. Sao lưu, kiểm tra `SHOW GRANTS`, chuyển ứng dụng sang account riêng, kiểm thử staging rồi mới thay/thu hồi quyền cũ. Không tự chạy destructive migration.

### NGINX: cấu hình HTTP là dev-only

`nginx` nằm trong profile `dev-http`, không chạy nếu chưa chọn profile; khi chạy, các port HTTP chỉ bind `127.0.0.1`. `deploy/up.sh` chỉ cho phép `DEPLOYMENT_MODE=development` và từ chối production. Repo không cung cấp một cấu hình production đầy đủ cho ba vhost; cần cấu hình TLS, chứng chỉ hợp lệ, proxy headers tin cậy, firewall và kiểm thử riêng trước khi public. Không bật profile `dev-http` trên public interface.

---

## Vì sao cần biết Moodle dùng FastCGI

Đây là chỗ dễ hiểu sai nhất khi cấu hình cổng, nên giải thích riêng.

NGINX **không tự chạy PHP**. Nó nhận HTTP từ trình duyệt rồi chuyển cho
`php-fpm` qua giao thức **FastCGI** — một giao thức nhị phân, khác hoàn toàn
HTTP. Vì vậy:

- Cổng `9000` của container `moodle_php` là **FastCGI** → **không publish**.
  Nếu publish và mở `http://localhost:9000`, trình duyệt gửi HTTP vào một cổng
  đang chờ gói tin FastCGI: kết quả là treo, hoặc trả về ký tự nhị phân rác.
  **Không bao giờ vào được Moodle theo cách đó.**
- Cổng host cho Moodle là **`8001`** (`8001:80` trong compose), do NGINX nhận
  HTTP rồi tự chuyển sang FastCGI. Đường đi đúng:

```
trình duyệt --HTTP:8001--> nginx --FastCGI:9000--> moodle_php
```

Hai cổng nằm ở hai mạng khác nhau: cổng host `8001` (nginx publish) và cổng nội
bộ `9000` của mạng Docker (FastCGI). Container `moodle_php` không có `ports:`
nên từ máy host **không thể** chạm tới FastCGI 9000 — chỉ NGINX gọi được.

Kết quả: **Moodle chỉ có một cổng để truy cập là 8001**, và mọi request vẫn đi
qua NGINX.

---

## Chạy song song: Docker và chạy tay

Các port dưới đây là **development-only**. Khi `dev-http` profile được bật, NGINX bind loopback; các services dữ liệu vẫn không publish.

| Thành phần | Chạy tay (demo tính năng) | Docker Compose base |
|---|---|---|
| QBank Console | `npm run dev` → **5173** | **5176**, loopback HTTP |
| fe_web_admin | `npm run dev` → **5173** (Vite mặc định) | **8085**, loopback HTTP |
| Spring Boot | `./gradlew bootRun` → **8080** | không publish riêng |
| AI worker | `./gradlew bootRun` → **8082** | không publish riêng |
| Moodle | `php -S localhost:8000` → **8000** | **8001**, loopback HTTP |
| MariaDB / Redis | tùy cài đặt local | không publish; debug overlay riêng |

Chạy tay và Docker song song chỉ khi đã chọn port/config khác nhau. Không mở port nội bộ bằng cách sửa nhanh Compose trên môi trường public; dùng topology TLS riêng, firewall và kiểm tra proxy thay vì bỏ qua edge.

---


## Cấu trúc

```
deploy/
├── docker-compose.yml          # base development services + isolated networks
├── docker-compose.dev.yml      # opt-in local backend schema update
├── docker-compose.debug.yml    # loopback-only DB/Redis/worker port mappings
├── docker-compose.ai-egress.yml # opt-in general egress; not an egress firewall
├── .env.example                # mẫu biến môi trường (copy thành .env)
├── build-containers.sh         # ★ local-only lifecycle wrapper
├── up.sh                       # guarded local bootstrap and readiness checks
├── provision-db-users.sh       # local development account/grant bootstrap
├── hosts-setup.sh              # thêm qbank.local / admin.local / moodle.local
├── nginx/
│   ├── Dockerfile              # multi-stage: build 2 SPA rồi gói vào image NGINX
│   ├── nginx.conf              # cấu hình chung: log, gzip, rate-limit
│   ├── conf.d/
│   │   ├── 00-default.conf     # server mặc định + /healthz
│   │   ├── qbank.conf          # qbank.local
│   │   ├── admin.conf          # admin.local
│   │   └── moodle.conf         # moodle.local
│   └── snippets/
│       ├── proxy-common.conf   # header X-Forwarded-* dùng chung
│       └── security-headers.conf
├── backend/
│   ├── Dockerfile.be           # be-web-qbank (JDK 21)
│   └── Dockerfile.ai           # be-server-ai (JDK 17)
├── moodle/
│   └── Dockerfile              # PHP-FPM 8.3 + extension
└── mysql-init/
    └── 01-create-databases.sql # tạo 3 CSDL, chạy 1 lần khi volume trống
```

---

## Kiến trúc mạng

- Browser → NGINX `dev-http` profile (loopback only) → `be_web_admin` and `moodle_php`.
- `be_web_admin` uses `data` for backend Redis/MariaDB and `worker_api` for internal RPC to `ai_worker`.
- `ai_worker` uses `ai_data` for its separate AI Redis and MariaDB; it has no route to backend Redis.
- `moodle_php` and `moodle_cron` use `moodle_data` for MariaDB; neither can access Spring Redis.

- `nginx` is an explicit `dev-http` profile and publishes only to `127.0.0.1`; it is not a TLS edge or a production listener. `deploy/up.sh` is development-only and rejects `DEPLOYMENT_MODE=production`.
- Backend and AI worker share only the internal `worker_api` for RPC. The worker has its own internal `ai_data` network/Redis and a separate MariaDB identity. It cannot reach the backend Redis. Moodle uses `moodle_data` and has no Spring Redis access.
- The base Compose has no AI Internet egress and no published DB/Redis/worker ports. `docker-compose.ai-egress.yml` is opt-in but only adds general egress; it does not filter destinations. Use only behind a separately tested deny-by-default egress gateway/firewall.
- Do not treat this Compose stack as production. A real deployment needs reviewed TLS for every public vhost, certificate operations, trusted proxy/firewall topology, secrets management and database/Redis grants.

---

## Chạy lần đầu

### 1. Thêm tên miền giả

```bash
sudo bash deploy/hosts-setup.sh
```

Kiểm tra:

```bash
getent hosts qbank.local admin.local moodle.local
```

### 2. Tạo file biến môi trường

```bash
cp deploy/.env.example deploy/.env
```

Điền các giá trị **bắt buộc** trong `.env` (secret phải khác nhau; base Compose sẽ fail-fast nếu thiếu):

| Biến | Giá trị / cách tạo |
|---|---|
| `MARIADB_ROOT_PASSWORD` | Chỉ DBA/socket-local; `openssl rand -hex 32` |
| `BE_MARIADB_USERNAME` / `BE_MARIADB_PASSWORD` | DB user backend, riêng; password `openssl rand -hex 32` |
| `AI_MARIADB_USERNAME` / `AI_MARIADB_PASSWORD` | DB user AI worker, riêng; password `openssl rand -hex 32` |
| `MOODLE_DB_USER` / `MOODLE_DB_PASS` | DB user Moodle, riêng; password `openssl rand -hex 32` |
| `REDIS_PASSWORD` / `AI_REDIS_PASSWORD` | Hai Redis instance; hai secret khác nhau, mỗi secret `openssl rand -hex 32` |
| `JWT_SECRET` | `openssl rand -base64 48` |
| `TOTP_MASTER_KEY_V2` | `openssl rand -base64 32` |
| `AI_INTERNAL_TOKEN` | `openssl rand -hex 32` (256 bit ngẫu nhiên; tối thiểu 32 byte UTF-8) |
| `APP_SEED_DEFAULT_PASSWORD` | Chỉ cần khi bật `APP_SEED_ENABLED=true`; giữ false mặc định |

> **`TOTP_MASTER_KEY_V2` phải là Base64 của ĐÚNG 32 byte.** Nếu sai độ dài,
> ứng dụng không khởi động được và thông báo lỗi nằm sâu trong log.

### 3. Lấy UID/GID của thư mục Moodle

```bash
stat -c '%u %g' php_moodle_503/moodle-latest-503/moodle
```

Ghi hai số đó vào `MOODLE_UID` và `MOODLE_GID` trong `deploy/.env`.
Repo này hiện là `1001 1001` (đã đặt làm mặc định); máy Linux khác thường là
`1000 1000`.

> Bỏ qua bước này thì container chạy uid khác chủ sở hữu thư mục → **không ghi
> được cache theme** → Moodle mất CSS. Đây là lỗi phổ biến nhất khi chạy Moodle
> bằng Docker với bind mount.

### 4. Khởi động development stack

```bash
bash deploy/up.sh
```

This helper verifies `DEPLOYMENT_MODE=development`, checks Docker Compose, starts the internal DB/Redis services, provisions local-only DB accounts, applies the AI table/column allow-list, and then starts the `dev-http` loopback profile. Do not replace this with a production deployment command; the repository does not contain a full production TLS Compose stack. First build may take several minutes.

### 5. Kiểm tra

```bash
cd deploy
docker compose --profile dev-http -f docker-compose.yml -f docker-compose.dev.yml ps
```

Backend and AI worker readiness healthchecks should be healthy; NGINX and Moodle services should be running (they have no Compose healthcheck). The `dev-http` ports are reachable only from host loopback.

| URL | Nội dung |
|---|---|
| http://qbank.local:5176 | QBank Console |
| http://admin.local:8085 | fe_web_admin |
| http://moodle.local:8001 | Moodle |
| http://qbank.local:5176/api/... | Backend (cùng origin, không CORS) |

---

## Dùng `build-containers.sh` (cách gọn nhất)

Script gộp mọi thao tác thường ngày. Không cần nhớ `docker compose -f ...` dài dòng.

```bash
chmod +x deploy/build-containers.sh
cd deploy

./build-containers.sh up        # local-only: build/provision/start 8 services
./build-containers.sh ps        # xem trạng thái
./build-containers.sh logs      # log Spring Boot (be_web_admin)
./build-containers.sh down      # dừng, GIỮ dữ liệu
./build-containers.sh clean     # dừng và XOÁ dữ liệu DB + Redis
```

Lệnh phụ:

```bash
./build-containers.sh logs nginx        # log service khác
./build-containers.sh restart nginx      # khởi động lại 1 service
./build-containers.sh shell mariadb      # vào trong container
./build-containers.sh rebuild be_web_admin  # build lại sau khi sửa code Java
./build-containers.sh check              # kiểm tra cổng + CSDL + Redis
```

**Tám services** gồm NGINX, MariaDB, backend Redis, AI Redis, backend, AI worker, Moodle PHP-FPM và Moodle cron. `moodle_cron` chạy cùng image với `moodle_php` nhưng là process/container riêng; AI Redis cũng tách biệt để worker không chạm backend session/auth state.

**`clean` có xác nhận:** script hỏi gõ đúng chữ `xoa` mới xoá, vì `down -v`
không thể hoàn tác. Mã nguồn trong repo không bị ảnh hưởng.

## Moodle — phần cần lưu ý nhất

### Cấu hình Moodle trong Compose

1. `MOODLE_WWWROOT` trong `deploy/.env` phải là URL chính xác trên trình duyệt,
   ví dụ `http://moodle.local:8001`. Sử dụng đúng tên miền, không thay bằng
   `localhost`: cả ba cổng host đều chuyển tới cùng cổng NGINX và phân biệt
   ứng dụng theo hostname, không phải cổng host.
2. Config Docker dùng `MOODLE_DB_NAME`, `MOODLE_DB_USER`, `MOODLE_DB_PASS`.
   `deploy/up.sh` provisions a Moodle-only development account on a new/local DB;
   production DB users and grants must be provisioned independently by a DBA.
   Moodle must never use the MariaDB root account.
3. Moodledata là volume riêng; cron và web dùng cùng config và dữ liệu. Bản
   Moodle mới cần hoàn tất cài đặt theo Moodle. Import dữ liệu cũ phải backup
   và thực hiện theo hướng dẫn Moodle, không đổi `wwwroot` tùy tiện trên site
   đang sử dụng; thử di chuyển/restore trên bản sao trước.
4. Cấu hình Compose không sửa file `php_moodle_503/.../config.php` trên host.
   File đó vẫn đang được Git theo dõi: kiểm tra và thu hồi credential nếu có
   giá trị thật; không coi việc mount config mới là xóa secret khỏi Git/history.

### Phân quyền

```bash
# Container ghi vào đây (cache theme, tệp tạm)
sudo chown -R 1001:1001 php_moodle_503/moodle-latest-503/moodle/public/theme
```

Trong đó `1001` là `MOODLE_UID` đã đặt (lấy bằng `stat -c '%u %g'`). Nếu không đúng, Moodle báo:
*"Cannot write to theme cache directory"*.

### Sửa theme xong thì

```bash
docker compose -f deploy/docker-compose.yml exec moodle_php \
    php /var/www/moodle/admin/cli/purge_caches.php
```

Không cần rebuild image — mã nguồn được bind mount, không copy.

---

## Lệnh thường dùng (development only)

```bash
cd deploy
DC=(docker compose --profile dev-http -f docker-compose.yml -f docker-compose.dev.yml)

# Trạng thái và log
"${DC[@]}" ps
"${DC[@]}" logs -f nginx
"${DC[@]}" logs -f be_web_admin

# Khởi động lại NGINX sau khi sửa cấu hình
"${DC[@]}" restart nginx
"${DC[@]}" exec nginx nginx -t

# Build lại backend sau khi sửa Java
"${DC[@]}" up -d --build be_web_admin

# Dừng (giữ dữ liệu) hoặc xóa local test data
"${DC[@]}" down
"${DC[@]}" down -v
```

Base Compose exposes no DB/Redis ports. Do not add public port mappings for debugging; use the loopback-only debug overlay on a trusted machine.

---

## Những lỗi đã lường trước và cách tránh

Đây là phần đáng đọc nhất — toàn bộ đều đã được xử lý trong cấu hình, ghi lại
để hiểu **tại sao** cấu hình lại viết như vậy.

### 1. Readiness healthchecks are internal and dependency-aware

The integrated backend and AI worker include Spring Boot Actuator. Compose probes
`/api/actuator/health/readiness` inside each container and requires a JSON `UP`
response; readiness includes MariaDB and Redis. Health details are disabled, and
NGINX blocks `/api/actuator` at the edge. NGINX and Moodle do not define Compose
healthchecks, so they are only awaited as running services. These checks still
need Docker runtime verification; do not treat this configuration review as a
successful startup test.

### 2. WebSocket bị cắt sau 60 giây

`proxy_read_timeout` mặc định 60s có thể ngắt kết nối chat. Dev NGINX đặt timeout 3600s và tắt `proxy_buffering`; backend vẫn áp idle timeout, đồng thời gắn socket với thời điểm hết hạn ACCESS JWT và đóng kết nối ở mốc đó. Cần test lại trên Spring/NGINX thật trước khi rollout.

### 3. `X-Forwarded-For` và thế đánh đổi bảo mật

Spring vẫn bỏ qua forwarded-header processing mặc định. Riêng login limiter dùng `ClientIpResolver`: chỉ tin một IP literal trong `X-Real-IP` khi TCP peer khớp chính xác `APP_TRUSTED_PROXY_IPS`; NGINX dev ghi đè header bằng `$remote_addr`. Peer khác chỉ dùng `getRemoteAddr()`, và không đọc XFF tùy ý. Compose cấp NGINX IP tĩnh; nếu đổi subnet/proxy hoặc thêm CDN/LB, cập nhật topology, firewall và kiểm thử spoof IPv4/IPv6 trước khi tin IP đó. Xem [NETWORK-SECURITY.md](NETWORK-SECURITY.md); không chỉ bật Spring `native`.

### 4. `add_header` không cộng dồn

Trong NGINX, nếu một `location` con tự khai báo `add_header` thì **toàn bộ**
`add_header` của khối cha bị mất, không phải cộng thêm.

→ Các header bảo mật được gói trong `snippets/security-headers.conf` và
`include` lại ở từng nơi, không khai báo một lần ở `http{}` rồi tưởng là còn.

### 5. Cache `index.html` gây trắng trang

Nếu cache `index.html`, sau mỗi lần deploy người dùng vẫn chạy bản cũ trỏ tới
các file `assets/*.js` đã bị xoá → trắng trang, phải Ctrl+Shift+R.

→ `index.html` đặt `Cache-Control: no-store`; `assets/*` cache 1 năm
(`immutable`) vì Vite sinh tên file có hash nội dung.

### 6. Hai SPA dùng router khác nhau

- `qbank-console-vue3` → `createWebHashHistory()`: phần sau `#` không lên server.
- `fe_web_admin` → `createWebHistory()`: **cần** `try_files ... /index.html`.

→ Mỗi file `conf.d/` xử lý riêng. Dùng chung một mẫu thì một trong hai sẽ trắng
trang khi F5.

### 7. `moodle_cron` chạy bằng root

Image `php-fpm` chạy entrypoint bằng root rồi **tự drop** xuống `www-data`.
Nhưng `moodle_cron` override entrypoint sang `sh -c`, nên **không có bước drop**
→ `php cron.php` chạy bằng root → file cron tạo ra thuộc root → web (www-data)
không ghi/đọc được.

→ Đã thêm `user: www-data` cho service `moodle_cron`.

### 8. Trùng cổng host giữa nginx và backend

Đây là lỗi **chặn hoàn toàn** và rất dễ mắc khi vừa đổi cổng:

Yêu cầu là `8085` cho Spring Boot, nên ban đầu tôi publish `"8085:8080"` cho
`be_web_admin`. Nhưng `nginx` cũng cần `"8085:80"` để phục vụ `admin.local`.
**Hai container cùng giữ cổng host 8085** → Docker báo:

```
Bind for 0.0.0.0:8085 failed: port is already allocated
```

và **không khởi động được container nào**, kể cả nginx. Lỗi này xảy ra ngay
lúc `up`, không phải lúc chạy.

→ Đã bỏ `ports:` của `be_web_admin`. Backend chỉ truy cập qua NGINX (đúng mục
tiêu của đồ án), muốn gọi trực tiếp để debug thì mở cổng **khác** 8085.

### 9. `location` lồng nhau

Các `location` con (`= /api/mobile/chat/ws`, regex `^/api/.../auth`) nằm trong
`location /api/` là **cấu hình không hợp lệ** trong NGINX: khi đã khớp vào
location tiền tố, NGINX dừng tìm kiếm, các location con bên trong bị bỏ qua.

→ **Đã sửa**: cả 3 file dùng location phẳng. Xem ghi chú đầu `qbank.conf`.

---

## Kiểm thử cần chạy

Trước khi dùng local, chạy các kiểm tra cấu hình sau; chúng không thay thế build/test hoặc runtime smoke tests:

```bash
for script in deploy/up.sh deploy/provision-db-users.sh deploy/build-containers.sh; do bash -n "$script" || exit; done
cd deploy
docker compose --profile dev-http -f docker-compose.yml -f docker-compose.dev.yml config --quiet
```

Sau đó build/start bằng `bash deploy/up.sh`, kiểm tra `docker compose --profile dev-http -f docker-compose.yml -f docker-compose.dev.yml ps`, `nginx -t` bên trong container và smoke-test login/refresh/chat. Java/JUnit, MariaDB grants, Redis isolation, egress denial và TLS cần kiểm tra riêng; source config không chứng minh runtime an toàn.

`deploy/tests/ci_moodle_compose_smoke.sh` is destructive and remains gated to a disposable GitHub Actions runner. Its Moodle path now imports one synthetic four-option question through Moodle's real `qformat_xml` pipeline and checks the persisted question/answer rows. The fixture and static wiring test are not a runtime pass; do not run this script against a developer or production Docker engine.

## Ranh giới production

**Không bật `dev-http` trên interface public và không chỉnh nhanh port mapping để đưa stack này ra Internet.** `deploy/up.sh` và `build-containers.sh up` là development-only; `up.sh` từ chối `DEPLOYMENT_MODE` khác `development`. Base Compose không có TLS, không cấu hình production cho cả ba vhost và không phải production deployment. Dùng một topology TLS riêng đã review, provision DB accounts/migrations bằng DBA, giới hạn egress worker qua firewall/gateway, và nghiệm thu trên staging. Xem [NETWORK-SECURITY.md](NETWORK-SECURITY.md) — mẫu TLS hiện tại chỉ minh họa một vhost QBank, chưa phải Compose production hoàn chỉnh.

---

## Một số quyết định kiến trúc

| Quyết định | Ý nghĩa và giới hạn |
|---|---|
| NGINX `dev-http` profile | HTTP loopback-only cho local; không terminate TLS hoặc xác thực thay backend |
| Spring backend và worker | Không publish port mặc định; RPC qua mạng Docker `worker_api` internal |
| DB credentials | User riêng cho backend, worker, Moodle; worker chỉ có bảng/cột cần thiết sau khi grant đã được áp dụng |
| Redis | Backend auth/session và AI worker dùng hai instance/password/network riêng; Redis ACL theo command/key chưa cấu hình, nên không gộp instance |
| Hibernate | `validate` mặc định; chỉ local dev overlay bật `update` cho backend trên DB bỏ đi |
| AI egress | Tắt trong base; tùy chọn overlay chỉ thêm bridge tổng quát, không phải allowlist/firewall |
