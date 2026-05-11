import { Request, Response } from "express";
import prisma from "../config/database";
import { sendSuccess, sendError } from "../utils/helpers";

export const updateProfile = async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { name, dateOfBirth, gender, bloodGroup } = req.body;

    await prisma.user.update({
      where: { id: userId },
      data: { name },
    });

    const patient = await prisma.patient.findUnique({ where: { userId } });
    if (patient) {
      await prisma.patient.update({
        where: { userId },
        data: {
          dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
          gender: gender || undefined,
          bloodGroup: bloodGroup || undefined,
        },
      });
    }

    return sendSuccess(res, 200, "Profile updated successfully.", {});
  } catch (error) {
    console.error("Update profile error:", error);
    return sendError(res, 500, "Server error updating profile.");
  }
};