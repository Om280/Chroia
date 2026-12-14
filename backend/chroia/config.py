from functools import cached_property
from pathlib import Path
from typing import Literal, NamedTuple

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent


class AppKeys(NamedTuple):
    """The Pinterest app's id and secret. Always replaced as a pair, so no reader can see half a change."""
    client_id: str
    client_secret: SecretStr


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CHROIA_", env_file=ROOT / ".env", extra="ignore",
                                      populate_by_name=True)

    env: Literal["development", "production"] = "development"
    data_dir: Path = BACKEND / "data"
    database_url: SecretStr | None = None  # Postgres, for hosting; unset keeps everything in data_dir
    frontend_url: str = "http://localhost:5173"
    frontend_dist: Path = ROOT / "frontend" / "dist"
    allowed_hosts: str = "localhost,127.0.0.1,[::1]"
    secret_key: SecretStr | None = None

    pinterest_mode: Literal["auto", "live", "sample", "off"] = "auto"
    pinterest_client_id: str | None = None
    pinterest_client_secret: SecretStr | None = None
    pinterest_redirect_uri: str = "http://localhost:8787/api/pinterest/callback"
    pinterest_secret_boards: bool = False
    sample_dir: Path = BACKEND / "sample_inspiration"

    anthropic_api_key: SecretStr | None = Field(None, validation_alias="ANTHROPIC_API_KEY")
    llm_model: str = "claude-haiku-5-5"

    _saved_keys: AppKeys | None = None  # private, so it cannot be set from the environment

    @field_validator("secret_key", "database_url", "pinterest_client_id", "pinterest_client_secret", "anthropic_api_key", mode="before")
    @classmethod
    def _blank_is_unset(cls, value):
        return value if not isinstance(value, str) or value.strip() else None

    @property
    def production(self) -> bool:
        return self.env == "production"

    @cached_property
    def hosts(self) -> set[str]:
        return {h.strip().lower() for h in self.allowed_hosts.split(",") if h.strip()}

    @property
    def llm_available(self) -> bool:
        return self.anthropic_api_key is not None

    def use_saved_keys(self, keys: AppKeys | None) -> None:
        """Keys entered in the app. They take effect at once, unless the environment has its own."""
        self._saved_keys = keys

    @property
    def _env_keys(self) -> AppKeys | None:
        if self.pinterest_client_id and self.pinterest_client_secret:
            return AppKeys(self.pinterest_client_id, self.pinterest_client_secret)
        return None

    @property
    def pinterest_setup(self) -> Literal["needed", "saved"] | None:
        """Whether keys can be entered in the app, or already were. None when the installation decides."""
        if self.production or self.pinterest_mode != "auto" or self._env_keys:
            return None
        return "saved" if self._saved_keys else "needed"

    @property
    def pinterest_keys(self) -> AppKeys | None:
        """The only place to read the app keys from."""
        return self._env_keys or (self._saved_keys if self.pinterest_setup else None)

    @property
    def pinterest(self) -> tuple[Literal["live", "sample", "unavailable"], str | None]:
        """Effective mode and, when it is not live, the reason shown to the user."""
        if self.pinterest_mode == "off":
            return "unavailable", "Pinterest is turned off on this installation."
        configured = self.pinterest_keys is not None
        sample = self.pinterest_mode == "sample" or (
            self.pinterest_mode == "auto" and not configured and not self.production)
        if sample:
            return "sample", "Showing bundled sample boards for development. No Pinterest account is connected."
        if not configured:
            return "unavailable", "Pinterest is not configured on this installation."
        if self.production and not self.secret_key:
            return "unavailable", "Pinterest is disabled because the server has no encryption key configured."
        return "live", None
