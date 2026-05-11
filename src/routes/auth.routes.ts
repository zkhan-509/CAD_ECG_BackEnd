// CAD-server/src/routes/auth.routes.ts

import { Router } from "express";
import { signup, login, me, forgotPassword, resetPassword } from "../controllers/auth.controller";
import { protect } from "../middleware/auth";

const router = Router();

// Public routes
router.post("/signup", signup);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
// Protected route
router.get("/me", protect, me);

export default router;
