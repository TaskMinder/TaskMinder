import { NextFunction, Request, Response } from "express";
import { assertNoBlockedWord, censorBlockedWords } from "../utils/word.filter.js";

function censorTexts(value: unknown): unknown {
  if (typeof value === "string") return censorBlockedWords(value);
  if (Array.isArray(value)) return value.map(censorTexts);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, censorTexts(entry)]));
  }
  return value;
}

function collectTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(collectTexts);
  return [];
}

// replaces blocked words in body fields (or texts inside of them) with "***" and lets the request through.
// Use after validate(), personal homework and events only visible to their owner and not checked
export function filterWords(...fields: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.body.isPersonal !== true) {
      for (const field of fields) {
        if (field in req.body) req.body[field] = censorTexts(req.body[field]);
      }
    }
    next();
  };
}

// rejects request if one of body fields contains blocked word
export function rejectBlockedWords(...fields: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fields.flatMap(field => collectTexts(req.body[field])).forEach(assertNoBlockedWord);
    next();
  };
}
