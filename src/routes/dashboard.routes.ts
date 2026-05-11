// CAD-server/src/routes/dashboard.routes.ts

import { Router } from "express";
import {
  getDoctorDashboard,
  getPatientDashboard,
} from "../controllers/dashboard.controller";
import { protect, checkRole } from "../middleware/auth";

const router = Router();

// All dashboard routes require authentication
router.use(protect);

// Doctor dashboard
router.get("/doctor", checkRole("DOCTOR"), getDoctorDashboard);

// Patient dashboard
router.get("/patient", checkRole("PATIENT"), getPatientDashboard);

export default router;
