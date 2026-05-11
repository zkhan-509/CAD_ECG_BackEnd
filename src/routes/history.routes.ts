// CAD-server/src/routes/history.routes.ts

import { Router } from "express";
import {
  getHistory,
  getPatientHistory,
} from "../controllers/history.controller";
import { protect } from "../middleware/auth";

const router = Router();

// All history routes require authentication
router.use(protect);

// Get history with filters
router.get("/", getHistory);

// Get complete history for a specific patient
router.get("/patient/:patientId", getPatientHistory);

export default router;
