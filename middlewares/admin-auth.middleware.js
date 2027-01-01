const User = require('../models/user.model');
const { ADMIN_ROLE, SUPER_ROLE } = require('../config/constants');

// Reloads the user so blocking or demoting an admin takes effect on their open sessions
const requireAdminSession = async (req, res, next) => {
  if (!req.session || !req.session.adminUser) return res.redirect('/admin/login');
  try {
    const user = await User.findById(req.session.adminUser.id).populate('role');
    if (!user || !user.status || user.deleted || !isAdminRole(user.role?.name)) {
      return req.session.destroy(() => res.redirect('/admin/login'));
    }
    req.session.adminUser.role = user.role.name;
    return next();
  } catch (e) {
    return next(e);
  }
};

const isAdminRole = (roleName) => roleName === ADMIN_ROLE || roleName === SUPER_ROLE;

module.exports = { requireAdminSession, isAdminRole };
