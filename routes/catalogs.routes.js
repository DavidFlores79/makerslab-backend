const { Router } = require('express');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { getPaymentMethods, getPaymentStatus, getUserDashboard, getUserInfo, getUsers, getRoles, getCategories } = require('../controllers/catalogs.controller');
const { checkRoleAuth, checkSelfOrRole } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');
const router = Router()

router.get('/payment-methods',[
    validateJWT,
], getPaymentMethods);

router.get('/payment-status',[
    validateJWT,
], getPaymentStatus);

router.get('/users',[
    validateJWT,
    checkRoleAuth([SUPER_ROLE, ADMIN_ROLE]),
], getUsers);

router.get('/roles',[
    validateJWT,
], getRoles);

router.get('/categories',[
    validateJWT,
], getCategories);

router.get('/user-dashboard/:id',[
    validateJWT,
    checkSelfOrRole([SUPER_ROLE, ADMIN_ROLE]),
], getUserDashboard);

router.get('/user-info/:id',[
    validateJWT,
    checkSelfOrRole([SUPER_ROLE, ADMIN_ROLE]),
], getUserInfo);

module.exports = router