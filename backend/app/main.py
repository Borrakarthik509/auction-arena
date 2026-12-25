"""FastAPI entrypoint for Telugu Movie Auction."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.api.ws import ws_router
from app.config import get_settings
from app.engine.catalogue import MovieCatalogue
from app.engine.room_manager import RoomManager


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Validate the 62-entry / 61-canonical / 3,895-point catalogue before accepting traffic
        catalogue = MovieCatalogue.from_directory()
        room_manager = RoomManager(catalogue=catalogue, settings=settings)
        app.state.settings = settings
        app.state.catalogue = catalogue
        app.state.room_manager = room_manager
        try:
            yield
        finally:
            room_manager.shutdown()

    app = FastAPI(
        title="Telugu Movie Auction API",
        version="1.0.0",
        description="Server-authoritative two-player Telugu Movie Auction backend.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router)
    app.include_router(ws_router)

    @app.get("/")
    async def root() -> dict[str, str]:
        return {"service": "Telugu Movie Auction API", "status": "ok"}

    return app


app = create_app()
