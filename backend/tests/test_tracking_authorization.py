import unittest

from fastapi import HTTPException

from app.routers import tracking_authorization_router as routes


class TrackingAuthorizationTests(unittest.IsolatedAsyncioTestCase):
    async def test_tracking_writer_is_authorized(self):
        claims = {'sub': 'user-1', 'role': 'OPERATOR', 'permissions': ['tracking:write']}
        self.assertEqual(await routes.authorize_tracking(claims), {'sub': 'user-1', 'authorized': True})

    async def test_missing_tracking_write_is_denied(self):
        claims = {'sub': 'user-1', 'role': 'OPERATOR', 'permissions': ['tracking:read']}
        with self.assertRaises(HTTPException) as error:
            await routes.authorize_tracking(claims)
        self.assertEqual(error.exception.status_code, 403)

    def test_new_and_legacy_paths_are_registered(self):
        paths = {route.path for route in routes.router.routes}
        self.assertEqual(paths, {'/auth/authorize/tracking', '/licensing/authorize/tracking'})


if __name__ == '__main__':
    unittest.main()
