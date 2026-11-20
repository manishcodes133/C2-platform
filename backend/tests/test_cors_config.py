import os
import unittest
from unittest.mock import patch

from app.config import Settings


class CorsConfigurationTests(unittest.TestCase):
    def setUp(self):
        environment = {
            key: value
            for key, value in os.environ.items()
            if key not in {"CORS_ORIGINS", "BACKEND_CORS_ORIGINS"}
        }
        self.environment = patch.dict(os.environ, environment, clear=True)
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def test_backend_origins_override_unset_legacy_default(self):
        origins = ["https://ashish:3443"]
        config = Settings(_env_file=None, BACKEND_CORS_ORIGINS=origins)
        self.assertEqual(config.BACKEND_CORS_ORIGINS, origins)

    def test_explicit_legacy_origins_remain_supported(self):
        config = Settings(
            _env_file=None,
            CORS_ORIGINS="https://legacy.example",
            BACKEND_CORS_ORIGINS=["https://backend.example"],
        )
        self.assertEqual(config.BACKEND_CORS_ORIGINS, ["https://legacy.example"])

    def test_default_origins_remain_local(self):
        config = Settings(_env_file=None)
        self.assertEqual(
            config.BACKEND_CORS_ORIGINS,
            ["http://localhost:3000", "http://127.0.0.1:3000"],
        )
