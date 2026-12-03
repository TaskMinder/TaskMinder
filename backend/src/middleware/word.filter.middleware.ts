import { NextFunction, Request, Response } from "express";
import { throwError } from "../utils/common.functions.js";
import { findBlockedWord } from "../utils/word.filter.js";

function collectTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(collectTexts);
  return [];
}

// rejects the request if one of the body fields (or a text inside of them) contains a blocked word.
// Use after validate(). Personal homework and events are only visible to their owner and not checked
export function filterWords(...fields: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.body.isPersonal !== true) {
      for (const text of fields.flatMap(field => collectTexts(req.body[field]))) {
        const word = findBlockedWord(text);
        if (word !== null) throwError("Unprocessable Entity", 422, "Text contains blocked word: " + word);
      }
    }
    next();
  };
}
