const { Router } = require('express');
const { verifyGuestToken, validateJWT } = require('../middlewares/validar-jwt.middleware');
const { sendContactEmail, sendInformacionEmail } = require('../controllers/email.controller');
const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.post('/',[
    verifyGuestToken,
], sendContactEmail);

router.post('/notification',[
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], sendInformacionEmail);

module.exports = router