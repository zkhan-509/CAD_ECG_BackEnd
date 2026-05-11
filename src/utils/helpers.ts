// CAD-server/src/utils/helpers.ts

import { Response } from "express";
import * as jwt from "jsonwebtoken";

// ─────────────────────────────────────────
// Send success response
// ─────────────────────────────────────────
export const sendSuccess = (
  res: Response,
  statusCode: number,
  message: string,
  data: any = null,
) => {
  const response: any = { success: true, message };
  if (data) response.data = data;
  return res.status(statusCode).json(response);
};

// ─────────────────────────────────────────
// Send error response
// ─────────────────────────────────────────
export const sendError = (
  res: Response,
  statusCode: number,
  message: string,
) => {
  return res.status(statusCode).json({ success: false, message });
};

// ─────────────────────────────────────────
// Generate JWT token
// ─────────────────────────────────────────
export const generateToken = (payload: object): string => {
  const secret = process.env.JWT_SECRET as string;
  const expiresIn = (process.env.JWT_EXPIRES_IN ||
    "7d") as jwt.SignOptions["expiresIn"];

  return jwt.sign(payload, secret, {
    expiresIn,
  });
};
