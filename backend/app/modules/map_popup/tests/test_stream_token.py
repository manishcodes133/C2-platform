"""Stream token: bound to camera + alert, short-lived, never an access token."""

import unittest
from datetime import datetime, timedelta, timezone

from jose import jwt

from app.config import settings as app_settings
from app.core.security import create_access_token
from app.modules.map_popup.services.stream_token import (
    camera_path,
    issue_stream_token,
    verify_stream_token,
)


class TestStreamToken(unittest.TestCase):
    def test_token_is_bound_to_camera_and_alert(self):
        token, _ = issue_stream_token(camera_id="cam-1", alert_id="alert-1", user_id="u1")
        claims = verify_stream_token(token)
        self.assertEqual((claims["cam"], claims["alert"], claims["sub"]), ("cam-1", "alert-1", "u1"))
        self.assertEqual(claims["path"], camera_path("cam-1"))

    def test_tokens_for_different_camera_or_alert_differ(self):
        a, _ = issue_stream_token(camera_id="c1", alert_id="x", user_id="u")
        b, _ = issue_stream_token(camera_id="c2", alert_id="x", user_id="u")
        self.assertNotEqual(verify_stream_token(a)["cam"], verify_stream_token(b)["cam"])

    def test_default_ttl_is_a_few_minutes(self):
        _, expires_at = issue_stream_token(camera_id="c", alert_id="a", user_id="u")
        remaining = expires_at - datetime.now(timezone.utc)
        self.assertLessEqual(remaining, timedelta(minutes=10))
        self.assertGreater(remaining, timedelta(seconds=30))

    def test_expired_token_rejected(self):
        past = datetime.now(timezone.utc) - timedelta(minutes=10)
        token, _ = issue_stream_token(camera_id="c", alert_id="a", user_id="u", ttl_seconds=60, now=past)
        self.assertIsNone(verify_stream_token(token))

    def test_tampered_token_rejected(self):
        token, _ = issue_stream_token(camera_id="c", alert_id="a", user_id="u")
        self.assertIsNone(verify_stream_token(token[:-3] + ("AAA" if not token.endswith("AAA") else "BBB")))
        self.assertIsNone(verify_stream_token("not-a-token"))

    def test_access_token_is_not_a_stream_token(self):
        self.assertIsNone(verify_stream_token(create_access_token({"sub": "u", "role": "OPERATOR"})))

    def test_stream_token_is_not_an_access_token(self):
        token, _ = issue_stream_token(camera_id="c", alert_id="a", user_id="u")
        with self.assertRaises(Exception):
            jwt.decode(token, app_settings.SECRET_KEY, algorithms=[app_settings.ALGORITHM])

    def test_token_contains_no_url_or_credentials(self):
        token, _ = issue_stream_token(camera_id="c", alert_id="a", user_id="u")
        claims = verify_stream_token(token)
        self.assertEqual(set(claims), {"typ", "sub", "cam", "alert", "path", "iat", "exp"})


if __name__ == "__main__":
    unittest.main()
