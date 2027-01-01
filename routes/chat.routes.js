// routes/chat.routes.js
const express = require('express');
const { startConversation, sendMessage, getConversationHandler, resetConversation, getChatUsageStats } = require('../controllers/chatController');
const { startSchema, messageSchema } = require('../validators/chatValidators');
const validate = require('../middlewares/validate');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { checkSelfOrRole } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = express.Router();

router.post('/start', [
    validate(startSchema),
    validateJWT
], startConversation);
router.post('/message', validateJWT, validate(messageSchema), sendMessage);
router.get('/usage/stats', validateJWT, getChatUsageStats);
router.get('/:id', validateJWT, getConversationHandler);
router.get('/user/:userId', validateJWT, checkSelfOrRole([SUPER_ROLE, ADMIN_ROLE], 'userId'), getConversationHandler);
router.delete('/reset/:conversationId', validateJWT, resetConversation);

module.exports = router;