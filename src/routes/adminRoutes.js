const express = require('express');
const argon2 = require('argon2');
const {pool} = require('../config/database');
const {requireRole} = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('admin'));

router.get('/dashboard', (req, res)=>{
    return res.json({
        message: 'Authorizes acces as admin',
        user: req.session.user
    });
});

router.post('/users', async(req, res) =>{
    try {
        const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
        const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
        const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
        const role = req.body?.role;
        
        if (!fullName || !username || !password || !role){
            return res.status(400).json({
                error: "You must fill out all the fields"
            });
        }

        if(fullName.length > 120){
            return res.status(400).json({
                error:"Full name cannot exceed 120 characters"
            });
        }

        if(!/^[a-zA-Z0-9._-]{3,60}$/.test(username)){
            return res.status(400).json({
                error: 'Username must have between 3-60 characters, only including letter, numbers, periods, hyphens and underscores'
            });

        }

        if(password.length<8 || password.length>128){
            return res.status(400).json({
                error: 'password must have between 8 and 128 characters.'
            });
        }

        if (!['admin', 'worker'].includes(role)){
            return res.status(400).json({
                error: 'Selected role is invalid'
            });
        }

        const passwordHash = await argon2.hash(password);

        const result = await pool.query(
            `INSERT INTO users (full_name, username, password_hash, role) VALUES (?,?,?,?)`,
            [fullName, username, passwordHash, role]
        );

        return res.status(201).json({
            message: 'User created',
            user: {
                id: result.insertId.toString(),
                fullName,
                username,
                role,
                isActive: true
            }
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY'){
            return res.status(409).json({
                error: 'That username already exists'
            });
        }

        console.error('Error while creating the user:', error.message);

        return res.status(500).json({
            error: 'Cant create the user'
        });
    }
});

module.exports = router;