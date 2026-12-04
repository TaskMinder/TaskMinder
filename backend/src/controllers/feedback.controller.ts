import { Request, Response, NextFunction } from "express";
import feedbackService from "../services/feedback.service.js";

export const createFeedback = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await feedbackService.createFeedback(req.body, req.session, {
      apiVersion: req.apiVersion,
      userAgent: req.get("user-agent")
    });
    res.sendStatus(201);
  }
  catch (error) {
    next(error);
  }
};

export default {
  createFeedback
};
