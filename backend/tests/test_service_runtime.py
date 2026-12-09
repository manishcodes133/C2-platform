import asyncio
import unittest

from app.core import service_runtime


class ServiceRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncTearDown(self):
        await service_runtime.stop_all()

    async def test_service_starts_and_stops_on_shutdown(self):
        calls = []
        await service_runtime.register('svc', lambda: calls.append('start'), lambda: calls.append('stop'))
        await asyncio.sleep(0.01)
        self.assertEqual(calls, ['start'])
        await service_runtime.stop_all()
        self.assertEqual(calls, ['start', 'stop'])

    async def test_failed_start_is_cleaned_up_and_retried(self):
        calls = []

        def start():
            calls.append('start')
            if calls.count('start') == 1:
                raise OSError('port busy')

        original = service_runtime._supervise

        async def fast(name, start, stop, interval=5):
            await original(name, start, stop, interval=0.01)
        service_runtime._supervise = fast
        try:
            await service_runtime.register('svc', start, lambda: calls.append('stop'))
            await asyncio.sleep(0.1)
        finally:
            service_runtime._supervise = original
        self.assertEqual(calls, ['start', 'stop', 'start'])

    async def test_worker_task_is_cancelled_on_shutdown(self):
        cancelled = asyncio.Event()

        async def loop():
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                cancelled.set()
                raise
        await service_runtime.register_worker('worker', loop)
        await asyncio.sleep(0.01)
        await service_runtime.stop_all()
        self.assertTrue(cancelled.is_set())


if __name__ == '__main__':
    unittest.main()
