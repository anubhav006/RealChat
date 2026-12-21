import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { createConversation, getMyConversations, searchUsers } from "../controllers/conversation.js";

const router = Router();
router.get("/users", protect, searchUsers);
router.post("/", protect, createConversation);
router.get("/", protect, getMyConversations);
export default router;
