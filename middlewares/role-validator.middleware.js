const userModel = require('../models/user.model')
const { verifyToken } = require('../helpers/jwt.helper')

const checkRoleAuth = ( roles ) => async (req, res, next) => {

    try {
       
        if(!req.headers.authorization) {
            return res.status(401).send({msg: 'No existe el token del Usuario'})
        }
        const token = req.headers.authorization.split(' ').pop()
        const tokenData = await verifyToken (token)

        if(!tokenData) {
            return res.status(401).send({msg: 'Su sesión ha caducado'})
        }
        const userData = await userModel.findById(tokenData._id || tokenData.id).populate('role')
        
        // console.log('roles', roles);
        // console.log('role de usuario', userData.role);

        if([].concat(roles).includes(userData.role.name)) {
            next()
        } else {
            res.status(403).send({msg: 'Perfil de Usuario No Autorizado'})
            console.log(`Perfil ${userData.role} no autorizado para la ruta ${req.baseUrl} con el metodo ${req.method}`);
        }

    } catch (error) {
        res.status(500).send({msg: 'Error al obtener el Perfil de Usuario'})
        console.log(`Error al obtener el Perfil de Usuario para la ruta ${req.baseUrl} con el metodo ${req.method}. ${error}`);
    }

}

// Allows the owner of the record in the :param, or any of the given roles. Must run after validateJWT
const checkSelfOrRole = ( roles, param = 'id' ) => (req, res, next) => {
    if(String(req.user._id) === req.params[param]) return next()
    return checkRoleAuth(roles)(req, res, next)
}

module.exports = { checkRoleAuth, checkSelfOrRole }