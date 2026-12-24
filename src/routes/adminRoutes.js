const express = require('express');
const argon2 = require('argon2');
const { pool } = require('../config/database');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('admin'));

// Panel administrativo
router.get('/dashboard', async (req, res) => {
    try {
        const timeZone = 'America/Los_Angeles';

        // Obtener la fecha actual según Los Ángeles.
        const formatter = new Intl.DateTimeFormat('en-US', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });

        const parts = formatter.formatToParts(new Date());

        const dateParts = {};
        for (const part of parts) {
            if (part.type !== 'literal') {
                dateParts[part.type] = Number(part.value);
            }
        }

        // Convertir una fecha/hora de Los Ángeles a UTC.
        function localDateToUTC(year, month, day) {
            const target = Date.UTC(year, month - 1, day);

            const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Los_Angeles',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hourCycle: 'h23'
            });

            let result = target;

            for (let i = 0; i < 4; i++) {
                const parts = dateTimeFormatter.formatToParts(
                    new Date(result)
                );

                const values = {};

                for (const part of parts) {
                    if (part.type !== 'literal') {
                        values[part.type] = Number(part.value);
                    }
                }

                const representedAsUTC = Date.UTC(
                    values.year,
                    values.month - 1,
                    values.day,
                    values.hour,
                    values.minute,
                    values.second
                );

                result += target - representedAsUTC;
            }

            return new Date(result);
        }

        const startDate = localDateToUTC(
            dateParts.year,
            dateParts.month,
            dateParts.day
        );

        // El siguiente día calendario en Los Ángeles.
        const nextDay = new Date(Date.UTC(
            dateParts.year,
            dateParts.month - 1,
            dateParts.day + 1
        ));

        const endDate = localDateToUTC(
            nextDay.getUTCFullYear(),
            nextDay.getUTCMonth() + 1,
            nextDay.getUTCDate()
        );

        const sqlStartDate = startDate.toISOString()
            .slice(0, 19).replace('T', ' ');

        const sqlEndDate = endDate.toISOString()
            .slice(0, 19).replace('T', ' ');

        // Consultar usuarios activos.
        const activeUsersResult = await pool.query(
            `SELECT COUNT(*) AS total
             FROM users
             WHERE is_active = 1`
        );

        // Consultar producción del día en Los Ángeles.
        const productionResult = await pool.query(
            `SELECT COALESCE(SUM(quantity), 0) AS total
             FROM production_records
             WHERE occurred_at >= ?
               AND occurred_at < ?`,
            [sqlStartDate, sqlEndDate]
        );

        return res.json({
            message: 'Authorized access as admin',
            user: req.session.user,
            stats: {
                activeUsers: Number(activeUsersResult[0].total),
                unitsToday: Number(productionResult[0].total)
            }
        });

    } catch (error) {
        console.error('Error loading admin dashboard:', error);

        return res.status(500).json({
            error: 'Cannot load dashboard'
        });
    }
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

router.get('/audit-logs', async(req,res)=>{
    try {
        const page = Math.max(
            1,
            Number.parseInt(req.query.page, 10) || 1
        );
        const requestedLimit = Number.parseInt(req.query.limit, 10) || 20;
        const limit = Math.min(Math.max(requestedLimit, 1), 50);
        const offset = (page - 1) * limit;

        if (!Number.isSafeInteger(offset)){
            return res.status(400).json({
                error: 'Invalid pagination parameters'
            });
        }

        const countRows = await pool.query(`
            SELECT COUNT(*) AS total FROM audit_logs`);
        const total = Number(countRows[0].total);

        const todayRows = await pool.query(`
            SELECT COUNT(*) AS total FROM audit_logs WHERE created_at >= CURDATE()
            AND created_at < CURDATE() + INTERVAL 1 DAY
            `)

        const todayCount = Number(todayRows[0].total);

        const events = await pool.query(`
            SELECT
                CAST(a.id AS CHAR) AS id,
                CAST(a.actor_user_id AS CHAR) AS actorUserId,
                a.action,
                a.severity,
                a.entity_type AS entityType,
                a.entity_id AS entityId,
                a.details,
                a.ip_address AS ipAddress,
                a.user_agent AS userAgent,
                DATE_FORMAT(
                    a.created_at,
                    '%Y-%m-%d %H:%i:%s'
                ) AS createdAt,
                u.full_name AS actorName,
                u.username AS actorUsername
            FROM audit_logs AS a
            LEFT JOIN users AS u
                ON u.id = a.actor_user_id
            ORDER BY a.created_at DESC, a.id DESC
            LIMIT ? OFFSET ?
            `, [limit, offset]);

        return res.json({
            events,
            todayCount,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total/limit)
            }
        });
    } catch (error) {
        console.error(
            'Error while retrieving audit logs:',
            error.message
        );

        return res.status(500).json({
            error: 'Cannot retrieve audit logs'
        });
    }
});

router.get('/pallet-types', async(req,res)=>{
    try {
        const palletTypes = await pool.query(`
            SELECT
                CAST(id AS CHAR) AS id,
                code,
                name,
                is_active AS isActive,
                created_at AS createdAt,
                updated_at AS updatedAt
            FROM pallet_types
            ORDER BY is_active DESC, name ASC, id ASC
            `);
        return res.json({palletTypes});
    } catch (error) {
        console.error(
            'Error while retrieving pallet types:',
            error.message
        );

        return res.status(500).json({
            error: 'cannot retrieve pallet types'
        });
    }
});

router.post('/pallet-types', async (req,res)=>{
    let connection;
    let transactionStarted = false;

    try {
        const code =
        typeof req.body?.code === 'string'
        ? req.body.code.trim().toUpperCase() : '';

        const name =
        typeof req.body?.name === 'string'
        ? req.body.name.trim() : '';

        if (!code || !name){
            return res.status(400).json({
                error: 'code and name are required'
            });
        }

        if(!/^[A-Z0-9][A-Z0-9_-]{0,29}$/.test(code)){
            return res.status(400).json({
                error: 'Code must contain only letters, numbers, hyphens or underscores, with a maximun of 30 characters'
            });
        }

        if (name.length > 100){
            return res.status(400).json({
                error: 'Name cannot exceed 100 characters'
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const result = await connection.query(
            `INSERT INTO pallet_types (code, name) VALUES (?,?)`,
            [code, name]
        );
        const palletTypeId = result.insertId.toString();

        const details = JSON.stringify({
            code,
            name,
            isActive: true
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
                'PALLET_TYPE_CREATED',
                'normal',
                'pallet_type',
                palletTypeId,
                details,
                req.ip || null,
                req.get('user-agent')?.slice(0, 255) || null
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            message:'Pallet type created succesfully',
            palletType:{
                id: palletTypeId,
                code,
                name,
                isActive: true
            }
        });
    } catch (error) {
        if (transactionStarted && connection){
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    'Error rolling back pallet type creation:',
                    rollbackError.message
                );
            }
        }

        if(error.code === 'ER_DUP_ENTRY'){
            return res.status(409).json({
                error:'A pallet type with that code already exists'
            });
        }

        console.error(
            'Error while creating pallet type:',
            error.message
        );

        return res.status(500).json({
            error:'Cannot create pallet typ'
        });
    } finally{
        if(connection){
            connection.release();
        }
    }
});

module.exports = router;