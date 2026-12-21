import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { getMessages } from "../controllers/message.js";

const router = Router();
router.get("/:conversationId", protect, getMessages);
export default router;
