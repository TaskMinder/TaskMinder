import { Request, Response, NextFunction } from "express";
import logger from "../config/logger.js";
import { throwError } from "../utils/common.functions.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// "same-site" is refused too: other subdomains (landing, monitoring, moderation) are same site and
// would get session cookie despite SameSite=Lax
function isCrossOrigin(req: Request): boolean {
  const secFetchSite = req.header("sec-fetch-site");
  if (secFetchSite !== undefined) {
    return secFetchSite !== "same-origin" && secFetchSite !== "none";
  }
  // Sec-Fetch-Site only sent to HTTPS and localhost
  // older browsers and plain HTTP hosts fall back to Origin
  const origin = req.header("origin");
  if (origin === undefined) {
    // no browser request, so no cookies third party could have made it send
    return false;
  }
  try {
    // req.host comes from X-Forwarded-Host behind the proxy and keeps port
    return new URL(origin).host !== req.host.toLowerCase();
  }
  catch {
    // "null" from sandboxed frames and privacy-sensitive redirects
    return true;
  }
}

// for panel API: not even other hosts of this site (the app) may call it
export function sameOriginOnly(req: Request, res: Response, next: NextFunction): void {
  const secFetchSite = req.header("sec-fetch-site");
  if (secFetchSite && !["same-origin", "none"].includes(secFetchSite)) {
    res.status(403).json({ message: "Forbidden" });
    return;
  }
  next();
}

export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || !isCrossOrigin(req)) {
    return next();
  }
  logger.warn("CSRF Check: cross-origin request refused", {
    method: req.method,
    path: req.path,
    secFetchSite: req.header("sec-fetch-site"),
    origin: req.header("origin")
  });
  throwError("Forbidden", 403, "CSRF Check failed: cross-origin requests are not allowed");
}
