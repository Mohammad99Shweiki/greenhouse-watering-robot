from math import exp, hypot, isfinite
from random import Random


def route_distance(order: list[int], points: list[dict]) -> float:
    distance = 0.0
    for start, end in zip(order, order[1:]):
        a, b = points[start], points[end]
        distance += hypot(a["x"] - b["x"], a["y"] - b["y"])
    return distance


def initial_route(points: list[dict], random: Random) -> list[int]:
    # Collect only Water beds; index 0 is the dock.
    visits = [i for i, point in enumerate(points) if point["kind"] == "water"]
    random.shuffle(visits)
    return [0, *visits, 0]


def swap_two_stops(order: list[int], random: Random) -> list[int]:
    # Keep the dock fixed at both ends.
    first, second = random.sample(range(1, len(order) - 1), 2)
    candidate = order.copy()
    candidate[first], candidate[second] = candidate[second], candidate[first]
    return candidate


def accept_candidate(difference: float, temperature: float, random: Random) -> bool:
    if difference <= 0:
        return True
    probability = exp(-difference / temperature)
    return random.random() < probability


def optimize(points: list[dict], temperature: float, cooling_rate: float, seed: int) -> dict:
    random = Random(seed)
    current = initial_route(points, random)
    starting = current.copy()

    current_distance = route_distance(current, points)
    if not isfinite(current_distance):
        raise ValueError("Coordinates produce a distance too large to calculate.")
    best = current.copy()
    best_distance = current_distance
    history = [{"iteration": 0, "current": current_distance, "best": best_distance}]

    # A fixed budget bounds runtime even for cooling rates very close to one.
    for iteration in range(1, 5001):
        if len(current) < 4 or temperature <= 1e-8:
            break
        candidate = swap_two_stops(current, random)
        distance = route_distance(candidate, points)
        difference = distance - current_distance
        if accept_candidate(difference, temperature, random):
            current = candidate
            current_distance = distance
        if current_distance < best_distance:
            best = current.copy()
            best_distance = current_distance
        history.append({"iteration": iteration, "current": current_distance, "best": best_distance})
        temperature *= cooling_rate

    return {
        "points": points,
        "order": best,
        "startingOrder": starting,
        "current": [row["current"] for row in history],
        "best": [row["best"] for row in history],
    }
