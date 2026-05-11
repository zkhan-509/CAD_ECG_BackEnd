// CAD-server/src/controllers/history.controller.ts
//
// View analysis history with filters for the CAD detection system.

import { Request, Response } from "express";
import prisma from "../config/database";
import { sendSuccess, sendError } from "../utils/helpers";

// ═════════════════════════════════════════════════════════════
// GET HISTORY
// GET /api/history
// ═════════════════════════════════════════════════════════════
export const getHistory = async (req: Request, res: Response) => {
  try {
    const userRole = req.user!.role;
    const userId = req.user!.id;

    // FIX 1: Explicitly cast query parameters to strings
    const patientName = req.query.patientName as string | undefined;
    const resultFilter = req.query.result as string | undefined;
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;

    // Build filter conditions
    const whereConditions: any = {};

    // Role-based filtering
    if (userRole === "PATIENT") {
      const patient = await prisma.patient.findUnique({
        where: { userId },
      });

      if (!patient) return sendError(res, 404, "Patient profile not found.");
      whereConditions.patientId = patient.id;
    } else if (userRole === "DOCTOR") {
      const doctor = await prisma.doctor.findUnique({
        where: { userId },
      });

      if (!doctor) return sendError(res, 404, "Doctor profile not found.");
      whereConditions.doctorId = doctor.id;
    }

    // Filter by result type
    if (resultFilter === "cad") {
      whereConditions.isCADDetected = true;
    } else if (resultFilter === "normal") {
      whereConditions.isCADDetected = false;
    }

    // Fetch analyses with necessary includes
    let analyses = await prisma.analysisResult.findMany({
      where: whereConditions,
      orderBy: { analysisDate: "desc" },
      skip: offset,
      take: limit,
      include: {
        patient: {
          include: { user: true },
        },
        ecgUpload: {
          select: {
            id: true,
            fileName: true,
          },
        },
      },
    });

    // Filter by patient name if provided
    if (patientName) {
      analyses = analyses.filter((analysis) =>
        analysis.patient.user.name
          .toLowerCase()
          .includes(patientName.toLowerCase()),
      );
    }

    const totalCount = await prisma.analysisResult.count({
      where: whereConditions,
    });

    // Format records with safe property access
    const history = analyses.map((analysis) => ({
      ecgId: analysis.ecgUpload.id,
      analysisId: analysis.id,
      date: analysis.analysisDate,
      patientName: analysis.patient.user.name,
      patientId: analysis.patient.id,
      patientEmail: analysis.patient.user.email,
      result: analysis.isCADDetected ? "CAD Detected" : "Normal",
      // Fix: Use nullish coalescing to ensure confidenceScore is a number before using toFixed
      confidence: ((analysis.confidenceScore ?? 0) * 100).toFixed(1) + "%",
      fileName: analysis.ecgUpload.fileName,
    }));

    return sendSuccess(res, 200, "History fetched successfully.", {
      total: totalCount,
      limit,
      offset,
      count: history.length,
      history,
    });
  } catch (error) {
    console.error("Get history error:", error);
    return sendError(res, 500, "Server error fetching history.");
  }
};

// ═════════════════════════════════════════════════════════════
// GET PATIENT HISTORY
// GET /api/history/patient/:patientId
// ═════════════════════════════════════════════════════════════
export const getPatientHistory = async (req: Request, res: Response) => {
  try {
    // FIX 2: Cast parameter to string
    const patientId = req.params.patientId as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { user: true },
    });

    if (!patient) return sendError(res, 404, "Patient not found.");

    // Check permissions
    if (userRole === "PATIENT" && patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    const analyses = await prisma.analysisResult.findMany({
      where: { patientId },
      orderBy: { analysisDate: "desc" },
      include: {
        ecgUpload: {
          select: {
            id: true,
            fileName: true,
            uploadDate: true,
          },
        },
        doctor: {
          include: {
            user: {
              select: { name: true },
            },
          },
        },
      },
    });

    // Summary stats with safe division
    const totalTests = analyses.length;
    const cadDetectedCount = analyses.filter((a) => a.isCADDetected).length;
    const normalCount = totalTests - cadDetectedCount;
    const avgConfidence =
      totalTests > 0
        ? (
            (analyses.reduce((sum, a) => sum + (a.confidenceScore ?? 0), 0) /
              totalTests) *
            100
          ).toFixed(1)
        : "0.0";

    const history = analyses.map((analysis) => ({
      id: analysis.id,
      ecgId: analysis.ecgUpload.id,
      fileName: analysis.ecgUpload.fileName,
      uploadDate: analysis.ecgUpload.uploadDate,
      analysisDate: analysis.analysisDate,
      result: analysis.isCADDetected ? "CAD Detected" : "Normal",
      confidence: ((analysis.confidenceScore ?? 0) * 100).toFixed(1) + "%",
      heartRate: analysis.heartRate,
      uploadedBy: analysis.doctor?.user?.name ?? "Self", // Fix: Optional chaining for doctor
    }));

    return sendSuccess(res, 200, "Patient history fetched.", {
      patient: {
        id: patient.id,
        name: patient.user.name,
        email: patient.user.email,
      },
      summary: {
        totalTests,
        cadDetected: cadDetectedCount,
        normal: normalCount,
        avgConfidence: avgConfidence + "%",
      },
      history,
    });
  } catch (error) {
    console.error("Get patient history error:", error);
    return sendError(res, 500, "Server error.");
  }
};
