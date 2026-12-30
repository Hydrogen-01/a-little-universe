import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, status, Response, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db, check_database_health
from app.api.v1.universes import router as universes_router
from app.api.v1.audio import router as audio_router
from app.api.v1.wishes import router as wishes_router
from app.api.v1.letter_audio import router as letter_audio_router
from app.api.v1.deliveries import router as deliveries_router

logger = logging.getLogger("uvicorn.error")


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
    expose_headers=["X-Emotion-Tone", "X-Emotion-Label"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    """Enforce standard production security headers on all responses."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Catch unhandled exceptions and sanitize 500 error responses to prevent information leakage."""
    logger.error(f"Unhandled exception on {request.method} {request.url.path}: {exc}", exc_info=True)
    headers = {}
    origin = request.headers.get("origin")
    if origin and origin in settings.CORS_ORIGINS:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal server error occurred. Please try again later."},
        headers=headers,
    )


@app.get("/")
async def root():
    return {
        "message": "Birthday Surprise API is running!",
        "version": settings.VERSION,
    }


@app.get("/healthz")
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
app.include_router(deliveries_router, prefix=settings.API_V1_STR)
