# Backend load test

Run this against an isolated staging deployment that uses the same database,
instance size, and Gunicorn settings as production. Do not run it against the
development server or a production service receiving real traffic.

Install Locust from the backend directory:

```powershell
python -m pip install -r requirements-loadtest.txt
```

For staging only, set `THROTTLE_ANON` high enough that the IP-based API rate
limit does not dominate the test (for example, `100000/hour`), then restart the
backend. Keep normal rate limits enabled in production. Ensure `DATABASE_URL`
points to PostgreSQL and `REDIS_URL` points to shared Redis when testing a
multi-worker deployment.

Run 1000 virtual users, ramping up by 100 users per second for three minutes:

```powershell
locust -f locustfile.py --host https://YOUR-STAGING-HOST --headless -u 1000 -r 100 --run-time 3m --html farmgate-load-report.html
```

Review the report for `/api/products/`. A useful initial acceptance target is
zero failed requests and p95 response time below 1 second for the full run.
Also inspect host CPU/memory, database connections/CPU, and Redis metrics. The
1000 users here are active virtual users with a 1-3 second think time, not 1000
requests guaranteed to arrive in the exact same instant. Use a separate burst
test if the expected pattern is 1000 requests arriving at once. Do not claim
capacity based on virtual-user count alone.

Gunicorn worker and thread counts are controlled by `WEB_CONCURRENCY` and
`GUNICORN_THREADS` in `gunicorn.conf.py`; tune them against measured CPU,
memory, and database connection limits rather than setting them from user count
alone. Each worker thread may hold a database connection. For multiple backend
instances, use a shared Redis instance for consistent rate limiting and ensure
the sum of worker-thread connections stays below the database connection cap.