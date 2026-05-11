// CAD-server/src/controllers/auth.controller.ts

import { Request, Response } from "express";
import bcrypt from "bcrypt";
import prisma from "../config/database";
import { sendSuccess, sendError, generateToken } from "../utils/helpers";

// ─────────────────────────────────────────
// SIGNUP
// POST /api/auth/signup
// ─────────────────────────────────────────
export const signup = async (req: Request, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      role,
      licenseNumber,
      specialization,
      hospitalName,
    } = req.body;

    if (!name || !email || !password || !role) {
      return sendError(
        res,
        400,
        "Name, email, password and role are required.",
      );
    }

    if (!["DOCTOR", "PATIENT"].includes(role)) {
      return sendError(res, 400, "Role must be either DOCTOR or PATIENT.");
    }

    const passwordRegex =
      /^(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(password)) {
      return sendError(
        res,
        400,
        "Password must be at least 8 characters and include 1 uppercase letter, 1 number, and 1 special character.",
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return sendError(res, 409, "An account with this email already exists.");
    }

    if (role === "DOCTOR") {
      if (!licenseNumber || !specialization) {
        return sendError(
          res,
          400,
          "Doctors must provide licenseNumber and specialization.",
        );
      }

      const existingDoctor = await prisma.doctor.findUnique({
        where: { licenseNumber },
      });
      if (existingDoctor) {
        return sendError(
          res,
          409,
          "This license number is already registered.",
        );
      }
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          password: hashedPassword,
          role,
        },
      });

      if (role === "PATIENT") {
        await tx.patient.create({
          data: { userId: user.id },
        });
      } else if (role === "DOCTOR") {
        await tx.doctor.create({
          data: {
            userId: user.id,
            licenseNumber,
            specialization,
            hospitalName: hospitalName || null,
          },
        });
      }

      return user;
    });

    const token = generateToken({
      id: result.id,
      email: result.email,
      role: result.role,
    });

    return sendSuccess(res, 201, "Account created successfully.", {
      token,
      user: {
        id: result.id,
        name: result.name,
        email: result.email,
        role: result.role,
      },
    });
  } catch (error) {
    console.error("Signup error:", error);
    return sendError(res, 500, "Server error during signup.");
  }
};

// ─────────────────────────────────────────
// LOGIN
// POST /api/auth/login
// ─────────────────────────────────────────
export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError(res, 400, "Email and password are required.");
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return sendError(res, 401, "Invalid email or password.");
    }

    if (!user.isActive) {
      return sendError(
        res,
        403,
        "Your account has been deactivated. Contact support.",
      );
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return sendError(res, 401, "Invalid email or password.");
    }

    const token = generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return sendSuccess(res, 200, "Login successful.", {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return sendError(res, 500, "Server error during login.");
  }
};

// ─────────────────────────────────────────
// ME
// GET /api/auth/me
// ─────────────────────────────────────────
export const me = async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        patient: {
          select: {
            id: true,
            dateOfBirth: true,
            gender: true,
            bloodGroup: true,
          },
        },
        doctor: {
          select: {
            id: true,
            licenseNumber: true,
            specialization: true,
            hospitalName: true,
          },
        },
      },
    });

    return sendSuccess(res, 200, "Profile fetched successfully.", { user });
  } catch (error) {
    console.error("Me error:", error);
    return sendError(res, 500, "Server error fetching profile.");
  }
};
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return sendSuccess(res, 200, "If email exists, reset link sent.", {});

    // Generate reset token
    const token = require('crypto').randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordResetToken.create({
      data: { userId: user.id, token, expiresAt },
    });

    // Send email
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    const resetLink = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: email,
      subject: 'CAD.AI - Password Reset',
      html: `
        <h2>Password Reset Request</h2>
        <p>Click the link below to reset your password:</p>
        <a href="${resetLink}" style="background:#0ea5e9;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">
          Reset Password
        </a>
        <p>This link expires in 1 hour.</p>
        <p>If you did not request this, ignore this email.</p>
      `,
    });

    return sendSuccess(res, 200, "Reset link sent successfully.", {});
  } catch (error) {
    console.error("Forgot password error:", error);
    return sendError(res, 500, "Server error.");
  }
};
export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token },
    });
    if (!resetToken || resetToken.used || resetToken.expiresAt < new Date()) {
      return sendError(res, 400, "Invalid or expired reset token.");
    }
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(password, 12);
    await prisma.user.update({
      where: { id: resetToken.userId },
      data: { password: hashedPassword },
    });
    await prisma.passwordResetToken.update({
      where: { token },
      data: { used: true },
    });
    return sendSuccess(res, 200, "Password reset successfully.", {});
  } catch (error) {
    return sendError(res, 500, "Server error.");
  }
};