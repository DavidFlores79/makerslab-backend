const { Router } = require('express');
const { searchData, searchError, searchCollection } = require('../controllers/search.controller')

const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');

const router = Router();

router.use(validateJWT, checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]));

router.get('/', searchError)
router.get('/:coleccion', searchError)
router.get('/:coleccion/:termino', searchData)
router.post('/:coleccion', searchCollection)

module.exports = router;