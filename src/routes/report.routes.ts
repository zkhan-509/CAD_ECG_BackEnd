// CAD-server/src/routes/report.routes.ts

import { Router } from "express";
import {
  generateReport,
  getReport,
  getReportByAnalysisId,
} from "../controllers/report.controller";
import { protect } from "../middleware/auth";

const router = Router();

// All report routes require authentication
router.use(protect);

// Generate report from analysis
router.post("/generate/:analysisId", generateReport);

// Get report by report ID
router.get("/:id", getReport);

// Get report by analysis ID
router.get("/analysis/:analysisId", getReportByAnalysisId);

export default router;
