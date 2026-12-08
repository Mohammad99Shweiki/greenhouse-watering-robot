from fastapi import HTTPException, Request

from ..models.perceptron import count_correct, fit, scale
from ..schemas.greenhouse import Readings
from ..utils.datasets import load_examples


def train(http_request: Request):
    data_dir = http_request.app.state.data_dir
    model = fit(load_examples(data_dir / "greenhouse_train.csv"))
    test_examples = load_examples(data_dir / "greenhouse_test.csv")
    correct = count_correct(model, test_examples)
    http_request.app.state.perceptron = model
    return {"test_accuracy": correct / len(test_examples)}


def predict(readings: Readings, http_request: Request):
    model = http_request.app.state.perceptron
    if model is None:
        raise HTTPException(409, "Run Train and Test in the Perceptron tab first.")
    features = scale(
        readings.soil_moisture_pct,
        readings.air_temperature_c,
        readings.hours_since_watering,
    )
    label = model.predict(features)
    return {"prediction": "Water" if label == 1 else "Skip", "label": label}
