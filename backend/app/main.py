from contextlib import asynccontextmanager
from fastapi import FastAPI, status, Response
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db, check_database_health
from app.api.v1.universes import router as universes_router
from app.api.v1.audio import router as audio_router
from app.api.v1.wishes import router as wishes_router
from app.api.v1.letter_audio import router as letter_audio_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize database tables on server startup
    await init_db()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="A Little Universe — A Platform for Personalized Birthday Experiences",
    version=settings.VERSION,
    lifespan=lifespan,
)

# CORS configuration supporting environment variable overrides
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {
        "message": "Birthday Surprise API is running!",
        "version": settings.VERSION,
    }


@app.get("/api/v1/health")
async def health(response: Response):
    """Health check endpoint reporting application and database connectivity status."""
    db_ok, db_dialect = await check_database_health()
    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {
            "status": "unhealthy",
            "application": "Birthday Surprise",
            "database": "disconnected",
            "error": db_dialect,
        }

    return {
        "status": "healthy",
        "application": "Birthday Surprise",
        "database": "connected",
        "dialect": db_dialect,
    }


# Register versioned API routers
app.include_router(universes_router, prefix=settings.API_V1_STR)
app.include_router(audio_router, prefix=settings.API_V1_STR)
app.include_router(wishes_router, prefix=settings.API_V1_STR)
app.include_router(letter_audio_router, prefix=settings.API_V1_STR)
