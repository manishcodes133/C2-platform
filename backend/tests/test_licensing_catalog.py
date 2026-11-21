"""Keep issued page grants aligned with browser enforcement."""
from pathlib import Path
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.licensing.catalog import PAGE_FEATURES, LEGACY_RADAR_PAGES, RADAR_SCREEN_PAGES, permitted, validate_catalog


class LicenseCatalogTests(unittest.TestCase):
    def test_old_signed_aliases_remain_valid_but_are_not_issued(self):
        for page in LEGACY_RADAR_PAGES | RADAR_SCREEN_PAGES:
            self.assertNotIn(page, PAGE_FEATURES)
            validate_catalog({'features': ['radar', 'tracking', 'anti_drone'], 'pages': [page]})

    def test_frontend_and_provider_catalogs_match(self):
        source = (Path(__file__).resolve().parents[2] / 'frontend/src/licensing/pageGrants.ts').read_text()
        entries = dict(re.findall(r'"(/[^"]*)": "([^"]+)"', source))
        self.assertEqual(set(entries), set(PAGE_FEATURES))
        for page, feature in entries.items():
            self.assertEqual(feature, PAGE_FEATURES[page][0], page)

    def test_every_page_requires_feature_and_page_grants(self):
        for page, features in PAGE_FEATURES.items():
            for feature in features:
                with self.subTest(page=page, feature=feature):
                    self.assertTrue(permitted({'features': [feature], 'pages': [page]}, feature))
                    self.assertFalse(permitted({'features': [], 'pages': [page]}, feature))
                    self.assertFalse(permitted({'features': [feature], 'pages': []}, feature))
