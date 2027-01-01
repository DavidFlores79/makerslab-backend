const { Router } = require('express');
const { check } = require('express-validator');
const { uploadImage, uploadFile, showImage, uploadImageCloudinary, uploadCloudinary } = require('../controllers/uploads.controller');
const { coleccionesPermitidas, validateUserById } = require('../helpers/db_validators.helper');

const { Validator } = require('../middlewares/validator.middleware');
const collections = ['users', 'products', 'modules', 'permissions', 'posters', 'summaries', 'chat'];

const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { checkRoleAuth, checkSelfOrRole } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');

const router = Router()

// Users can replace their own picture; every other image is managed by admins
const canReplaceImage = (req, res, next) => {
    const guard = req.params.coleccion === 'users' ? checkSelfOrRole : checkRoleAuth
    return guard([SUPER_ROLE, ADMIN_ROLE])(req, res, next)
}

router.post('/', validateJWT, uploadFile)
router.put('/:coleccion/:id', [
    validateJWT,
    canReplaceImage,
    check('id', 'No es un id válido.').isMongoId(),
    // TODO: checkIdExistInCollection(['id', 'coleccion']),
    check('coleccion').custom( c => coleccionesPermitidas( c, collections) ),
    Validator
], uploadImage)
router.get('/:coleccion/:id', [
    check('id', 'No es un id válido.').isMongoId(),
    // TODO: checkIdExistInCollection(['id', 'coleccion']),
    check('coleccion').custom( c => coleccionesPermitidas( c, collections) ),
    Validator
], showImage)

router.put('/cloud/:coleccion/:id', [
    validateJWT,
    canReplaceImage,
    check('id', 'No es un id válido.').isMongoId(),
    // TODO: checkIdExistInCollection(['id', 'coleccion']),
    check('coleccion').custom( c => coleccionesPermitidas( c, collections) ),
    Validator
], uploadImageCloudinary)

router.post('/cloud/:coleccion', [
    validateJWT,
    check('coleccion').custom( c => coleccionesPermitidas( c, collections) ),
    Validator
], uploadCloudinary)


module.exports = router