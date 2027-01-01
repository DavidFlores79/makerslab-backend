const roleModel = require('../models/role.model')
const { USER_ROLE, ADMIN_ROLE, SUPER_ROLE } = require('../config/constants')

// Guards compare these roles by name, so they can't be renamed or deleted
const BUILT_IN_ROLES = [USER_ROLE, ADMIN_ROLE, SUPER_ROLE]

// Reads the role from the database: req.user.role is only the id
const getActorRoleName = async (req) => (await roleModel.findById(req.user.role))?.name

// Any role other than the default one, custom roles included. What they can do is set by their permissions
const isStaff = async (req) => {
    const roleName = await getActorRoleName(req)
    return !!roleName && roleName !== USER_ROLE
}

// Filter for updating a user: only a super admin can match another super admin.
// It is part of the query so a role change in between can't slip through
const manageableUserFilter = async (actorRoleName, id) => {
    if (actorRoleName === SUPER_ROLE) return { _id: id }
    const superRoles = await roleModel.find({ name: SUPER_ROLE }).distinct('_id')
    return { _id: id, role: { $nin: superRoles } }
}

const canAssignRole = async (actorRoleName, roleId) => {
    if (actorRoleName === SUPER_ROLE) return true
    const role = await roleModel.findById(roleId)
    return !!role && role.name !== SUPER_ROLE
}

module.exports = { BUILT_IN_ROLES, getActorRoleName, isStaff, manageableUserFilter, canAssignRole }
