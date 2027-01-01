const { Router } = require('express');
const { validateJWT } = require('../middlewares/validar-jwt.middleware');
const { 
    getActiveLegalDocuments,
    getAllLegalDocuments,
    getLegalDocumentById,
    createLegalDocument,
    updateLegalDocument,
    activateLegalDocument,
    deactivateLegalDocument,
    deleteLegalDocument
} = require('../controllers/legal_documents.controller');
const { 
    validateCreateLegalDocument,
    validateUpdateLegalDocument 
} = require('../validators/legal_document.validator');
const { Validator } = require('../middlewares/validator.middleware');

const { checkRoleAuth } = require('../middlewares/role-validator.middleware');
const { SUPER_ROLE, ADMIN_ROLE } = require('../config/constants');

const router = Router();
const adminOnly = [validateJWT, checkRoleAuth([SUPER_ROLE, ADMIN_ROLE])];

// Public routes - No authentication required
router.get('/active', getActiveLegalDocuments);
router.get('/', getAllLegalDocuments);
router.get('/:id', getLegalDocumentById);

// Protected routes - Admin role required

router.post('/', [
    adminOnly,
    validateCreateLegalDocument,
    Validator
], createLegalDocument);

router.put('/:id', [
    adminOnly,
    validateUpdateLegalDocument,
    Validator
], updateLegalDocument);

router.patch('/:id/activate', adminOnly, activateLegalDocument);
router.patch('/:id/deactivate', adminOnly, deactivateLegalDocument);

router.delete('/:id', adminOnly, deleteLegalDocument);

module.exports = router;
