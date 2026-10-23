function requireAuth(req,res,next){
    if (!req.session?.user){
        return res.status(401).json({
            error: 'You should to log in'
        });
    }

    return next();
}

function requireRole(...allowedRoles){
    return function (req, res, next){
        if(!req.session?.user){
            return res.status(401).json({
                error: 'You should to log in first'
            });
        }
        const userRole = req.session.user.role;

        if(!allowedRoles.includes(userRole)){
            return res.status(403).json({
                error:'You dont have permissions of admin'
            });
        }
        return next();
    };
}

module.exports ={
    requireAuth, requireRole
}