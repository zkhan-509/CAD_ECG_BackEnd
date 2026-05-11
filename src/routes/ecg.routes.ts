// CAD-server/src/routes/ecg.routes.ts

import { Router } from "express";
import {
  uploadECG,
  getECGSignal,
  getPatientUploads,
  analyzeECG,
  getAnalysisResult,
  deleteECG,
} from "../controllers/ecg.controller";
import { protect } from "../middleware/auth";
import upload from "../config/multer";


const router = Router();

// All ECG routes require authentication
router.use(protect);

// Upload ECG file
router.post("/upload", upload.array("ecgFiles", 2), uploadECG);

// Analyze ECG file
router.post("/:id/analyze", analyzeECG);

// Get analysis result
router.get("/:id/result", getAnalysisResult);

// Get ECG signal/metadata
router.get("/:id/signal", getECGSignal);

// Get all uploads for a patient
router.get("/patient/:patientId/uploads", getPatientUploads);

// Delete ECG upload
router.delete("/:id", deleteECG);

export default router;
