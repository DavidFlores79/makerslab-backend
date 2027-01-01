const roleModel = require('../models/role.model')
const Role = require('../models/role.model')
const { BUILT_IN_ROLES } = require('../helpers/role-guard.helper')

// Responds 403 and returns true when the role is one the guards depend on
const rejectBuiltIn = async (id, res) => {
    const role = await roleModel.findById(id)
    if (!BUILT_IN_ROLES.includes(role?.name)) return false
    res.status(403).send({ msg: 'Los roles del sistema no se pueden modificar.' })
    return true
}

getData = async (req, res) => {

    const { limite = 0, desde= 0 } = req.query

    const data = await Role.find({ deleted: false })
            .limit(limite)
            .skip(desde)
            // .populate('modules')

    res.send({
        total: data.length,
        data
    })

}

postData = async (req, res) => {

    const { name, status, modules } = req.body
    const NAME = name.toUpperCase();
    const role = await new Role({ name: NAME, status, modules }) //.populate('modules')

    console.log('role para guardar', role);
    try {

        //validar si existe el rol
        const roleExist = await Role.findOne({ name })
        if( roleExist) {
            return res.status(400).send({
                msg: 'El rol ya esta registrado.'
            })
        }
           
        //guardar en la BD
        await role.save()

        res.status(201).send({
            msg: 'Registro creado correctamente.',
            data: role
        });
        
    } catch (error) {   
        console.log(error);
        res.status(500).send({
            msg: 'Error al guardar el registro',
            error
        })
    }
}

updateData = async (req, res) => {
    const { id } = req.params
    const { _id, name, ...resto } = req.body
    
    try {
        if (await rejectBuiltIn(id, res)) return
        if (BUILT_IN_ROLES.includes(String(name).toUpperCase())) {
            return res.status(403).send({ msg: 'Ese nombre está reservado para un rol del sistema.' })
        }

        //guardar en la BD
        const data = await roleModel.findByIdAndUpdate(id, {
            name,
            // modules,
            ...resto
        }, {
            new: true
        })
        // .populate('modules');
        
        res.send({
           msg: `Se ha actualizado el registro`,
           data
        });
        
    } catch (error) {   
        console.log(error);
        res.status(500).send({
            msg: 'Error al actualizar el registro',
            error
        })
    }

}

showData = async (req, res) => {
    const { id } = req.params

    try {
       
        //guardar en la BD
        const data = await roleModel.findById(id) //.populate('modules');
        
        res.send({
           msg: `Registro encontrado.`,
           data
        });
        
    } catch (error) {   
        console.log(error);
        res.status(500).send({
            msg: 'Error al buscar el registro',
            error
        })
    }

}

deleteData = async (req, res) => {
    
    const { id } = req.params

    try {
        if (await rejectBuiltIn(id, res)) return

        //guardar como eliminado en la BD
        const data = await Role.findByIdAndUpdate(id, {
            status: false,
            deleted: true
        }, { new: true })
        res.send({
           msg: `Se ha eliminado el registro.`,
           data
        });        
    } catch (error) {   
        console.log(error);
        res.status(500).send({
            msg: 'Error al eliminar el registro',
            error
        })
    }
}

module.exports = { getData, showData, postData, updateData, deleteData }