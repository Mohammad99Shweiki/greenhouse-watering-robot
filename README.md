# Greenhouse Watering Robot

Application for the greenhouse robot assignment. The Perceptron tab has training and evaluation controls and a form for predicting whether one bed needs water. The Route Planner has editable bed readings and coordinates, search settings, and the calculated route map, stop order, distance metrics, and search progress chart.

## Run locally

Use Python 3.10 or newer.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn backend.main:app --reload
```

Open http://127.0.0.1:8000 for the app or http://127.0.0.1:8000/docs for the API explorer. FastAPI serves both the frontend and the API.

## Run with Docker

```sh
docker build -t greenhouse-watering-robot:local .
docker run --detach --name greenhouse-watering-robot --publish 127.0.0.1:8000:8000 greenhouse-watering-robot:local
```

Open http://127.0.0.1:8000 for the app. Stop it with `docker stop greenhouse-watering-robot` and restart it with `docker start greenhouse-watering-robot`.

## Backend layout

- `backend/main.py` exposes the FastAPI app to Uvicorn.
- `backend/app.py` assembles the app, initializes its state, and mounts the frontend.
- `backend/routes/` registers API paths and their controller functions.
- `backend/controllers/` handles API requests and coordinates model training and prediction.
- `backend/models/` contains the perceptron and its training algorithm.
- `backend/schemas/` defines request validation.
- `backend/utils/` loads and scales CSV examples for training and evaluation.

## API

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/health` | Reports service health |
| POST | `/api/train` | Trains a perceptron and returns held-out test accuracy as a fraction |
| POST | `/api/predict` | Validates readings and returns Water (+1) or Skip (−1) after training |
| POST | `/api/route` | Accepts beds with `name`, `x`, `y`, and a nested `readings` object, and returns predicted bed labels, starting/best routes, and distance history |

Use **Train and Test** before predicting. The perceptron uses the assignment’s feature scaling and selects its best epoch by accuracy on the training split. It evaluates the selected model on the test split. The model lives in memory, so train again after restarting the server.

Route Planner classifies the submitted beds with the trained perceptron, then uses simulated annealing to reduce round-trip distance using the selected metric, Manhattan (horizontal plus vertical travel, the default) or Euclidean (straight-line travel). The initial visit order is seeded and shuffled. Each candidate swaps two stops. Improvements are accepted, and longer routes are accepted with probability exp(−distance increase / temperature). Search stops after 5,000 iterations or below temperature 1e-8. The best route is saved throughout the search. The map draws horizontal travel before vertical travel for Manhattan routes and direct lines for Euclidean routes. Results include both distances for the route optimized under the selected metric. The map, metrics, and progress chart show the last submitted route. The UI and API accept the initial temperature, cooling rate, random seed, and distance metric.

## Assignment files

- [Project brief](docs/Greenhouse_Watering_Robot_Project.pdf)
- [Training dataset](data/greenhouse_train.csv), 800 rows
- [Test dataset](data/greenhouse_test.csv), 200 rows

Both CSVs contain soil moisture as a percentage, air temperature in Celsius, hours since watering, and a target label (`1` for Water, `-1` for Skip).
