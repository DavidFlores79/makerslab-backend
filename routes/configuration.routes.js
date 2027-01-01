const { Router } = require('express');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { getConfigurations, getAllConfigurations, updateConfigurations } = require('../controllers/configuration.controller');
const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.get('/', getConfigurations);
router.get('/all', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], getAllConfigurations);
router.put('/', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], updateConfigurations);

module.exports = router