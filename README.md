# AutoParts Store

**Розробка бази даних та серверної частини інтернет-магазину автозапчастин**

Курсова робота з дисципліни «Бази даних» · КПІ ім. Ігоря Сікорського · 2 курс

Биченко Роман В'ячеславович · ІМ-54 · індивідуальна робота

REST API дає змогу знайти деталь, оформити замовлення, змінити його стан та переглянути продажі. Усі відповіді з даними мають формат JSON. Оплата навчальна, без банківських операцій. Сервер призначений для локальної демонстрації без авторизації.

[Схема та ER-діаграма](docs/schema.md) · [SQL і відповіді на три бізнес-питання](docs/queries.md) · [Тестування](docs/testing.md) · [Вивід перевірки](docs/test-results.txt)

## Швидкий запуск через Docker Compose

Потрібні Git, Docker з Linux-контейнерами та Compose v2 з підтримкою `--wait`. Відкрийте термінал у батьківській папці для проєкту. Якщо репозиторій уже завантажено, просто відкрийте його корінь.

```powershell
git clone https://github.com/RomanBychenko/auto-parts-coursework.git
Set-Location auto-parts-coursework
```

Усі наступні команди виконуються в корені репозиторію, де лежить `docker-compose.yml`. Для першого запуску згенеруйте окремий пароль контейнерів. У PowerShell виконайте

```powershell
if (-not (Test-Path .env)) {
    Set-Content -Path .env -Encoding ascii -Value ("COURSE_DB_PASSWORD=" + [guid]::NewGuid().ToString("N"))
}
```

У Bash після клонування та переходу `cd auto-parts-coursework` еквівалентна команда така

```bash
test -e .env || printf 'COURSE_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
```

Якщо `.env` вже є, у ньому має бути непорожнє значення `COURSE_DB_PASSWORD` з літер і цифр. Залишайте пароль незмінним для наявного тому. Для обох терміналів далі виконайте

```sh
docker compose up -d --build --wait
docker compose ps
docker compose --profile test run --rm --build test
```

