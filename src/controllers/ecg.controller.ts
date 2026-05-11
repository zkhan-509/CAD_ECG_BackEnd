// CAD-server/src/controllers/ecg.controller.ts
import { Request, Response } from "express";
import prisma from "../config/database";
import { sendSuccess, sendError } from "../utils/helpers";
import path from "path";
import fs from "fs";

// ─────────────────────────────────────────
// UPLOAD ECG
// POST /api/ecg/upload
// ─────────────────────────────────────────
export const uploadECG = async (req: Request, res: Response) => {
  try {
    const uploadedFiles = req.files as Express.Multer.File[];
    if (!uploadedFiles || uploadedFiles.length === 0) {
      return sendError(res, 400, "No ECG files uploaded.");
    }

    const heaFile = uploadedFiles.find(f => f.originalname.endsWith('.hea'));
    const datFile = uploadedFiles.find(f => f.originalname.endsWith('.dat'));

    if (!heaFile || !datFile) {
      return sendError(res, 400, "Both .hea and .dat files required.");
    }

    const file = heaFile;

    const patientIdRaw = req.body.patientId;
    const patientId = Array.isArray(patientIdRaw)
      ? (patientIdRaw[0] as string)
      : (patientIdRaw as string | undefined);

    const userRole = req.user!.role;
    const userId = req.user!.id;

    let finalPatientId: string;
    let doctorId: string | null = null;

    if (userRole === "PATIENT") {
      const patient = await prisma.patient.findUnique({
        where: { userId },
        include: { user: true },
      });
      if (!patient) return sendError(res, 404, "Patient profile not found.");
      finalPatientId = patient.id;
    } else if (userRole === "DOCTOR") {
      if (!patientId) return sendError(res, 400, "Patient ID required.");
      const patient = await prisma.patient.findUnique({ where: { id: patientId } });
      if (!patient) return sendError(res, 404, "Patient not found.");
      finalPatientId = patient.id;
      const doctor = await prisma.doctor.findUnique({ where: { userId } });
      if (!doctor) return sendError(res, 404, "Doctor profile not found.");
      doctorId = doctor.id;
    } else {
      return sendError(res, 403, "Invalid user role.");
    }

    const fileType = path.extname(file.originalname).substring(1).toLowerCase();

    const ecgUpload = await prisma.eCGUpload.create({
      data: {
        patientId: finalPatientId,
        doctorId: doctorId,
        fileName: file.originalname,
        fileSize: file.size,
        fileType,
        filePath: file.path,
        status: "PENDING",
      },
      include: {
        patient: { include: { user: true } },
        doctor: { include: { user: true } },
      },
    });

    return sendSuccess(res, 201, "ECG file uploaded successfully.", {
      upload: {
        id: ecgUpload.id,
        fileName: ecgUpload.fileName,
        status: ecgUpload.status,
        patient: ecgUpload.patient.user.name,
        uploadedBy: ecgUpload.doctor?.user?.name ?? ecgUpload.patient.user.name,
      },
    });
  } catch (error) {
    console.error("Upload ECG error:", error);
    return sendError(res, 500, "Server error during file upload.");
  }
};

// ─────────────────────────────────────────
// GET ECG SIGNAL DATA
// GET /api/ecg/:id/signal
// ─────────────────────────────────────────
export const getECGSignal = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const ecgUpload = await prisma.eCGUpload.findUnique({
      where: { id },
      include: {
        patient: { include: { user: true } },
        doctor: { include: { user: true } },
      },
    });

    if (!ecgUpload) return sendError(res, 404, "ECG upload not found.");
    if (userRole === "PATIENT" && ecgUpload.patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    return sendSuccess(res, 200, "ECG signal data fetched.", {
      id: ecgUpload.id,
      fileName: ecgUpload.fileName,
      samplingRate: ecgUpload.samplingRate ?? 360,
      duration: ecgUpload.duration ?? 10,
      patient: { name: ecgUpload.patient.user.name },
      uploadedBy: ecgUpload.doctor?.user?.name ?? "Self",
    });
  } catch (error) {
    return sendError(res, 500, "Server error fetching ECG signal.");
  }
};

// ─────────────────────────────────────────
// GET ALL ECG UPLOADS FOR A PATIENT
// GET /api/ecg/patient/:patientId/uploads
// ─────────────────────────────────────────
export const getPatientUploads = async (req: Request, res: Response) => {
  try {
    const patientId = req.params.patientId as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { user: true },
    });

    if (!patient) return sendError(res, 404, "Patient not found.");
    if (userRole === "PATIENT" && patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    const uploads = await prisma.eCGUpload.findMany({
      where: { patientId },
      orderBy: { uploadDate: "desc" },
      include: { doctor: { include: { user: true } } },
    });

    return sendSuccess(res, 200, "Patient uploads fetched successfully.", {
      patient: { name: patient.user.name },
      uploads: uploads.map((u) => ({
        id: u.id,
        fileName: u.fileName,
        status: u.status,
        uploadedBy: u.doctor?.user?.name ?? "Self",
      })),
    });
  } catch (error) {
    return sendError(res, 500, "Server error fetching patient uploads.");
  }
};

