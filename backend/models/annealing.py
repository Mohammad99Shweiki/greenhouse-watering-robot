
from math import exp, hypot, isfinite
from random import Random


def euclidean_distance(a: dict, b: dict) -> float:
    return hypot(a["x"] - b["x"], a["y"] - b["y"])


def manhattan_distance(a: dict, b: dict) -> float:
    return abs(a["x"] - b["x"]) + abs(a["y"] - b["y"])


def route_distance(
    order: list[int],
    points: list[dict],
    distance_metric: str = "euclidean"
) -> float:

    if distance_metric == "euclidean":
        distance_function = euclidean_distance
    elif distance_metric == "manhattan":
        distance_function = manhattan_distance
    else:
        raise ValueError("Distance metric must be euclidean or manhattan.")

    distance = 0.0

    for start, end in zip(order, order[1:]):
        a, b = points[start], points[end]
        distance += distance_function(a, b)

    return distance


def initial_route(points: list[dict], random: Random) -> list[int]:
    # Collect only Water beds; index 0 is the dock.
    visits = [
        i for i, point in enumerate(points)
        if point["kind"] == "water"
    ]

    random.shuffle(visits)
    return [0, *visits, 0]


def swap_two_stops(order: list[int], random: Random) -> list[int]:
    # Keep the dock fixed at both ends.
    first, second = random.sample(range(1, len(order) - 1), 2)

    candidate = order.copy()
    candidate[first], candidate[second] = candidate[second], candidate[first]

    return candidate


def accept_candidate(
    difference: float,
    temperature: float,
    random: Random
) -> bool:

    if difference <= 0:
        return True

    probability = exp(-difference / temperature)
    return random.random() < probability


def optimize(
    points: list[dict],
    temperature: float = 20.0,
    cooling_rate: float = 0.997,
    seed: int = 42,
    distance_metric: str = "euclidean"
) -> dict:

    if not points or points[0].get("kind") != "dock":
        raise ValueError("The first point must be the dock.")

    if not isfinite(temperature) or temperature <= 0:
        raise ValueError("Temperature must be positive.")

    if not isfinite(cooling_rate) or not 0 < cooling_rate < 1:
        raise ValueError("Cooling rate must be between 0 and 1.")

    if not isinstance(seed, int) or isinstance(seed, bool) or seed < 0:
        raise ValueError("Seed must be a non-negative integer.")

    if distance_metric not in ("euclidean", "manhattan"):
        raise ValueError("Invalid distance metric.")

    for point in points:
        if point.get("kind") not in ("dock", "water", "skip"):
            raise ValueError("Invalid point kind.")

        for coordinate in ("x", "y"):
            value = point.get(coordinate)

            if (
                not isinstance(value, (int, float))
                or isinstance(value, bool)
                or not isfinite(value)
            ):
                raise ValueError("Coordinates must be finite numbers.")

    random = Random(seed)

    current = initial_route(points, random)
    starting = current.copy()

    current_distance = route_distance(
        current, points, distance_metric
    )

    if not isfinite(current_distance):
        raise ValueError("Coordinates produce an invalid distance.")

    starting_distance = current_distance

    best = current.copy()
    best_distance = current_distance

    history = [
        {
            "iteration": 0,
            "current": current_distance,
            "best": best_distance
        }
    ]

    # Simulated Annealing
    for iteration in range(1, 5001):

        if len(current) < 4 or temperature <= 1e-8:
            break

        candidate = swap_two_stops(current, random)

        distance = route_distance(
            candidate, points, distance_metric
        )

        difference = distance - current_distance

        if accept_candidate(difference, temperature, random):
            current = candidate
            current_distance = distance

        if current_distance < best_distance:
            best = current.copy()
            best_distance = current_distance

        history.append({
            "iteration": iteration,
            "current": current_distance,
            "best": best_distance
        })

        temperature *= cooling_rate

    # Calculate route savings
    savings = starting_distance - best_distance

    savings_percentage = (
        savings / starting_distance * 100
        if starting_distance > 0
        else 0.0
    )

    distances = {distance_metric: best_distance}
    other_metric = "euclidean" if distance_metric == "manhattan" else "manhattan"
    other_distance = route_distance(best, points, other_metric)
    distances[other_metric] = other_distance if isfinite(other_distance) else None

    return {
        "points": points,
        "order": best,
        "startingOrder": starting,

        "startingDistance": starting_distance,
        "bestDistance": best_distance,

        "savings": savings,
        "savingsPercentage": savings_percentage,

        "distanceMetric": distance_metric,
        "bestRouteDistances": distances,

        "current": [row["current"] for row in history],
        "best": [row["best"] for row in history],
        "history": history
    }
