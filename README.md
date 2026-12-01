# Greenhouse Watering Robot

Starter application for the greenhouse robot assignment. The Perceptron tab has training and evaluation controls and a form for predicting whether one bed needs water. The Route Planner has editable bed readings and coordinates, search settings, and an example of the expected route map, stop order, distance metrics, and search progress chart.

## Run locally

Use Python 3.10 or newer.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn backend.main:app --reload
```

Open http://127.0.0.1:8000 for the app or http://127.0.0.1:8000/docs for the API explorer. FastAPI serves both the frontend and the API.

## API

| Method | Path | Starter behavior |
| --- | --- | --- |
| GET | `/api/health` | Reports service health |
| POST | `/api/train` | Returns HTTP 501 |
| POST | `/api/predict` | Validates bed readings, then returns HTTP 501 |
| POST | `/api/route` | Validates bed readings, coordinates, and search settings, then returns HTTP 501 |

The route results displayed in the UI are a fixed example. Model training, prediction, and route optimization are pending. The assignment mentions four search settings and lists initial temperature, cooling rate, and random seed. The UI and API use those three listed settings.

## Assignment files

- [Project brief](docs/Greenhouse_Watering_Robot_Project.pdf)
- [Training dataset](data/greenhouse_train.csv), 800 rows
- [Test dataset](data/greenhouse_test.csv), 200 rows

Both CSVs contain soil moisture as a percentage, air temperature in Celsius, hours since watering, and a target label (`1` for Water, `-1` for Skip).
