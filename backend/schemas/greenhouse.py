from typing import Annotated, Literal

from pydantic import BaseModel, Field


class Readings(BaseModel):
    soil_moisture_pct: float = Field(ge=0, le=100)
    air_temperature_c: float = Field(ge=10, le=45)
    hours_since_watering: float = Field(ge=0, le=120)


class Bed(BaseModel):
    name: str = Field(min_length=1)
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    readings: Readings


class RouteRequest(BaseModel):
    beds: list[Bed] = Field(min_length=1)
    initial_temperature: float = Field(default=20, gt=0, allow_inf_nan=False)
    cooling_rate: float = Field(default=0.997, gt=0, lt=1)
    random_seed: Annotated[int, Field(ge=0, strict=True)] = 42
    distance_metric: Literal["manhattan", "euclidean"] = "manhattan"
