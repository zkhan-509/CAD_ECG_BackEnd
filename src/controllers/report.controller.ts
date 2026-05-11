// CAD-server/src/controllers/report.controller.ts
//
// Generate and retrieve medical reports for the CAD detection system.

import { Request, Response } from "express";
import prisma from "../config/database";
import { sendSuccess, sendError } from "../utils/helpers";

// ═════════════════════════════════════════════════════════════
// GENERATE REPORT
// POST /api/reports/generate/:analysisId
// ═════════════════════════════════════════════════════════════
export const generateReport = async (req: Request, res: Response) => {
  try {
    // FIX 1: Explicit type casting for route parameters
    const analysisId = req.params.analysisId as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    // 1. Fetch analysis result with nested relations
    const analysisResult = await prisma.analysisResult.findUnique({
      where: { id: analysisId },
      include: {
        patient: { include: { user: true } },
        doctor: { include: { user: true } },
        ecgUpload: true,
      },
    });

    if (!analysisResult) {
      return sendError(res, 404, "Analysis result not found.");
    }

    // 2. Check access permissions
    if (userRole === "PATIENT" && analysisResult.patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    if (userRole === "DOCTOR") {
      const doctor = await prisma.doctor.findUnique({ where: { userId } });
      if (doctor && analysisResult.doctorId !== doctor.id) {
        return sendError(res, 403, "Access denied.");
      }
    }

    // 3. Check if report already exists
    const existingReport = await prisma.report.findUnique({
      where: { analysisResultId: analysisId },
    });

    if (existingReport) {
      return sendError(res, 400, "Report already exists for this analysis.");
    }

    // 4. Build JSON strings safely
    const patientInfo = JSON.stringify({
      name: analysisResult.patient.user.name,
      email: analysisResult.patient.user.email,
      age: analysisResult.patient.dateOfBirth
        ? new Date().getFullYear() -
          new Date(analysisResult.patient.dateOfBirth).getFullYear()
        : null,
      gender: analysisResult.patient.gender,
      bloodGroup: analysisResult.patient.bloodGroup,
      patientId: analysisResult.patient.id,
      date: new Date().toISOString().split("T")[0],
    });

    const ecgParameters = JSON.stringify({
      pWave: { finding: "Normal sinus rhythm", status: "Normal" },
      prInterval: { finding: "0.16 seconds", status: "Normal" },
      qrsComplex: {
        finding: analysisResult.qrsDuration ?? "Normal",
        status: analysisResult.qrsDuration ? "Abnormal" : "Normal",
      },
      stSegment: {
        finding: analysisResult.stDepression?.startsWith("{") 
          ? (analysisResult.isCADDetected ? "Detected" : "Normal")
          : (analysisResult.stDepression ?? "Normal"),
        status: analysisResult.isCADDetected ? "Abnormal" : "Normal",
      },
      tWave: {
        finding: analysisResult.tWaveInversion ?? "Absent",
        status: analysisResult.tWaveInversion ? "Abnormal" : "Normal",
      },
      heartRate: {
        finding: `${analysisResult.heartRate} BPM`,
        status:
          analysisResult.heartRate &&
          analysisResult.heartRate >= 60 &&
          analysisResult.heartRate <= 100
            ? "Normal"
            : "Abnormal",
      },
    });

    const recommendations = analysisResult.isCADDetected
      ? JSON.stringify([
          "Consult cardiologist immediately",
          "Monitor BP regularly",
        ])
      : JSON.stringify([
          "Maintain heart-healthy lifestyle",
          "Annual screening recommended",
        ]);

    // 5. Create report
    const report = await prisma.report.create({
      data: {
        analysisResultId: analysisId,
        patientInfo,
        ecgParameters,
        recommendations,
      },
    });

    return sendSuccess(res, 201, "Report generated successfully.", {
      report: {
        id: report.id,
        analysisResultId: report.analysisResultId,
        generatedDate: report.generatedDate,
      },
    });
  } catch (error) {
    console.error("Generate report error:", error);
    return sendError(res, 500, "Server error generating report.");
  }
};

// ═════════════════════════════════════════════════════════════
// GET REPORT
// GET /api/reports/:id
// ═════════════════════════════════════════════════════════════
export const getReport = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const report = await prisma.report.findUnique({
      where: { id },
      include: {
        analysisResult: {
          include: {
            patient: { include: { user: true } },
            doctor: { include: { user: true } },
            ecgUpload: true,
          },
        },
      },
    });

    if (!report) return sendError(res, 404, "Report not found.");

    // Access permissions
    if (
      userRole === "PATIENT" &&
      report.analysisResult.patient.userId !== userId
    ) {
      return sendError(res, 403, "Access denied.");
    }

    if (userRole === "DOCTOR") {
      const doctor = await prisma.doctor.findUnique({ where: { userId } });
      if (doctor && report.analysisResult.doctorId !== doctor.id) {
        return sendError(res, 403, "Access denied.");
      }
    }

    return sendSuccess(res, 200, "Report fetched.", {
      report: {
        id: report.id,
        generatedDate: report.generatedDate,
        patientInfo: JSON.parse(report.patientInfo),
        ecgParameters: JSON.parse(report.ecgParameters),
        recommendations: JSON.parse(report.recommendations),
        analysisResult: report.analysisResult,
      },
    });
  } catch (error) {
    return sendError(res, 500, "Server error fetching report.");
  }
};

// ═════════════════════════════════════════════════════════════
// GET REPORT BY ANALYSIS ID
// GET /api/reports/analysis/:analysisId
// ═════════════════════════════════════════════════════════════
export const getReportByAnalysisId = async (req: Request, res: Response) => {
  try {
    const analysisId = req.params.analysisId as string;

    const report = await prisma.report.findUnique({
      where: { analysisResultId: analysisId },
    });

    if (!report) return sendError(res, 404, "No report found.");

    // Manually setting ID for the shared getter function
    req.params.id = report.id;
    return getReport(req, res);
  } catch (error) {
    return sendError(res, 500, "Server error.");
  }
};
