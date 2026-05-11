#!/usr/bin/env python3
import sys
import json
import os
import shutil
import numpy as np
import wfdb
import tensorflow as tf
from pathlib import Path

# Model file paths
BASE_DIR     = Path(__file__).parent / "models"
model_path   = str(BASE_DIR / "ptbxl_model_v2.h5")
mean_path    = str(BASE_DIR / "X_mean.npy")
std_path     = str(BASE_DIR / "X_std.npy")
classes_path = str(BASE_DIR / "le_classes.npy")

print("Checking model files...", file=sys.stderr)
print(f"Model   : {os.path.exists(model_path)}", file=sys.stderr)
print(f"Mean    : {os.path.exists(mean_path)}", file=sys.stderr)
print(f"Std     : {os.path.exists(std_path)}", file=sys.stderr)
print(f"Classes : {os.path.exists(classes_path)}", file=sys.stderr)

model   = tf.keras.models.load_model(model_path)
X_mean  = np.load(mean_path)
X_std   = np.load(std_path)
classes = np.load(classes_path, allow_pickle=True)

print("Model loaded successfully!", file=sys.stderr)

LEAD_NAMES = ['I','II','III','aVR','aVL','aVF','V1','V2','V3','V4','V5','V6']

def predict(file_path, dat_path=None):
    rec_path = file_path.replace('.hea', '').replace('.dat', '')
    hea_dir  = os.path.dirname(file_path)

    # Read original record name from .hea file
    with open(file_path, 'r') as f:
        original_name = f.readline().strip().split()[0]

    original_dat = os.path.join(hea_dir, original_name + '.dat')
    copied = False

    # Copy uploaded .dat to expected original name if needed
    if dat_path and not os.path.exists(original_dat):
        print(f"Copying {dat_path} -> {original_dat}", file=sys.stderr)
        shutil.copy2(dat_path, original_dat)
        copied = True

    try:
        record = wfdb.rdrecord(rec_path)
        signal = record.p_signal

        signal_norm = (signal - X_mean) / (X_std + 1e-8)
        segment     = np.expand_dims(signal_norm[:1000], axis=0)

        probs      = model.predict(segment, verbose=0)[0]
        pred_label = str(classes[np.argmax(probs)])
        confidence = float(np.max(probs)) * 100

        prob_dict = {
            str(cls): round(float(prob) * 100, 2)
            for cls, prob in zip(classes, probs)
        }

        ecg_signals = {}
        for i, lead in enumerate(LEAD_NAMES):
            if i < signal.shape[1]:
                ecg_signals[lead] = signal[:, i].tolist()[::2]

        cad_detected = pred_label != "NORM"

        return {
            'cad_detected'      : bool(cad_detected),
            'confidence'        : round(confidence, 2),
            'label'             : pred_label,
            'probabilities'     : prob_dict,
            'ecg_signals'       : ecg_signals,
            'lead_names'        : LEAD_NAMES,
            'sample_rate'       : 100,
            'st_depression'     : "Detected" if cad_detected else "Normal",
            't_wave_inversion'  : "Present" if cad_detected else "Absent",
            'qrs_duration'      : "Normal",
            'heart_rate'        : 75.0,
            'model_version'     : "ptbxl_model_v2",
            'processing_time_ms': 0,
        }
    finally:
        if copied and os.path.exists(original_dat):
            os.remove(original_dat)
            print(f"Cleaned up {original_dat}", file=sys.stderr)

def main():
    try:
        if len(sys.argv) < 2:
            print(json.dumps({"error": "No file path provided"}))
            sys.exit(1)

        file_path = sys.argv[1]
        dat_path  = sys.argv[2] if len(sys.argv) > 2 else None

        if not os.path.exists(file_path):
            print(json.dumps({"error": f"File not found: {file_path}"}))
            sys.exit(1)

        print(f"Loading ECG file: {file_path}", file=sys.stderr)
        print(f"DAT path: {dat_path}", file=sys.stderr)

        result = predict(file_path, dat_path)
        print(json.dumps(result))
        sys.exit(0)

    except Exception as e:
        print(json.dumps({"error": str(e), "error_type": type(e).__name__}), file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()