const { Router } = require('express');
const { check, body } = require('express-validator')
const { getData, postData, updateData, deleteData, getProfile, getProfileByRole, getMenuByRole, getMenu } = require('../controllers/module_permission_role.controller');
const { validateModuleById, validateRoleById, existProfile, validateProfileById, validatePermissionById } = require('../helpers/db_validators.helper');
const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { Validator } = require('../middlewares/validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.get('/', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], getData);

router.get('/menu', [
    validateJWT,
], getMenu);

router.get('/:role_id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('role_id', 'No es un id válido.').isMongoId(),
    check('role_id').custom( validateRoleById ),
    Validator
], getProfileByRole);

router.get('/:role_id/menu', [
    validateJWT,
    check('role_id', 'No es un id válido.').isMongoId(),
    check('role_id').custom( validateRoleById ),
    Validator
], getMenuByRole);

router.get('/:role_id/:module_id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('role_id', 'No es un id válido.').isMongoId(),
    check('module_id', 'No es un id válido.').isMongoId(),
    check('module_id').custom( validateModuleById ),
    check('role_id').custom( validateRoleById ),
    Validator
], getProfile);
router.post('/',[
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('profile.*.module', 'El módulo es obligatorio.').not().isEmpty(),
    check('profile.*.module', 'No es un id válido.').isMongoId(),
    check('profile.*.module').custom( validateModuleById ),
    check('profile.*.role', 'El rol es obligatoria.').not().isEmpty(),
    Validator
], postData);
router.put('/:id', [
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
    check('id').custom( validateProfileById ),
    check('module', 'El módulo es obligatorio.').not().isEmpty(),
    check('module', 'No es un id válido.').isMongoId(),
    check('module').custom( validateModuleById ),
    check('role', 'El rol es obligatoria.').not().isEmpty(),
    check('role').custom( validateRoleById ),
    check('role', 'No es un id válido.').isMongoId(),
    check('permissions.*', 'No es un id válido.').isMongoId(),
    Validator,
    check('permissions.*').custom( validatePermissionById ),
    Validator
], updateData);

router.delete('/:id', [
    validateJWT,
    checkRoleAuth(['SUPER_ROLE', 'ADMIN_ROLE']),
    check('id', 'No es un id válido.').isMongoId(),
    check('id').custom( validateProfileById ),
], deleteData);

module.exports = router