Відкрийте [перевірку підключення](http://127.0.0.1:3000/health), [каталог](http://127.0.0.1:3000/products) та [продажі](http://127.0.0.1:3000/analytics/categories). Очікувана відповідь першого маршруту — `{"status":"ok","database":"connected"}`. Сума продажів на початкових даних — **8 350 грн**.

Compose запускає `db` і `app`. Після готовності PostgreSQL застосовуються міграції та завантажуються демонстраційні дані. Том `pgdata` зберігає робочі дані. Профіль `test` піднімає окремий `db-test` з тимчасовим сховищем і запускає перевірки в контейнері `test`. PostgreSQL доступний лише в мережі контейнерів. Якщо порт API зайнятий, задайте `APP_PORT=3001` у `.env` і використовуйте порт 3001.

Діагностика — `docker compose logs app db`. Зупинка зі збереженням робочого тому — `docker compose --profile test down`. Для повторного запуску достатньо `docker compose up -d --wait`.

## Локальний запуск без контейнерів

Стек — JavaScript (ES modules), Node.js 24.12+ у межах 24.x, npm, Express 5, PostgreSQL 17, Prisma ORM 7.10.1, адаптер pg, Node.js Test Runner. Версії залежностей зафіксовані у `package-lock.json`.

У VS Code відкрийте корінь проєкту, виберіть Terminal → New Terminal → PowerShell. Для нового локального встановлення потрібен PostgreSQL на 127.0.0.1, порт 5433, користувач postgres з правом створення БД. Залиште `.env` відсутнім для автоматичного налаштування.

```powershell
npm.cmd ci
npm.cmd run local
npm.cmd start
```

Під час першого запуску `local` введіть пароль PostgreSQL у прихованому запиті. Скрипт створить відсутні бази `auto_parts_coursework` і `auto_parts_coursework_test`, запише локальний `.env`, згенерує Prisma Client та запустить міграції, seed, тести з покриттям і шість HTTP-перевірок. За наявності `.env` цей файл зберігається, обидві локальні бази мають уже існувати. Docker і локальний PostgreSQL мають незалежні дані. Після Docker для локального режиму додайте до `.env` обидва локальні URL за прикладом або збережіть Docker-файл під назвою `.env.docker` та запустіть `local` без `.env`.

Для іншого порту створіть обидві БД самостійно, скопіюйте `.env.example` у `.env`, підставте облікові дані з URL-кодуванням спеціальних символів та порт, виконайте `npm.cmd run verify`, потім `npm.cmd start`. Назви БД і схеми `norm_final` фіксовані. Паролі залишаються локально. Для зупинки сервера натисніть Ctrl+C.

### Окремі команди після встановлення залежностей

| Команда в PowerShell | Результат |
|---|---|
| `npm.cmd run check` | Перевірка схеми, генерація Prisma Client і модульні тести |
| `npm.cmd run db:deploy`, потім `npm.cmd run db:seed` | Міграції та початкові дані робочої БД |
| `npm.cmd run db:setup:test` | Міграції та початкові дані тестової БД |
| `npm.cmd test` | Усі модульні й інтеграційні тести після підготовки БД |
| `npm.cmd run test:coverage` | Усі тести з вимірюванням покриття сервісів |
| `node --test test/integration/store.test.js` | Один файл інтеграційних тестів |
| `npm.cmd run verify` | Повторне розгортання на вказаних БД і повна перевірка |

## Як перевірити API

Поки сервер працює, відкрийте другий термінал PowerShell у корені проєкту. Запити нижче на початковому наборі даних дають два фільтри, створюють замовлення на 1 250 грн, а потім скасовують його. У БД залишиться історія скасування. Склад і дохід повернуться до початкових значень.

```powershell
$api = 'http://127.0.0.1:3000'
(Invoke-RestMethod "$api/products/search?q=filter").items
$body = '{"customerId":1,"items":[{"productId":1,"quantity":1},{"productId":3,"quantity":1}]}'
$order = Invoke-RestMethod "$api/orders" -Method Post -ContentType 'application/json' -Body $body
$order | Select-Object order_id, status, total
Invoke-RestMethod "$api/orders/$($order.order_id)/status" -Method Patch -ContentType 'application/json' -Body '{"status":"cancelled"}'
Invoke-RestMethod "$api/analytics/categories" | Format-Table
```

| Метод і шлях | Дія |
|---|---|
| GET `/` та `/health` | Список посилань та перевірка БД |
| GET `/products?category=2&minPrice=100&maxPrice=600&inStock=true&sort=price&direction=desc&page=1&limit=5` | Каталог із категорією й описом, сортування за price, name або sku у напрямку asc чи desc. До 100 рядків на сторінку |
| GET `/products/search?q=FL-001` | Пошук за частиною артикулу або назви без урахування регістру з тими самими фільтрами |
| POST `/orders` | 1–100 різних товарів, додатна ціла кількість. Типово `payNow=true` і `method="card"`. Доступні також cash і bank_transfer |
| GET `/orders/1` | Покупець, позиції, спроби оплати та історична сума |
| PATCH `/orders/6/status` | Поле `status` у JSON. Підставте ID із відповіді POST |
| DELETE `/products/8` | Деактивує товар. Для демонстрації без зміни каталогу використайте інтеграційний тест |
| GET `/analytics/categories?minRevenue=1000` | Виторг за категоріями від заданої суми |
| GET `/analytics/top-products` | Перші три ранги в категорії з урахуванням однакових результатів |
| GET `/analytics/customers` | Кількість продажів, сума й середній чек покупця |

Створення повертає 201, деактивація — 204. Некоректний запит дає 400, відсутній запис — 404, нестача товару або конфлікт стану — 409. Сума рахується на сервері за допомогою Decimal. Дані пошуку передаються як параметри, поля сортування вибираються з дозволеного списку.

## Як пов’язані замовлення, оплата і склад

| Стан або перехід | Оплата | Склад |
|---|---|---|
| Створення з `payNow=false` → pending | pending на всю суму | Перевірка без резервування |
| Створення з негайною оплатою або pending → confirmed | successful | Повторна перевірка для відкладеної оплати, списання один раз |
| pending → cancelled | Очікувана оплата стає cancelled | Без змін |
| confirmed → completed | Залишається successful | Без змін |
| confirmed → cancelled | Успішна оплата стає refunded | Повернення один раз |

Завершені та скасовані замовлення остаточні. Помилкові спроби оплати зберігаються як failed. API підтримує одну повну оплату за замовлення. Звіти окремо підсумовують усі успішні платежі, щоб коректно читати історію.

Сервіс зберігає замовлення, позиції й оплату в одній транзакції. Під час зміни стану він блокує рядок замовлення через `FOR UPDATE`, а для зміни запасів блокує товари за зростанням ID. Другий запит чекає і перевіряє вже оновлені дані. Якщо запис не вдається, транзакція відкочується. Приховані товари зберігаються в історії та звітах.

## Структура

| Шлях | Призначення |
|---|---|
| `prisma/` | Моделі, шість послідовних міграцій, seed.js і seed.sql |
| `src/app.js`, `src/server.js` | Маршрути, відповіді HTTP та запуск сервера |
| `src/services/` | Бізнес-правила, суми, переходи та транзакції |
| `src/repositories/` | Читання і запис через Prisma, параметризований SQL звітів |
| `src/db.js`, `src/database-url.js` | Підключення та захист від вибору іншої БД |
| `scripts/` | Локальне налаштування й перевірка доступності API |
| `test/unit/`, `test/integration/` | Модульні тести, PostgreSQL та HTTP |
| `docs/` | Схема, аналітика, результати тестів |
| `Dockerfile`, `docker-compose.yml`, `.github/workflows/verify.yml` | Контейнери й автоматична перевірка після push у main |

## Основа роботи

Проєкт продовжує [шість лабораторних робіт](https://github.com/RomanBychenko/db-intro-course) за [методичкою курсу](https://github.com/ZheniaTrochun/db-intro-course/blob/master/course-work/course_work.md). Збережено нормалізовану модель, чотири міграції лабораторної №6 і початкові дані. Для курсової додано індекси, стани оплати, API, перевірки та запуск через контейнери.
