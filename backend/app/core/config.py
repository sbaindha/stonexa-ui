"""Environment-backed API settings with safe production defaults."""
import os


def _csv_env(name: str, default: str) -> list[str]:
    return [value.strip() for value in os.getenv(name, default).split(",") if value.strip()]


class Settings:
    environment: str = os.getenv("ENVIRONMENT", "development").strip().lower()
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://stonexa:stonexa@localhost:5432/stonexa",
    ).strip()
    redis_url: str = os.getenv("REDIS_URL", "redis://localhost:6379/0").strip()
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-this-secret-key").strip()
    access_token_expire_minutes: int = max(1, int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")))
    refresh_token_expire_days: int = max(1, int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "14")))
    cors_origins: list[str] = _csv_env(
        "CORS_ORIGINS", "http://localhost:5173,http://localhost:4173"
    )

    def validate(self) -> None:
        if not self.database_url:
            raise RuntimeError("DATABASE_URL must not be empty")
        if self.environment in {"production", "prod"}:
            if self.secret_key == "dev-only-change-this-secret-key" or len(self.secret_key) < 32:
                raise RuntimeError("Set a unique SECRET_KEY of at least 32 characters in production")
            if not self.cors_origins:
                raise RuntimeError("Set explicit CORS_ORIGINS in production")


settings = Settings()
settings.validate()
