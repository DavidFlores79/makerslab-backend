const { Router } = require('express');
const { check } = require('express-validator')
const { getData, postData, updateData, deleteData } = require('../controllers/permissions.controller');
const { validatePermissionById } = require('../helpers/db_validators.helper');
const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { Validator } = require('../middlewares/validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.get('/', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], getData);
router.post('/',[
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('name', 'El nombre es obligatorio.').not().isEmpty(),
    Validator
], postData);
router.put('/:id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validatePermissionById ),
    check('name', 'El nombre es obligatorio.').not().isEmpty(),
    Validator
], updateData);

router.delete('/:id', [
    validateJWT,
    checkRoleAuth(['SUPER_ROLE', 'ADMIN_ROLE']),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validatePermissionById ),
], deleteData);

module.exports = router