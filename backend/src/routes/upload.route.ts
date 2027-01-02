import express from "express";
import { rateLimit } from "express-rate-limit";
import uploadController from "../controllers/upload.controller.js";
import checkAccess from "../middleware/access.middleware.js";
import { protectDemoUploads } from "../middleware/demo.middleware.js";
import uploadMiddleware from "../middleware/upload.middleware.js";
import { validate } from "../middleware/validation.middleware.js";
import { filterWords } from "../middleware/word.filter.middleware.js";
import { 
  deleteUploadSchema, 
  getUploadFileSchema, 
  getUploadMetadataSchema,
  editUploadSchema, 
  uploadFileSchema,
  pinUploadSchema,
  addUploadRequestSchema,
  deleteUploadRequestSchema
} from "../schemas/upload.schema.js";

// upload rate limiters
const readUploadLimiter = rateLimit({ windowMs: 1000, limit: 30 });
const writeUploadLimiter = rateLimit({ windowMs: 1000, limit: 10 });

const filterUploadWords = filterWords("uploadName", "uploadDescription");

const router = express.Router();

// get metadata
router.get("/", readUploadLimiter, checkAccess(["CLASS", "MEMBER"]), validate(getUploadMetadataSchema), uploadController.getUploadMetadata);
// get upload requests
router.get("/requests", readUploadLimiter, checkAccess(["CLASS", "MEMBER"]), uploadController.getUploadRequests);

// upload file: only temp storage and queuing
router.post(
  "/", 
  writeUploadLimiter, 
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  uploadMiddleware.checkClassFileCountLimit,
  // installs listeners for errors and fails
  uploadMiddleware.attachUploadCleanupOnFail,
  // check for multer limits
  uploadMiddleware.handleFileUpload,
  uploadMiddleware.normalizeFiles,
  uploadMiddleware.preflightStorageQuotaCheck,
  validate(uploadFileSchema),
  filterUploadWords,
  uploadController.queueFileUpload
);
// get single file (preview or download)
router.get("/:id", readUploadLimiter, checkAccess(["CLASS", "MEMBER"]), validate(getUploadFileSchema), uploadController.getUploadFile);
// edit file upload
router.patch(
  "/:id",
  writeUploadLimiter,
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  uploadMiddleware.checkClassFileCountLimit,
  uploadMiddleware.attachUploadCleanupOnFail,
  uploadMiddleware.handleFileUpload,
  validate(editUploadSchema),
  filterUploadWords,
  uploadMiddleware.normalizeFilesOptional,
  uploadMiddleware.preflightEditStorageQuotaCheck,
  uploadController.editUpload
);
// delete file upload
router.delete(
  "/:id",
  writeUploadLimiter,
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  validate(deleteUploadSchema),
  uploadController.deleteUpload
);
// pin file upload
router.patch(
  "/:id/pin",
  writeUploadLimiter,
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  validate(pinUploadSchema),
  uploadController.pinUpload
);

// add upload request
router.post(
  "/requests", 
  writeUploadLimiter, 
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  validate(addUploadRequestSchema), 
  filterWords("uploadRequestName"),
  uploadController.createUploadRequest
);
// delete upload request
router.delete(
  "/requests/:id", 
  writeUploadLimiter, 
  checkAccess(["CLASS", "EDITOR"]),
  protectDemoUploads,
  validate(deleteUploadRequestSchema), 
  uploadController.deleteUploadRequest
);

export default router;