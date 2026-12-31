# FarmGate Mango

FarmGate Mango is a farm-to-customer marketplace for mango products. Customers can browse products, create orders, and manage their profiles. Farmers can publish products and manage incoming orders. The application is split into a React frontend and a Django REST API backend.

## Project Structure

```text
farmgate_mango project/
|-- farmgate_backend/
|   `-- farmgate_backend/       Django project, apps, migrations, and backend scripts
|-- farmgate_frontend/
|   `-- farmgate_frontend/      React application built with Vite
`-- README.md
```

## Technology

- Frontend: React, Vite, React Router, Axios
- Backend: Python, Django, Django REST Framework, Simple JWT
- Database: PostgreSQL (SQLite can be selected for local-only testing)
- Shared cache and throttling: Redis (optional locally; recommended for multi-worker deployments)
- Production WSGI server: Gunicorn

## Requirements

- Python 3.10 or later
- Node.js and npm (use a current LTS release compatible with the installed Vite version)
- Docker Desktop for the bundled PostgreSQL and Redis services, or an available PostgreSQL instance

## Local Development

Run the backend and frontend in separate terminals.

### 1. Start PostgreSQL and Redis

From the backend project directory:

```powershell
cd farmgate_backend/farmgate_backend
docker compose up -d
```

On macOS/Linux, use the same `docker compose up -d` command from that directory.

### 2. Configure and run the backend

The backend reads environment settings from `farmgate_backend/farmgate_backend/.env`. The setup scripts create it from `.env.example` if it does not exist.

Windows PowerShell:

```powershell
cd farmgate_backend/farmgate_backend
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\setup_venv.ps1
.\run_dev.ps1
```

macOS/Linux:

```bash
cd farmgate_backend/farmgate_backend
bash setup_venv.sh
bash run_dev.sh
```

The API will be available at `http://localhost:8000`. The development database settings expect PostgreSQL on `localhost:5432`, as provided by Docker Compose. To use SQLite for local testing instead, set `USE_SQLITE=True` in the backend `.env`, activate the backend virtual environment, then run:

```powershell
python manage.py migrate
```

On Windows, activate with `.\venv\Scripts\Activate.ps1`; on macOS/Linux, use `source venv/bin/activate`.

### 3. Configure and run the frontend

In a second terminal:

```powershell
cd farmgate_frontend/farmgate_frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

On macOS/Linux:

```bash
cd farmgate_frontend/farmgate_frontend
npm install
cp .env.example .env.local
npm run dev
```

The frontend is served at `http://localhost:5173`. Its `.env.local` file should set `VITE_API_URL=http://localhost:8000/api`. Set `VITE_GOOGLE_CLIENT_ID` if Google sign-in is being used. Restart Vite after changing environment variables.

## Configuration

Backend configuration is documented by the comments in `farmgate_backend/farmgate_backend/.env.example`. Common settings include:

- `SECRET_KEY`: Django secret; replace the example value outside local development.
- `DEBUG`: set to `False` in production.
- `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`: configure for the deployment domains.
- `DATABASE_URL` or `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`: PostgreSQL connection.
- Remote PostgreSQL connections require TLS with certificate and hostname verification (`sslmode=verify-full`); set `DB_SSLROOTCERT` to your provider's CA bundle when needed. Local loopback PostgreSQL and explicitly selected SQLite remain suitable for development.
- `REDIS_URL`: shared Redis connection; recommended when running multiple backend workers.
- `GOOGLE_OAUTH_CLIENT_ID`: OAuth client identifier used by the backend.
- `THROTTLE_ANON`, `THROTTLE_USER`, `THROTTLE_AUTH`: API request rate limits.
- `OTP_FALLBACK_TO_RESPONSE`: development-only option; do not enable outside local development.

Frontend settings are prefixed with `VITE_` and are bundled into the browser application. Never place passwords, private API keys, or other secrets in frontend environment variables.
The public farmer directory intentionally omits email addresses and phone numbers. Farmer OTPs and registration passwords are hashed in storage, and OTP requests fail closed if delivery is unavailable. Public catalog data cannot be made secret by encrypting it while still serving it publicly; deploy behind HTTPS and use provider-managed encryption for database storage and backups.
Browser authentication uses HttpOnly, Secure-in-production JWT cookies with CSRF protection; configure the frontend origin in both `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`. Login/register responses do not return bearer tokens to JavaScript. Apply migrations after deployment so refresh-token rotation and logout revocation tables are available.

## API Overview

