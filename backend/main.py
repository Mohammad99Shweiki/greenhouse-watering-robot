from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[1]
app = FastAPI(title="Greenhouse Watering Robot")


class Readings(BaseModel):
    soil_moisture_pct: float = Field(ge=0, le=100)
    air_temperature_c: float = Field(ge=10, le=45)
    hours_since_watering: float = Field(ge=0, le=120)


class Bed(Readings):
    name: str = Field(min_length=1)
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)


class RouteRequest(BaseModel):
    beds: list[Bed] = Field(min_length=1)
    initial_temperature: float = Field(default=20, gt=0, allow_inf_nan=False)
    cooling_rate: float = Field(default=0.997, gt=0, lt=1)
    random_seed: Annotated[int, Field(ge=0, strict=True)] = 42


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/train")
def train():
    raise HTTPException(501, "Training and evaluation are pending implementation.")


@app.post("/api/predict")
def predict(readings: Readings):
    raise HTTPException(501, "Bed prediction is pending implementation.")


@app.post("/api/route")
def route(request: RouteRequest):
    raise HTTPException(501, "Route planning is pending implementation.")


app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
