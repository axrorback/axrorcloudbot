"""Settings. Every deployment value comes from the environment, see .env.example."""

from datetime import timedelta
from urllib.parse import quote

from config import env

APP_ENV = env.choice("APP_ENV", "production", ("development", "test", "production"))
IS_PRODUCTION = APP_ENV == "production"
DEBUG = False  # tracebacks go to the log, never to a client

SECRET_KEY = env.secret("DJANGO_SECRET_KEY")
JWT_SECRET_KEY = env.secret("JWT_SECRET_KEY")
if SECRET_KEY and JWT_SECRET_KEY == SECRET_KEY:
    env.problem("JWT_SECRET_KEY must differ from DJANGO_SECRET_KEY")

# The service is only reachable through nginx on the internal network, which
# already decides which public host names are served.
ALLOWED_HOSTS = ["*"]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "corsheaders",
    "rest_framework",
    "drf_spectacular",
    "accounts",
    "profiles",
    "events",
]

MIDDLEWARE = [
    "common.middleware.RequestContextMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
APPEND_SLASH = False

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": env.text("POSTGRES_HOST"),
        "PORT": env.integer("POSTGRES_PORT", 5432),
        "NAME": env.text("POSTGRES_DB"),
        "USER": env.text("IDENTITY_DB_USER"),
        "PASSWORD": env.text("IDENTITY_DB_PASSWORD"),
        "OPTIONS": {
            "pool": {"min_size": 1, "max_size": env.integer("DB_MAX_CONNS", 10), "timeout": 10}
        },
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

_redis_password = env.text("REDIS_PASSWORD", "" if not IS_PRODUCTION else None)
_redis_auth = f":{quote(_redis_password, safe='')}@" if _redis_password else ""
REDIS_URL = (
    f"redis://{_redis_auth}{env.text('REDIS_HOST')}:{env.integer('REDIS_PORT', 6379)}"
    f"/{env.integer('REDIS_DB', 0, minimum=0)}"
)
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
        "KEY_PREFIX": "identity",
        "OPTIONS": {"socket_timeout": 2, "socket_connect_timeout": 2},
    }
}

AUTH_USER_MODEL = "accounts.User"
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Tokens and sessions -----------------------------------------------------
JWT_ISSUER = "identity"
JWT_AUDIENCE = "platform"
JWT_ACCESS_TTL = timedelta(seconds=env.integer("JWT_ACCESS_TTL_SECONDS", 600, minimum=60))
SESSION_LIFETIME = {
    "miniapp": timedelta(days=env.integer("MINIAPP_SESSION_DAYS", 30)),
    "admin": timedelta(hours=env.integer("ADMIN_SESSION_HOURS", 12)),
}
REFRESH_REUSE_GRACE = timedelta(seconds=30)
REFRESH_COOKIE_PATH = "/identity/v1/auth/"
REFRESH_COOKIE_SECURE = IS_PRODUCTION

# --- Telegram ----------------------------------------------------------------
TELEGRAM_BOT_TOKEN = env.text("TELEGRAM_BOT_TOKEN")
TELEGRAM_INIT_DATA_MAX_AGE = env.integer("TELEGRAM_INIT_DATA_MAX_AGE_SECONDS", 86400, minimum=60)
TELEGRAM_WIDGET_MAX_AGE = 600

# --- Service-to-service ------------------------------------------------------
INTERNAL_TOKENS = {
    "platform": env.secret("INTERNAL_TOKEN_PLATFORM"),
    "bot": env.secret("INTERNAL_TOKEN_BOT"),
}
if INTERNAL_TOKENS["bot"] and INTERNAL_TOKENS["bot"] == INTERNAL_TOKENS["platform"]:
    env.problem("INTERNAL_TOKEN_BOT and INTERNAL_TOKEN_PLATFORM must differ")

# --- Browser security --------------------------------------------------------
CORS_ALLOWED_ORIGINS = env.csv("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = ["authorization", "content-type", "x-requested-with", "x-request-id"]
CSRF_TRUSTED_ORIGINS = env.csv("CSRF_TRUSTED_ORIGINS")
if not CSRF_TRUSTED_ORIGINS:
    env.problem("CSRF_TRUSTED_ORIGINS is required")
if IS_PRODUCTION:
    for _origin in [*CSRF_TRUSTED_ORIGINS, *CORS_ALLOWED_ORIGINS]:
        if not _origin.startswith("https://"):
            env.problem(f"origin {_origin} must use https in production")

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "no-referrer"
X_FRAME_OPTIONS = "DENY"
DATA_UPLOAD_MAX_MEMORY_SIZE = 256 * 1024

LANGUAGE_CODE = "en"
TIME_ZONE = "UTC"
USE_TZ = True

# --- API ---------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["accounts.authentication.AccessTokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_THROTTLE_CLASSES": ["common.throttling.ClientThrottle"],
    "DEFAULT_THROTTLE_RATES": {"client": "240/min", "auth": "30/min"},
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
    "DEFAULT_PAGINATION_CLASS": "common.pagination.Pagination",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "common.errors.exception_handler",
}
SPECTACULAR_SETTINGS = {
    "TITLE": "Identity API",
    "DESCRIPTION": "Users, roles, sessions and Telegram authentication.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "RoleEnum": "accounts.models.Role",
        "AccountStatusEnum": "accounts.models.Status",
        "LanguageEnum": "profiles.models.Language",
    },
}

# --- Logging -----------------------------------------------------------------
LOG_LEVEL = env.choice("LOG_LEVEL", "info", ("debug", "info", "warning", "error")).upper()
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "common.logs.JsonFormatter"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "json"},
        "events": {"class": "common.logs.SystemEventHandler", "level": "ERROR"},
    },
    "root": {"handlers": ["console", "events"], "level": LOG_LEVEL},
    "loggers": {
        "django.db.backends": {"level": "INFO"},
        "django.request": {"level": "ERROR"},
    },
}

env.check()
