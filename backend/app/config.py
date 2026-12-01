"""Application settings, read from environment variables / backend/.env (prefix TG_)."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_prefix="TG_", extra="ignore")

    pg_dsn: str = "host=localhost dbname=trailguard user=trailguard_app password=trailguard_app_dev"
    pg_readonly_dsn: str = ("host=localhost dbname=trailguard user=trailguard_readonly "
                            "password=trailguard_readonly_dev")
    mongo_uri: str = "mongodb://localhost:27017"
    mongo_db: str = "trailguard"
    jwt_secret: str = "dev-only-change-me"
    jwt_hours: int = 12
    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
