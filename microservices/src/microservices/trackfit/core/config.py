from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


# microservices/.env
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    TRACKFIT_DATABASE_URL: str

    C2_AUTHORIZATION_URL: str = "http://backend:8000/licensing/authorize/tracking"

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"

    ENVIRONMENT: str = "development"

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        extra="ignore",
    )


settings = Settings()