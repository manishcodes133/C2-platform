import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi import HTTPException
from pydantic import ValidationError
from app.core.offline_maps import OfflineMapConfig, read_config, save_config


class OfflineMapsTests(unittest.TestCase):
    def test_validation(self):
        with self.assertRaises(ValidationError):
            OfflineMapConfig(arcgis_enabled=True)
        self.assertTrue(OfflineMapConfig(arcgis_enabled=True, arcgis_api_key='browser-test-key').arcgis_enabled)
        for value in ['http://maps.local/{z}/{x}/{y}.png', 'https://user:pass@maps.local/{z}/{x}/{y}.png', 'https://maps.local/tiles.png', '//maps.local/{z}/{x}/{y}.png']:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                OfflineMapConfig(enabled=True, url=value)
        with self.assertRaises(ValidationError):
            OfflineMapConfig(min_zoom=15, max_zoom=10)
        with self.assertRaises(ValidationError):
            OfflineMapConfig(attribution='<script>')

    def test_persistence_and_stale_write(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {'C2_AUTH_CONFIG_DIR': directory}):
            self.assertFalse(read_config().enabled)
            config = OfflineMapConfig(enabled=True, url='https://maps.local/{z}/{x}/{y}.png', tms=True)
            saved = save_config(config)
            self.assertEqual(read_config(), saved)
            self.assertTrue(saved.tms)
            with self.assertRaises(HTTPException) as error:
                save_config(config)
            self.assertEqual(error.exception.status_code, 409)
