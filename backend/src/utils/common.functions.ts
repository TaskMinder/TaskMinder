import { randomInt } from "node:crypto";
import { RequestError } from "../@types/requestError.js";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

// for callbacks that take an error (multer), where throwing would not reach error handler
export function createRequestError(name: string, status: number, message: string, expected = true): RequestError {
  return { name, status, message, expected };
}

export function throwError(name: string, status: number, message: string, expected = true): never {
  throw createRequestError(name, status, message, expected);
}

export function BigIntreplacer(key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export function generateRandomBase62String(length = 20): string {
  let result = "";
  for (let i = 0; i < length; i++) {
    result += BASE62[randomInt(0, BASE62.length)];
  }
  return result;
}
