const { Router } = require('express');
const { check } = require('express-validator')
const { getData, postData, updateData, deleteData, showData } = require('../controllers/roles.controller');
const { existRoleName, validateRoleById, validateModulesById, validateModuleById } = require('../helpers/db_validators.helper');
const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { Validator } = require('../middlewares/validator.middleware');
const { checkPermissions } = require('../middlewares/permission-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.get('/', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    // checkPermissions(['VISUALIZAR'])
], getData);
router.get('/:id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    // checkPermissions(['CREAR']),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validateRoleById ),
], showData);
router.post('/',[
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('name', 'El nombre es obligatorio.').not().isEmpty(),
    check('status', 'El status debe ser de tipo Boolean.').isBoolean(),
    check('name').custom( existRoleName ),
    // check('modules.*', 'No es un id válido.').isMongoId(),
    // check('modules.*').custom( validateModuleById ),
    Validator
], postData);
router.put('/:id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    // checkPermissions(['MODIFICAR']),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validateRoleById ),
    check('name').custom( existRoleName ),
    // check('modules', 'No es un id válido.').isMongoId(),
    // check('modules').custom( validateModuleById ),
    Validator
], updateData);

router.delete('/:id', [
    // checkPermissions(['ELIMINAR']),
    validateJWT,
    checkRoleAuth(['SUPER_ROLE', 'ADMIN_ROLE']),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validateRoleById ),
    Validator
], deleteData);

module.exports = router