# import os
# import tempfile
# import unittest
# from unittest.mock import patch
# from pydantic import ValidationError
# from app.core.asset_appearance import AssetAppearance, read_appearances, save_appearance


# class AppearanceTests(unittest.TestCase):
#     def test_rejects_unsafe_input(self):
#         for icon in ['https://example.com/icon.svg', 'data:image/svg+xml,<svg/>', 'data:image/png;base64,invalid']:
#             with self.subTest(icon=icon), self.assertRaises(ValidationError):
#                 AssetAppearance(icon=icon)
#         with self.assertRaises(ValidationError):
#             AssetAppearance(color='red; background:url(test)')

#     def test_independent_persistence_and_reset(self):
#         with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {'C2_AUTH_CONFIG_DIR':directory}):
#             save_appearance('one', AssetAppearance(color='#ff0000'))
#             save_appearance('two', AssetAppearance(color='#00ff00'))
#             self.assertEqual(read_appearances()['one']['color'], '#ff0000')
#             save_appearance('one', AssetAppearance())
#             self.assertNotIn('one', read_appearances())
#             self.assertEqual(read_appearances()['two']['color'], '#00ff00')
