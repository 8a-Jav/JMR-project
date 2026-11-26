const express = require('express');
const argon2 = require('argon2');
const { pool } = require('../config/database');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('admin'));

// Panel administrativo
router.get('/dashboard', (req, res) => {
    return res.json({
        message: 'Authorized access as admin',
        user: req.session.user
    });
});

// Listar usuarios sin exponer contraseñas ni hashes
router.get('/users', async (req, res) => {
    try {
        const users = await pool.query(`
            SELECT
                CAST(id AS CHAR) AS id,
                full_name AS fullName,
                username,
                role,
                is_active AS isActive,
                created_at AS createdAt,
                updated_at AS updatedAt
            FROM users
            ORDER BY created_at DESC, id DESC
        `);

        return res.json({ users });
    } catch (error) {
        console.error('Error while listing users:', error.message);

        return res.status(500).json({
            error: 'Cannot retrieve users'
        });
    }
});

// Crear usuario y registrar la auditoría en una transacción
router.post('/users', async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const fullName =
            typeof req.body?.fullName === 'string'
                ? req.body.fullName.trim()
                : '';

        const username =
            typeof req.body?.username === 'string'
                ? req.body.username.trim()
                : '';

        // No aplicar trim() a las contraseñas.
        const password =
            typeof req.body?.password === 'string'
                ? req.body.password
                : '';

        const role = req.body?.role;

        if (!fullName || !username || !password || !role) {
            return res.status(400).json({
                error: 'You must fill out all the fields'
            });
        }

        if (fullName.length > 120) {
            return res.status(400).json({
                error: 'Full name cannot exceed 120 characters'
            });
        }

        if (!/^[a-zA-Z0-9._-]{3,60}$/.test(username)) {
            return res.status(400).json({
                error: 'Username must have between 3 and 60 characters and contain only letters, numbers, periods, hyphens or underscores'
            });
        }

        if (password.length < 8 || password.length > 128) {
            return res.status(400).json({
                error: 'Password must have between 8 and 128 characters'
            });
        }

        if (!['admin', 'worker'].includes(role)) {
            return res.status(400).json({
                error: 'Selected role is invalid'
            });
        }

        const passwordHash = await argon2.hash(password);

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const result = await connection.query(
            `INSERT INTO users
                (full_name, username, password_hash, role)
             VALUES (?, ?, ?, ?)`,
            [fullName, username, passwordHash, role]
        );

        const userId = result.insertId.toString();

        const details = JSON.stringify({
            username,
            role
        });

        await connection.query(
            `INSERT INTO audit_logs (
                actor_user_id,
                action,
                severity,
                entity_type,
                entity_id,
                details,
                ip_address,
                user_agent
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.session.user.id,
                'USER_CREATED',
                'normal',
                'user',
                userId,
                details,
                req.ip || null,
                req.get('user-agent')?.slice(0, 255) || null
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            message: 'User created',
            user: {
                id: userId,
                fullName,
                username,
                role,
                isActive: true
            }
        });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    'Error rolling back user creation:',
                    rollbackError.message
                );
            }
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                error: 'That username already exists'
            });
        }

        console.error(
            'Error while creating the user:',
            error.message
        );

        return res.status(500).json({
            error: 'Cannot create the user'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.patch('/users/:id/status', async (req, res) =>{
    const targetId = req.params.id;

    if(!/^[1-9]\d{0,19}$/.test(targetId)){
        return res.status(400).json({
            error: 'Invalid user ID'
        });
    }

    const {isActive} = req.body ?? {};

    if (typeof isActive !== 'boolean'){
        return res.status(400).json({
            error: 'isActive must be a boolean'
        });
    }

    if (!isActive && String(req.session.user.id) === targetId) {
        return res.status(400).json({
            error: 'You cannot deactivate your own account'
        });
    }

    let connection;
    let transactionStarted = false;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const targetRows = await connection.query(
            `SELECT id, username, role, is_active AS isActive
            FROM users
            Where id = ?
            FOR UPDATE`,
            [targetId]
        );

        const target = targetRows[0];

        if(!target){
            await connection.rollback();
            transactionStarted = false;

            return res.status(400).json({
                error: 'User not found'
            });
        }

        const currentlyActive = Number(target.isActive) === 1;

        if (currentlyActive === isActive)  {
            await connection.commit();
            transactionStarted = false;

            return res.json({
                message: 'User status is already set',
                user:{
                    id: String(target.id),
                    username: target.username,
                    role: target.role,
                    isActive: currentlyActive
                }
            });
        }

        if (!isActive && target.role === 'admin' && currentlyActive){
            const adminRows = await connection.query(
                `SELECT id
                FROM users
                WHERE role = 'admin' AND is_active = 1
                FOR UPDATE`
            );

            if(adminRows.length <=1){
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    error:'Cannot deactive the last active admin'
                });
            }
        }
        await connection.query(
            `UPDATE users SET is_active = ? WHERE id = ?`,
            [isActive ? 1: 0, targetId]
        );

        const action = isActive ? 'USER_REACTIVATED' : 'USER_DEACTIVATED';

        const details = JSON.stringify({
            username: target.username,
            role: target.role,
            previousIsACtive: currentlyActive,
            newIsActive: isActive
        });

        await connection.query(
            `INSERT INTO audit_logs
            (actor_user_id, action, severity, entity_type, entity_id, details, ip_address, user_agent)
            VALUES (?,?,?,?,?,?,?,?)`,
            [
                req.session.user.id,
                action,
                isActive ? 'normal' : 'caution',
                'user',
                targetId,
                details,
                req.ip || null,
                req.get('user-agent')?.slice(0,255) || null
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.json({
            message: isActive ? 'User reactivated succesfully' : 'User deactivated succesfully',
            user:{
                id:String(target.id),
                username: target.username,
                role: target.role,
                isActive
            }
        });
    } catch (error) {
        if (transactionStarted && connection){
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback error: ', rollbackError);
            }
        }
        console.error('Error updating user status:', error);

        return res.status(500).json({
            error: 'Unable to update user status'
        });
    } finally{
        if (connection){
            connection.release();
        }
    }
});

module.exports = router;