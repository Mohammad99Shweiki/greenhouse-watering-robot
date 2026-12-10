 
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


def accuracy(model: Perceptron, examples: list[Example]) -> float:
    if not examples:
        raise ValueError("Dataset cannot be empty.")

    correct = count_correct(model, examples)
    return correct / len(examples) * 100


def calculate_sse(model: Perceptron, examples: list[Example]) -> float:
    if not examples:
        raise ValueError("Dataset cannot be empty.")

    sse = 0.0

    for features, label in examples:
        prediction = model.predict(features)
        sse += (label - prediction) ** 2

    return sse


def calculate_mse(model: Perceptron, examples: list[Example]) -> float:
    if not examples:
        raise ValueError("Dataset cannot be empty.")

    return calculate_sse(model, examples) / len(examples)


def confusion_matrix(model: Perceptron, examples: list[Example]) -> dict:
    if not examples:
        raise ValueError("Dataset cannot be empty.")

    tp = 0
    tn = 0
    fp = 0
    fn = 0

    for features, label in examples:
        prediction = model.predict(features)

        if label == 1 and prediction == 1:
            tp += 1
        elif label == -1 and prediction == -1:
            tn += 1
        elif label == -1 and prediction == 1:
            fp += 1
        elif label == 1 and prediction == -1:
            fn += 1

    return {
        "TP": tp,
        "TN": tn,
        "FP": fp,
        "FN": fn,
        "matrix": [
            [tn, fp],
            [fn, tp]
        ]
    }


def fit(examples: list[Example], epochs: int = 100) -> Perceptron:
    if not examples:
        raise ValueError("Training dataset cannot be empty.")

    if epochs <= 0:
        raise ValueError("Epochs must be greater than zero.")

    for features, label in examples:
        if label not in (-1, 1):
            raise ValueError("Labels must be either +1 or -1.")

        if len(features) != 3:
            raise ValueError("Each example must contain three features.")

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

                # Update the model
                model = Perceptron(
                    (w0 + label * x0,
                     w1 + label * x1,
                     w2 + label * x2),
                    model.bias + label
                )

        correct = count_correct(model, examples)

        if correct > best_correct:
            best_model = model
            best_correct = correct

        if best_correct == len(examples):
            break

    return best_model


def evaluate_model(
    model: Perceptron,
    train_examples: list[Example],
    test_examples: list[Example]
) -> dict:

    if not train_examples or not test_examples:
        raise ValueError("Train and Test datasets cannot be empty.")

    all_examples = train_examples + test_examples

    return {
        "train_accuracy": accuracy(model, train_examples),
        "test_accuracy": accuracy(model, test_examples),
        "overall_accuracy": accuracy(model, all_examples),

        "train_sse": calculate_sse(model, train_examples),
        "train_mse": calculate_mse(model, train_examples),

        "test_sse": calculate_sse(model, test_examples),
        "test_mse": calculate_mse(model, test_examples),

        "overall_sse": calculate_sse(model, all_examples),
        "overall_mse": calculate_mse(model, all_examples),

        "confusion_matrix": confusion_matrix(model, test_examples)
    }
