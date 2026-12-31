"""Database configuration: PostgreSQL for local development and production."""

import os
from pathlib import Path
from urllib.parse import urlparse


LOCAL_DB_HOSTS = {'', 'localhost', '127.0.0.1', '::1'}


def _configure_postgres_tls(config: dict) -> None:
    host = (config.get('HOST') or '').strip('[]').lower()
    if host in LOCAL_DB_HOSTS:
        return

    options = config.setdefault('OPTIONS', {})
    options['sslmode'] = 'verify-full'
    root_cert = os.environ.get('DB_SSLROOTCERT', '').strip()
    if root_cert:
        options['sslrootcert'] = root_cert


def _use_sqlite() -> bool:
    value = os.environ.get('USE_SQLITE', '').strip().lower()
    return value in ('1', 'true', 'yes', 'on')


def get_databases(base_dir: Path) -> dict:
    conn_max_age = int(os.environ.get('DB_CONN_MAX_AGE', '60'))
    database_url = os.environ.get('DATABASE_URL', '').strip()

    if database_url:
        import dj_database_url

        config = dj_database_url.config(
            default=database_url,
            conn_max_age=conn_max_age,
            conn_health_checks=True,
        )
        if 'postgresql' in config.get('ENGINE', ''):
            options = config.setdefault('OPTIONS', {})
            options.setdefault('connect_timeout', 10)
            if not config.get('HOST'):
                config['HOST'] = urlparse(database_url).hostname
            _configure_postgres_tls(config)
        return {'default': config}

    if _use_sqlite():
        return {
            'default': {
                'ENGINE': 'django.db.backends.sqlite3',
                'NAME': base_dir / 'db.sqlite3',
            }
        }

    config = {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('DB_NAME', 'farmgate'),
        'USER': os.environ.get('DB_USER', 'farmgate'),
        'PASSWORD': os.environ.get('DB_PASSWORD', 'farmgate'),
        'HOST': os.environ.get('DB_HOST', 'localhost'),
        'PORT': os.environ.get('DB_PORT', '5432'),
        'CONN_MAX_AGE': conn_max_age,
        'CONN_HEALTH_CHECKS': True,
        'OPTIONS': {'connect_timeout': 10},
    }
    _configure_postgres_tls(config)
    return {'default': config}
