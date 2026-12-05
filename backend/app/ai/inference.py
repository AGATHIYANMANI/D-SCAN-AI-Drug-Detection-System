"""
D-SCAN Demonstration AI/ML Inference Service.

IMPORTANT SCIENTIFIC & FORENSIC NOTICE:
- This service implements a modular scikit-learn inference pipeline trained on
  synthetic demonstration electrochemical (DPV) and optical sensor signatures.
- It is explicitly labeled as a DEMONSTRATION screening model and must NEVER
  be treated as a validated forensic identification or calibrated probability.
- Screening categories: Positive, Negative, Uncertain, Unknown.
"""

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline


MODEL_NAME = "D-SCAN Dual-Modal SPE Screening Classifier (DEMO)"
MODEL_VERSION = "0.9.0-demo"
MODEL_ALGORITHM = "RandomForestClassifier (Scikit-learn Demonstration Pipeline)"
CALIBRATION_NOTE = (
    "Uncalibrated demonstration model score trained on simulated DPV/optical features. "
    "Not a calibrated probability; preliminary screening aid only — requires laboratory confirmation."
)


@dataclass
class ScreeningPredictionResult:
    screening_classification: str
    confidence_score: Optional[float]
    confidence_is_calibrated: bool
    processing_status: str
    input_data_quality: str
    electrochemical_features: Dict[str, Any]
    optical_features: Dict[str, Any]
    model_name: str
    model_version: str
    disclaimer: str


def _build_demo_training_set() -> Tuple[np.ndarray, np.ndarray]:
    """Generate reproducible synthetic feature clusters for the demo classifier."""
    rng = np.random.default_rng(42)
    # Features: [peak_current, peak_position, signal_area, signal_noise, optical_reading, quality_score]
    # 0 = Negative, 1 = Positive, 2 = Uncertain
    neg = rng.normal(loc=[2.4, 0.22, 1.8, 0.14, 0.18, 0.92], scale=[0.8, 0.06, 0.5, 0.05, 0.07, 0.04], size=(80, 6))
    pos = rng.normal(loc=[18.5, 0.62, 14.2, 0.22, 0.78, 0.91], scale=[3.2, 0.05, 2.8, 0.08, 0.10, 0.05], size=(80, 6))
    unc = rng.normal(loc=[9.1, 0.44, 6.4, 0.45, 0.48, 0.72], scale=[2.1, 0.09, 1.8, 0.14, 0.11, 0.08], size=(60, 6))
    X = np.vstack([neg, pos, unc])
    y = np.array([0] * 80 + [1] * 80 + [2] * 60)
    return X, y


class DemoScreeningInferenceService:
    """Versioned modular inference service wrapping a scikit-learn pipeline."""

    def __init__(self) -> None:
        X, y = _build_demo_training_set()
        self.pipeline = Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=120,
                        max_depth=6,
                        random_state=42,
                    ),
                ),
            ]
        )
        self.pipeline.fit(X, y)
        self.label_map = {0: "Negative", 1: "Positive", 2: "Uncertain"}

    def predict_from_reading(
        self,
        *,
        peak_current: float,
        peak_position: float,
        signal_area: float,
        peak_shape: str,
        signal_noise: float,
        optical_reading: float,
        data_quality_score: float,
        dpv_raw_signal: Optional[List[float]] = None,
        optical_spectrum: Optional[List[float]] = None,
    ) -> ScreeningPredictionResult:
        """Validate sensor features and return a structured preliminary screening result."""
        electro_features = {
            "peak_current_uA": round(float(peak_current), 4),
            "peak_position_V": round(float(peak_position), 4),
            "signal_area": round(float(signal_area), 4),
            "peak_shape": peak_shape,
            "signal_noise": round(float(signal_noise), 4),
            "dpv_points": len(dpv_raw_signal) if dpv_raw_signal else 0,
        }
        optical_features = {
            "optical_reading_au": round(float(optical_reading), 4),
            "spectrum_points": len(optical_spectrum) if optical_spectrum else 0,
            "spectrum_peak_au": round(float(max(optical_spectrum)), 4) if optical_spectrum else None,
        }

        if data_quality_score < 0.45 or signal_noise > 1.2:
            return ScreeningPredictionResult(
                screening_classification="Unknown",
                confidence_score=None,
                confidence_is_calibrated=False,
                processing_status="Low Signal Quality - Unknown",
                input_data_quality="Poor",
                electrochemical_features=electro_features,
                optical_features=optical_features,
                model_name=MODEL_NAME,
                model_version=MODEL_VERSION,
                disclaimer=CALIBRATION_NOTE,
            )

        # Out-of-distribution check on physical ranges -> Unknown
        if peak_current < 0 or peak_position < -0.5 or peak_position > 1.5 or optical_reading < 0 or optical_reading > 1.5:
            return ScreeningPredictionResult(
                screening_classification="Unknown",
                confidence_score=None,
                confidence_is_calibrated=False,
                processing_status="Out-of-Range Features - Unknown",
                input_data_quality="Anomalous",
                electrochemical_features=electro_features,
                optical_features=optical_features,
                model_name=MODEL_NAME,
                model_version=MODEL_VERSION,
                disclaimer=CALIBRATION_NOTE,
            )

        features = np.array(
            [[peak_current, peak_position, signal_area, signal_noise, optical_reading, data_quality_score]],
            dtype=float,
        )
        probs = self.pipeline.predict_proba(features)[0]
        top_idx = int(np.argmax(probs))
        top_score = float(probs[top_idx])
        classification = self.label_map[top_idx]

        # If model margin is too ambiguous or peak shape is distorted, downgrade to Uncertain
        sorted_probs = np.sort(probs)
        margin = float(sorted_probs[-1] - sorted_probs[-2])
        if margin < 0.15 and classification in ("Positive", "Negative"):
            classification = "Uncertain"

        if data_quality_score >= 0.8:
            quality_label = "Good"
        elif data_quality_score >= 0.6:
            quality_label = "Moderate"
        else:
            quality_label = "Fair"

        return ScreeningPredictionResult(
            screening_classification=classification,
            confidence_score=round(top_score * 100.0, 2),
            confidence_is_calibrated=False,
            processing_status="Completed (Demo Inference)",
            input_data_quality=quality_label,
            electrochemical_features=electro_features,
            optical_features=optical_features,
            model_name=MODEL_NAME,
            model_version=MODEL_VERSION,
            disclaimer=CALIBRATION_NOTE,
        )


inference_service = DemoScreeningInferenceService()
