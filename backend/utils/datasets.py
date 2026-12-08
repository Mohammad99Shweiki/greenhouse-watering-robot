import csv
from pathlib import Path

from ..models.perceptron import Example, scale


def load_examples(path: Path) -> list[Example]:
    with path.open(newline="", encoding="utf-8") as file:
        return [
            (
                scale(
                    float(row["soil_moisture_pct"]),
                    float(row["air_temperature_c"]),
                    float(row["hours_since_watering"]),
                ),
                int(row["water_label"]),
            )
            for row in csv.DictReader(file)
        ]
