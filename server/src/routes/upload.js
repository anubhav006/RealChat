import { Router } from "express";
import multer from "multer";
import { protect } from "../middleware/auth.js";
import cloudinary from "../config/cloudinary.js";

const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE },
  fileFilter: (req, file, cb) => {
    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.mimetype)) {
      return cb(new Error("Only JPG, PNG, GIF or WebP images are allowed"));
    }
    cb(null, true);
  },
});

const router = Router();

router.post("/", protect, (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "Image is too large (max 5 MB)" : err.message;
      return res.status(400).json({ message });
    }
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });

    const stream = cloudinary.uploader.upload_stream(
      { folder: "chat-app", resource_type: "image" },
      (error, result) => {
        if (error) {
          console.error("Cloudinary error:", error.message || error);
          return res.status(502).json({ message: "Upload failed. Try again." });
        }
        res.status(201).json({
          url: result.secure_url,
          kind: "image",
          width: result.width,
          height: result.height,
        });
      }
    );
    stream.end(req.file.buffer);
  });
});

export default router;