import os

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.assessment import router as assessment_router
from app.auth import get_current_user_id
from app.scheduling_router import router as scheduling_router
from app.tasks import router as tasks_router
from app.work_preferences import router as work_preferences_router

app = FastAPI(title="BreviWork API", version="0.2.0")

raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(tasks_router)
app.include_router(assessment_router)
app.include_router(work_preferences_router)
app.include_router(scheduling_router)


@app.get("/")
def read_root() -> dict[str, str]:
    return {"message": "BreviWork API is running"}


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/me")
def get_me(user_id: str = Depends(get_current_user_id)) -> dict[str, str]:
    return {"user_id": user_id}
