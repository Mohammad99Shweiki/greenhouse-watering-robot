from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .routes.api import router

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def create_app() -> FastAPI:
    app = FastAPI(title="Greenhouse Watering Robot")
    app.state.perceptron = None
    app.state.data_dir = PROJECT_ROOT / "data"
    app.include_router(router)
    app.mount("/", StaticFiles(directory=PROJECT_ROOT / "frontend", html=True), name="frontend")
    return app
