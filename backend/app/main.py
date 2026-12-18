import os
import sys
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Garante que o Vercel consiga encontrar o módulo 'app' adicionando a raiz ao path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.api.errors import unhandled_exception_handler
from pubmed.api.routes import router as pubmed_router
from app.api.routes import (
    admin,
    analysis,
    auth,
    documents,
    feedback,
    health,
    methods,
    reviewer,
    search,
    vocabularies,
)
from app.config import get_settings
from app.db.connection import close_pool, create_pool
from app.services.vocabulary import ensure_applications_loaded

API_PREFIX = "/api"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    pool = None
    if get_settings().database_url:
        try:
            pool = await create_pool()
            _app.state.db_pool = pool
            await ensure_applications_loaded()
        except Exception as e:
            print(f"Database pool unavailable: {e}")
    yield
    if pool is not None:
        await close_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    
    # Adiciona fallback para evitar que configurações ausentes quebrem o app
    app = FastAPI(
        title="Assist3R API",
        version="0.1.0",
        lifespan=lifespan,
    )

    # Configuração do CORS dinâmica baseada nas configurações
    cors_origins = settings.cors_origin_list if hasattr(settings, 'cors_origin_list') else ["*"]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_exception_handler(Exception, unhandled_exception_handler)

    # Every endpoint lives under /api, so proxies need a single rule and API
    # paths never collide with frontend pages (/admin, /auth).
    api = APIRouter(prefix=API_PREFIX)
    for router in (
        health.router,
        analysis.router,
        search.router,
        methods.router,
        documents.router,
        feedback.router,
        reviewer.router,
        admin.router,
        auth.router,
        vocabularies.router,
        pubmed_router,
    ):
        api.include_router(router)
    app.include_router(api)

    return app


app = create_app()