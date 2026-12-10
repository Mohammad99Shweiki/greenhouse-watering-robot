from fastapi import HTTPException, Request

from ..models.annealing import optimize
from ..models.perceptron import scale
from ..schemas.greenhouse import RouteRequest


def plan_route(request: RouteRequest, http_request: Request):
    model = http_request.app.state.perceptron
    if model is None:
        raise HTTPException(409, "Run Train and Test in the Perceptron tab first.")
    names = [bed.name.strip() for bed in request.beds]
    if not all(names) or len(set(names)) != len(names) or "Dock" in names:
        raise HTTPException(422, "Use unique, nonempty bed names. Dock is reserved.")
    points = [{"name": "Dock", "x": 0, "y": 0, "kind": "dock"}]
    for bed, name in zip(request.beds, names):
        readings = bed.readings
        features = scale(
            readings.soil_moisture_pct,
            readings.air_temperature_c,
            readings.hours_since_watering,
        )
        points.append({
            "name": name, "x": bed.x, "y": bed.y,
            "kind": "water" if model.predict(features) == 1 else "skip",
        })
    try:
        return optimize(
            points,
            request.initial_temperature,
            request.cooling_rate,
            request.random_seed,
            distance_metric=request.distance_metric,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
