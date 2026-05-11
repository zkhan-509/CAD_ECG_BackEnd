import { Router } from "express";
import { protect } from "../middleware/auth";
import { updateProfile } from "../controllers/patient.controller";

const router = Router();
router.use(protect);
router.put("/profile", updateProfile);

export default router;