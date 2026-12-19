"""Private local server entry point. Account sessions protect the API in api.py."""
from clipper.api import app


def main() -> None:
    import uvicorn
    uvicorn.run('clipper.api:app', host='127.0.0.1', port=8000, workers=1)


if __name__ == '__main__':
    main()
