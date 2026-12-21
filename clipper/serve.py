"""Private local server entry point. Account sessions protect the API in api.py."""
import asyncio
import os
from contextlib import suppress
from pathlib import Path

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / '.env', override=False)
except ImportError:
    pass

from clipper.api import app, db_path


def main() -> None:
    import uvicorn
    key = os.environ.pop('CLIPPER_GPU_KEY', '').strip()
    if key:
        from clipper import gpu_bridge

        async def start_gpu():
            app.state.gpu_task = asyncio.create_task(gpu_bridge.run(app, db_path(), key))

        async def stop_gpu():
            app.state.gpu_task.cancel()
            with suppress(asyncio.CancelledError):
                await app.state.gpu_task

        app.router.add_event_handler('startup', start_gpu)
        app.router.add_event_handler('shutdown', stop_gpu)
    uvicorn.run(app, host='127.0.0.1', port=8000, workers=1)


if __name__ == '__main__':
    main()
