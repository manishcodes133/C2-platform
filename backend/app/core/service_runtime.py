"""Supervision for long-running non-HTTP services and workers.

Each registered service is started in its own task. A failed start is cleaned up
and retried every ``interval`` seconds; on shutdown every started service is
stopped. No application startup happens on import.
"""
import asyncio
import inspect
import logging

log = logging.getLogger(__name__)
_monitors = {}


async def _call(fn):
    result = fn()
    if inspect.isawaitable(result):
        await result


async def _supervise(name, start, stop, interval=5):
    active = False
    try:
        while not active:
            try:
                # Mark before start so partially started resources are cleaned up too.
                active = True
                await _call(start)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.warning('Service start failed name=%s reason=%s', name, type(exc).__name__)
                try:
                    await _call(stop)
                except Exception as stop_error:
                    log.error('Service cleanup failed name=%s reason=%s', name, type(stop_error).__name__)
                active = False
                await asyncio.sleep(interval)
        # Started: stay alive until shutdown cancels this task.
        await asyncio.Event().wait()
    finally:
        if active:
            await _call(stop)


async def register(name, start, stop):
    if name not in _monitors or _monitors[name].done():
        _monitors[name] = asyncio.create_task(_supervise(name, start, stop), name='service:' + name)


async def register_worker(name, factory):
    task = None

    async def start():
        nonlocal task
        task = asyncio.create_task(factory(), name=name)

    async def stop():
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    await register(name, start, stop)


async def stop_all():
    tasks = list(_monitors.values())
    _monitors.clear()
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
