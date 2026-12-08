from fastapi import APIRouter

from ..controllers import perceptron, route_planner, system

router = APIRouter(prefix="/api")
router.add_api_route("/health", system.health, methods=["GET"])
router.add_api_route("/train", perceptron.train, methods=["POST"])
router.add_api_route("/predict", perceptron.predict, methods=["POST"])
router.add_api_route("/route", route_planner.plan_route, methods=["POST"], name="route")
