// CAD-server/src/controllers/dashboard.controller.ts
//
// Dashboard statistics and data for doctors and patients

import { Request, Response } from "express";
import prisma from "../config/database";
import { sendSuccess, sendError } from "../utils/helpers";

// ═════════════════════════════════════════════════════════════
// DOCTOR DASHBOARD
// GET /api/dashboard/doctor
// ═════════════════════════════════════════════════════════════
export const getDoctorDashboard = async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    // 1. Get doctor profile
    const doctor = await prisma.doctor.findUnique({
      where: { userId },
      include: { user: true },
    });

    if (!doctor) {
      return sendError(res, 404, "Doctor profile not found.");
    }

    // 2. Get total patients (unique patients the doctor has uploaded ECGs for)
    const uniquePatients = await prisma.eCGUpload.findMany({
      where: { doctorId: doctor.id },
      select: { patientId: true },
      distinct: ["patientId"],
    });

    const totalPatients = uniquePatients.length;

    // 3. Get analyses today
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const analysesToday = await prisma.analysisResult.count({
      where: {
        doctorId: doctor.id,
        analysisDate: {
          gte: today,
        },
      },
    });

    // 4. Calculate CAD detection rate
    const totalAnalyses = await prisma.analysisResult.count({
      where: { doctorId: doctor.id },
    });

    const cadDetected = await prisma.analysisResult.count({
      where: {
        doctorId: doctor.id,
        isCADDetected: true,
      },
    });

    const cadDetectionRate =
      totalAnalyses > 0
        ? ((cadDetected / totalAnalyses) * 100).toFixed(1)
        : "0.0";

    // 5. Calculate average confidence
    const analyses = await prisma.analysisResult.findMany({
      where: { doctorId: doctor.id },
      select: { confidenceScore: true },
    });

    const avgConfidence =
      analyses.length > 0
        ? (
            (analyses.reduce((sum, a) => sum + a.confidenceScore, 0) /
              analyses.length) *
            100
          ).toFixed(1)
        : "0.0";

    // 6. Get recent patients (last 10)
    const recentAnalyses = await prisma.analysisResult.findMany({
      where: { doctorId: doctor.id },
      orderBy: { analysisDate: "desc" },
      take: 10,
      include: {
        patient: {
          include: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        ecgUpload: {
          select: {
            id: true,
            fileName: true,
          },
        },
      },
    });

    const recentPatients = recentAnalyses.map((analysis) => ({
      ecgId: analysis.ecgUpload.id,
      patientName: analysis.patient.user.name,
      patientEmail: analysis.patient.user.email,
      date: analysis.analysisDate,
      status: analysis.isCADDetected ? "CAD Detected" : "Normal",
      risk: analysis.isCADDetected
        ? analysis.confidenceScore > 0.8
          ? "High"
          : "Medium"
        : "Low",
      confidence: (analysis.confidenceScore * 100).toFixed(1) + "%",
    }));

    // 7. Return dashboard data
    return sendSuccess(
      res,
      200,
      "Doctor dashboard data fetched successfully.",
      {
        doctor: {
          name: doctor.user.name,
          email: doctor.user.email,
          specialization: doctor.specialization,
          hospitalName: doctor.hospitalName,
        },
        stats: {
          totalPatients,
          analysesToday,
          cadDetectionRate: cadDetectionRate + "%",
          avgConfidence: avgConfidence + "%",
        },
        recentPatients,
      },
    );
  } catch (error) {
    console.error("Get doctor dashboard error:", error);
    return sendError(res, 500, "Server error fetching dashboard data.");
  }
};

// ═════════════════════════════════════════════════════════════
// PATIENT DASHBOARD
// GET /api/dashboard/patient
// ═════════════════════════════════════════════════════════════
export const getPatientDashboard = async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    // 1. Get patient profile
   const patient = await prisma.patient.findMany({
      include: { user: true },
    });

    if (!patient) {
      return sendError(res, 404, "Patient profile not found.");
    }

    // 2. Get latest test date
    const latestAnalysis = await prisma.analysisResult.findFirst({
      where: { patientId: patient.id },
      orderBy: { analysisDate: "desc" },
      select: {
        analysisDate: true,
        isCADDetected: true,
        confidenceScore: true,
        heartRate: true,
      },
    });

    // 3. Count total tests
    const totalTests = await prisma.analysisResult.count({
      where: { patientId: patient.id },
    });

    // 4. Get recent activity (last 5 analyses)
    const recentActivity = await prisma.analysisResult.findMany({
      where: { patientId: patient.id },
      orderBy: { analysisDate: "desc" },
      take: 5,
      include: {
        ecgUpload: {
          select: {
            id: true,
            fileName: true,
          },
        },
        doctor: {
          include: {
            user: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    const timeline = recentActivity.map((analysis) => ({
      id: analysis.id,
      ecgId: analysis.ecgUpload.id,
      fileName: analysis.ecgUpload.fileName,
      date: analysis.analysisDate,
      result: analysis.isCADDetected ? "CAD Detected" : "Normal",
      confidence: (analysis.confidenceScore * 100).toFixed(1) + "%",
      uploadedBy: analysis.doctor ? analysis.doctor.user.name : "Self",
    }));

    // 5. Check for alerts (CAD detected in recent tests)
    const hasAlert = latestAnalysis && latestAnalysis.isCADDetected;

    // 6. Return dashboard data
    return sendSuccess(
      res,
      200,
      "Patient dashboard data fetched successfully.",
      {
        patient: {
          name: patient.user.name,
          email: patient.user.email,
          dateOfBirth: patient.dateOfBirth,
          gender: patient.gender,
          bloodGroup: patient.bloodGroup,
        },
        stats: {
          lastTestDate: latestAnalysis?.analysisDate || null,
          lastResult: latestAnalysis
            ? latestAnalysis.isCADDetected
              ? "CAD Detected"
              : "Normal"
            : "No tests yet",
          heartRate: latestAnalysis?.heartRate || null,
          totalTests,
        },
        alert: hasAlert
          ? {
              type: "warning",
              message:
                "CAD detected in your recent test. Please consult with your doctor.",
              confidence:
                (latestAnalysis!.confidenceScore * 100).toFixed(1) + "%",
            }
          : null,
        recentActivity: timeline,
      },
    );
  } catch (error) {
    console.error("Get patient dashboard error:", error);
    return sendError(res, 500, "Server error fetching dashboard data.");
  }
};
