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

    # Background workers
    run_engine: bool = True          # risk engine + batch lifecycle + stats refresh
    run_simulator: bool = True       # moves the demo trekkers; turn off when real devices send data
    engine_interval_s: float = 10
    simulator_interval_s: float = 5
    # Risk thresholds
    overdue_buffer_min: int = 30     # grace period after a checkpoint's expected time
    signal_lost_min: int = 30        # no GPS ping for this long -> signal lost
    off_route_warn_m: int = 300
    off_route_alert_m: int = 800


@lru_cache
def get_settings() -> Settings:
    return Settings()