All API routes use the `/api/` prefix. Authentication uses JWT access tokens.

| Area | Routes |
| --- | --- |
| Authentication | `/api/auth/register/`, `/api/auth/login/`, `/api/auth/google/`, `/api/auth/profile/`, `/api/auth/farmers/`, `/api/auth/farmers/<id>/`, `/api/auth/farmers/<id>/delivery/?pincode=<six-digit-PIN>` |
| Farmer registration | `/api/auth/farmer/send-otp/`, `/api/auth/farmer/verify-otp/` |
| Products | `/api/products/`, `/api/products/<id>/`, `/api/products/my/`, `/api/products/<id>/review/`, `/api/products/<id>/restock-alert/` |
| Orders | `/api/orders/place/`, `/api/orders/my/`, `/api/orders/farmer/`, `/api/orders/<id>/` |
| Django admin | `/admin/` |

The catalog supports fresh mangoes and mango pickles. Existing listings remain fresh mangoes after migration; fresh listings use a mango variety, while pickles are listed by jar or pack. Farmers can include ingredients, net quantity, storage, and best-before information in the pickle description.
Product listing supports optional `product_type` (`fresh_mango` or `mango_pickle`), `category` (fresh-mango variety), and `farmer` query parameters. Browser clients authenticate with HttpOnly cookies and send the CSRF token on state-changing requests.
The public farmer directory is paginated (12 results by default, maximum 48); each public farmer store is available at `/api/auth/farmers/<id>/` without exposing email or phone.
Product listing also supports `search` and `sort` query parameters. Supported sort values are `newest`, `price_asc`, `price_desc`, and `rating`.
The product catalog is paginated at 24 results per page (maximum 48 with `page_size`) and returns `count`, `next`, `previous`, and `results`; list results omit review bodies to keep responses small.
Customers can cancel orders while they are `pending` or `confirmed`; cancellation automatically restores the reserved product stock. Farmers can update fulfillment statuses in valid sequence.
Checkout currently supports Cash on Delivery only. Farmers configure up to 100 serviceable PIN codes, a per-order delivery fee, and estimated delivery time in their profile. Customers must check their PIN before ordering; checkout rejects unconfigured or unsupported PINs, and the delivery fee and estimate are saved with the order. Digital payment options and the previously advertised first-order offer are not enabled.
Product pages support additional gallery photos and optional review photos. Reviews require a delivered order; verified-purchase labels reflect that check. Restock email alerts require a customer email address and configured backend email delivery (`EMAIL_HOST`).

## Tests and Quality Checks

Run backend checks from `farmgate_backend/farmgate_backend` after activating the virtual environment:

```powershell
python manage.py check
python manage.py test
```

On Windows, activate with `.\venv\Scripts\Activate.ps1`; on macOS/Linux, use `source venv/bin/activate`.

Run frontend lint and production build from `farmgate_frontend/farmgate_frontend`:

```bash
npm run lint
npm run build
```

## Production and Capacity Testing

Do not use Django's development server in production. The backend includes `gunicorn.conf.py`; a typical Linux deployment command is:

```bash
gunicorn -c gunicorn.conf.py farmgate_backend.wsgi:application
```

Set `DEBUG=False`, a unique secret key, production database and Redis URLs, host/origin allowlists, and worker/thread settings for the deployment. Remote PostgreSQL connections enforce TLS certificate and hostname verification; provide the database provider's CA bundle through `DB_SSLROOTCERT` when required. Tune Gunicorn worker counts against the instance's CPU, memory, and database connection limits; a worker setting alone cannot guarantee a user capacity or response time.
Use Redis for shared throttling across multiple backend workers/instances, and configure the database connection limit for the combined worker/thread count. Validate capacity using the isolated staging procedure in [the load-testing guide](farmgate_backend/farmgate_backend/LOAD_TESTING.md); 1000 simultaneous requests cannot be guaranteed by application code alone.

For a repeatable 500-virtual-user staging test, follow [the backend load-testing guide](farmgate_backend/farmgate_backend/LOAD_TESTING.md). Use a production-like staging environment and evaluate latency percentiles, errors, CPU/memory, database connections, and Redis. The development setup and unit tests do not certify a sub-second response time or 500-user production capacity.

## Useful Links

- [Backend load-testing guide](farmgate_backend/farmgate_backend/LOAD_TESTING.md)
- [Backend environment template](farmgate_backend/farmgate_backend/.env.example)
- [Frontend environment template](farmgate_frontend/farmgate_frontend/.env.example)