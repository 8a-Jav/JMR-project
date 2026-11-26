const {pool} = require('../config/database');

async function checkUserAccess(req,res,next, allowedRoles=null) {
    if(!req.session?.user){
        return res.status(401).json({
            error:'You should to log in first'
        });
    }

    try {
        const userId = req.session.user.id;

        const rows =await pool.query(
            `SELECT id, role, is_active
            FROM users
            WHERE id = ?
            LIMIT 1`,
            [userId]
        );
        const user = rows[0];

        if(!user || Number(user.is_active) !== 1){
            return req.session.destroy(()=>{
                res.clearCookie('tarimas.sid');
                return res.status(401).json({
                    error: ' Your account is inactive or no longer exists'
                });
            });
        }

        req.session.user.role = user.role;
        if(allowedRoles && !allowedRoles.includes(user.role)){
            return res.status(403).json({
                error: 'You dont have permission to perform this action'
            });
        }
        return next();
    } catch (error) {
        console.error('Error checking user access:', error);
        return res.status(500).json({
            error: 'Unable to verify account permissions'
        });
    }


}

function requireAuth(req,res,next){
    return checkUserAccess(req,res,next);
}

function requireRole(...allowedRoles){
    return function(req,res,next){
        return checkUserAccess(req,res,next, allowedRoles);
    };
}

module.exports ={
    requireAuth, requireRole
};