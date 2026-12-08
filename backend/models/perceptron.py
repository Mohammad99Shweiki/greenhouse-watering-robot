from dataclasses import dataclass
from random import Random

Features = tuple[float, float, float]
Example = tuple[Features, int]


def scale(moisture: float, temperature: float, hours: float) -> Features:
    return moisture / 100, (temperature - 10) / 35, hours / 120


@dataclass(frozen=True)
class Perceptron:
    weights: Features
    bias: float

    def predict(self, features: Features) -> int:
        moisture, temperature, hours_since_watering = features
        moisture_weight, temperature_weight, hours_weight = self.weights

        moisture_score = moisture * moisture_weight
        temperature_score = temperature * temperature_weight
        hours_score = hours_since_watering * hours_weight

        score = sum((moisture_score, temperature_score, hours_score)) + self.bias
        return 1 if score >= 0 else -1


def count_correct(model: Perceptron, examples: list[Example]) -> int:
    correct = 0
    for features, label in examples:
        prediction = model.predict(features)
        if prediction == label:
            correct += 1
    return correct


def fit(examples: list[Example], epochs: int = 100) -> Perceptron:
    order = list(range(len(examples)))
    random = Random(42)
    model = Perceptron((0.0, 0.0, 0.0), 0.0)
    best_model = model
    best_correct = count_correct(model, examples)

    for _ in range(epochs):
        random.shuffle(order)
        for index in order:
            features, label = examples[index]
            if model.predict(features) != label:
                w0, w1, w2 = model.weights
                x0, x1, x2 = features
                #update the model
                model = Perceptron(
                    (w0 + label * x0, w1 + label * x1, w2 + label * x2),
                    model.bias + label,
                )
        correct = count_correct(model, examples)
        if correct > best_correct:
            best_model = model
            best_correct = correct
        if best_correct == len(examples):
            break

    return best_model
