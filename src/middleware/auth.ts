// CAD-server/src/middleware/auth.ts

import { Request, Response, NextFunction } from "express";
import * as jwt from "jsonwebtoken";
import prisma from "../config/database";
import { sendError } from "../utils/helpers";

// ─────────────────────────────────────────
// Extend Express Request type to include user
// ─────────────────────────────────────────
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
        role: string;
        isActive: boolean;
      };
    }
  }
}

// ─────────────────────────────────────────
// protect middleware
// Verifies JWT token and attaches user to req
// ─────────────────────────────────────────
export const protect = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(res, 401, "Not logged in. Please provide a token.");
    }

    const token = authHeader.split(" ")[1];

    let decoded: any;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET!);
    } catch (err: any) {
      if (err.name === "TokenExpiredError") {
        return sendError(res, 401, "Session expired. Please login again.");
      }
      return sendError(res, 401, "Invalid token. Please login again.");
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!user) {
      return sendError(res, 401, "User no longer exists.");
    }

    if (!user.isActive) {
      return sendError(res, 403, "Your account has been deactivated.");
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    return sendError(res, 500, "Server error during authentication.");
  }
};

// ─────────────────────────────────────────
// checkRole middleware
// Ensures user has the correct role
// ─────────────────────────────────────────
export const checkRole = (...roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return sendError(
        res,
        403,
        `Access denied. Only ${roles.join(" or ")} can do this.`,
      );
    }
    next();
  };
};
