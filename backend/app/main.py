
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="Birthday Surprise API",
    description="A Little Universe Made for You ❤️",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {
        "message": "Birthday Surprise API is running!"
    }


@app.get("/api/v1/health")
async def health():
    return {
        "status": "healthy",
        "application": "Birthday Surprise",
    }