// ─────────────────────────────────────────
// ANALYZE ECG
// POST /api/ecg/:id/analyze
// ─────────────────────────────────────────
export const analyzeECG = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const ecgUpload = await prisma.eCGUpload.findUnique({
      where: { id },
      include: { patient: true },
    });

    if (!ecgUpload) return sendError(res, 404, "ECG upload not found.");
    if (userRole === "PATIENT" && ecgUpload.patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    const existingResult = await prisma.analysisResult.findUnique({
      where: { ecgUploadId: id },
    });
    if (existingResult) {
      return sendError(res, 400, "ECG has already been analyzed.");
    }

    await prisma.eCGUpload.update({
      where: { id },
      data: { status: "PROCESSING" },
    });

    // Find matching .dat file in uploads folder
    const heaPath = ecgUpload.filePath;
    const uploadDir = path.dirname(heaPath);
    const baseName = path.basename(heaPath, '.hea').split('-')[0];
    const allFiles = fs.readdirSync(uploadDir);
    // Same timestamp wali .dat file dhundho
    // Upload time ke qareeb wali .dat file dhundho
    // HEA filename se timestamp nikalo
    const heaFileName = path.basename(heaPath, '.hea');
    const heaTs = parseInt(heaFileName.replace(baseName + '-', '').split('-')[0]);
    console.log("heaFileName:", heaFileName, "heaTs:", heaTs);
    
    const datFiles = allFiles
      .filter(f => f.startsWith(baseName) && f.endsWith(".dat"))
      .map(f => {
        const tsStr = f.replace(baseName + '-', '').split('-')[0];
        const ts = parseInt(tsStr);
        return { name: f, diff: Math.abs(ts - heaTs) };
      })
      .sort((a, b) => a.diff - b.diff);
    
    console.log("heaTs:", heaTs, "top datFiles:", datFiles.slice(0,3));
    
    const datFileName = datFiles[0]?.name;

    if (!datFileName) {
      await prisma.eCGUpload.update({ where: { id }, data: { status: "FAILED" } });
      return sendError(res, 400, "Matching .dat file not found.");
    }

    const datPath = path.join(uploadDir, datFileName);

    const { spawn } = await import("child_process");
    const pythonScript = path.join(__dirname, "../../ml_engine/predict.py");

    const pythonProcess = spawn(
      '"C:\\Program Files\\Python313\\python.exe"',
      [pythonScript, ecgUpload.filePath, datPath],
      { shell: true }
    );

    let pythonOutput = "";
    let pythonError = "";

    pythonProcess.stdout.on("data", (data) => (pythonOutput += data.toString()));
    pythonProcess.stderr.on("data", (data) => (pythonError += data.toString()));

    pythonProcess.on("close", async (code) => {
      try {
        if (code !== 0) {
          console.error("Python error:", pythonError);
          await prisma.eCGUpload.update({ where: { id }, data: { status: "FAILED" } });
          return;
        }

        const analysisData = JSON.parse(pythonOutput.trim());

        await prisma.analysisResult.create({
          data: {
            ecgUploadId: id,
            patientId: ecgUpload.patientId,
            doctorId: ecgUpload.doctorId,
            isCADDetected: analysisData.cad_detected,
            confidenceScore: analysisData.confidence / 100,
            stDepression: analysisData.st_depression,
            tWaveInversion: analysisData.t_wave_inversion,
            qrsDuration: analysisData.qrs_duration,
            heartRate: analysisData.heart_rate,
            modelVersion: analysisData.model_version,
            analysisTime: (analysisData.processing_time_ms || 0) / 1000,
          },
        });

        await prisma.eCGUpload.update({ where: { id }, data: { status: "COMPLETED" } });
      } catch (err) {
        console.error("Analysis completion error:", err);
        await prisma.eCGUpload.update({ where: { id }, data: { status: "FAILED" } });
      }
    });

    return res.status(202).json({ success: true, message: "Analysis started." });
  } catch (error) {
    return sendError(res, 500, "Server error during analysis.");
  }
};

// ─────────────────────────────────────────
// GET ANALYSIS RESULT
// GET /api/ecg/:id/result
// ─────────────────────────────────────────
export const getAnalysisResult = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userRole = req.user!.role;
    const userId = req.user!.id;

    const ecgUpload = await prisma.eCGUpload.findUnique({
      where: { id },
      include: {
        patient: { include: { user: true } },
        doctor: { include: { user: true } },
        result: true,
      },
    });

    if (!ecgUpload) return sendError(res, 404, "ECG upload not found.");
    if (userRole === "PATIENT" && ecgUpload.patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }
    if (!ecgUpload.result) {
      return sendError(res, 404, "No analysis result found.");
    }

    return sendSuccess(res, 200, "Analysis result fetched successfully.", {
      ecg: {
        id: ecgUpload.id,
        fileName: ecgUpload.fileName,
        status: ecgUpload.status,
      },
      result: ecgUpload.result,
      patient: { name: ecgUpload.patient.user.name },
    });
  } catch (error) {
    return sendError(res, 500, "Server error fetching result.");
  }
};
// ─────────────────────────────────────────
// DELETE ECG UPLOAD
// DELETE /api/ecg/:id
// ─────────────────────────────────────────
export const deleteECG = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userId = req.user!.id;
    const userRole = req.user!.role;

    const ecgUpload = await prisma.eCGUpload.findUnique({
      where: { id },
      include: { patient: true },
    });

    if (!ecgUpload) return sendError(res, 404, "ECG upload not found.");

    if (userRole === "PATIENT" && ecgUpload.patient.userId !== userId) {
      return sendError(res, 403, "Access denied.");
    }

    await prisma.eCGUpload.delete({ where: { id } });

    return sendSuccess(res, 200, "ECG upload deleted successfully.", {});
  } catch (error) {
    console.error("Delete ECG error:", error);
    return sendError(res, 500, "Server error deleting ECG.");
  }
};