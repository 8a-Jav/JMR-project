const express = require("express");
const argon2 = require("argon2");
const {rateLimit} = require("express-rate-limit");
const {pool} = require("../config/database");

const router = express.Router();

const loginLimiter = rateLimit({
    windowMs: 5*60*1000,
    limit:10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message:{
        error: "Too many attempts. Try again later."
    }
});

//POST /api/auth/login
router.post('/login', loginLimiter, async(req, res) =>{
    try {
        const username =
            typeof req.body?.username === 'string'
            ? req.body.username.trim()
            : '';
        
        const password =
            typeof req.body?.password === 'string'
            ? req.body.password.trim()
            : '';
        if (!username || !password){
            return res.status(400).json({
                error: 'You should put username & password'
            });
        }

        const users = await pool.query(
            `SELECT id, full_name, username, password_hash, role, is_active FROM users
            WHERE username =? LIMIT 1`,
            [username]
        );

        const user = users[0];
        console.log('Usuario encontrado:', Boolean(user));
        console.log('Usuario activo', Boolean(user?.is_active));

        if (!user||!user.is_active||!(await argon2.verify(user.password_hash, password))){
            return res.status(401).json({
                error: 'incorrect username or password '
            });
        }

        req.session.regenerate((sessionError) =>{
            if (sessionError){
                console.error('Error al regenerar sesion:', sessionError);
                return res.status(500).json({
                    error: 'Cannot login'
                });
            }

            req.session.user ={
                id: user.id.toString(),
                fullName: user.full_name,
                username: user.username,
                role: user.role
            };

            req.session.save((saveError) =>{
                if (saveError){
                    console.log('Error saving session: ', saveError);
                    return res.status(500).json({
                        error:"Cannot save session"
                    });
                }

                return res.json({
                    message: "Succesful login",
                    user: req.session.user
                });
            });
        });
    } catch (error) {
        console.error("Error in login", error.message);

        return res.status(500).json({
            error: "An error while login"
        });
    }
});

//GET /api/auth/me
router.get('/me', (req,res) =>{
    if(!req.session.user) {
        return res.status(401).json({
            error: "You are not logged in"
        });
    }

    return res.json({
        user: req.session.user
    });
});

//POST /api/auth/logout
router.post('/logout', (req,res)=>{
    req.session.destroy((error)=>{
        if (error) {
            console.error('Error while logout', error.message);

            return res.status(500).json({
                error: 'Cannot logout'
            });
        }

        res.clearCookie('tarimas.sid', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/'
        });

        return res.json({
            message: 'Succesful logout'
        });
    });
});

module.exports = router