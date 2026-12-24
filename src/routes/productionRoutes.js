
const express = require('express');
const { randomUUID } = require('crypto');
const { pool } = require('../config/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.use(requireAuth);

// POST /api/production


router.post('/', async (req, res) => {
    const { clientEventId, palletTypeId, quantity } = req.body;

    const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
        typeof clientEventId !== 'string' ||
        !uuidRegex.test(clientEventId)
    ) {
        return res.status(400).json({
            error: 'Invalid clientEventId'
        });
    }

    if (
        !/^[1-9]\d*$/.test(String(palletTypeId)) ||
        !Number.isSafeInteger(Number(palletTypeId))
    ) {
        return res.status(400).json({
            error: 'Invalid palletTypeId'
        });
    }

    if (
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 4294967295
    ) {
        return res.status(400).json({
            error: 'Quantity must be a positive integer'
        });
    }

    const productionDate = new Date();

    const sqlDate = productionDate.toISOString()
        .slice(0, 19)
        .replace('T', ' ');

    const workerId = req.session.user.id;

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Bloquear el tipo de tarima para evitar
        // operaciones simultáneas sobre el mismo inventario.
        const palletTypes = await connection.query(
            `SELECT id
             FROM pallet_types
             WHERE id = ? AND is_active = 1
             FOR UPDATE`,
            [palletTypeId]
        );

        if (palletTypes.length === 0) {
            await connection.rollback();

            return res.status(400).json({
                error: 'Pallet type does not exist or is inactive'
            });
        }

        // 2. Registrar producción.
        const productionResult = await connection.query(
            `INSERT INTO production_records (
                client_event_id,
                worker_id,
                pallet_type_id,
                quantity,
                occurred_at,
                received_at
            ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
                clientEventId,
                workerId,
                palletTypeId,
                quantity,
                sqlDate,
                sqlDate
            ]
        );

        const productionRecordId =
            productionResult.insertId.toString();

        // 3. Registrar entrada de inventario.
        const movementResult = await connection.query(
            `INSERT INTO inventory_movements (
                pallet_type_id,
                movement_type,
                quantity,
                production_record_id,
                created_by,
                occurred_at
            ) VALUES (?, 'entry', ?, ?, ?, ?)`,
            [
                palletTypeId,
                quantity,
                productionRecordId,
                workerId,
                sqlDate
            ]
        );

        // 4. Consultar inventario actual del tipo.
        const stockResult = await connection.query(
            `SELECT
                COALESCE(
                    SUM(
                        CASE
                            WHEN movement_type IN ('entry', 'adjustment_in')
                                THEN quantity
                            WHEN movement_type IN ('dispatch', 'adjustment_out')
                                THEN -quantity
                            ELSE 0
                        END
                    ),
                    0
                ) AS stock
             FROM inventory_movements
             WHERE pallet_type_id = ?`,
            [palletTypeId]
        );

        const currentStock = Number(stockResult[0].stock);

        // 5. Contar las estacas que ya están disponibles.
        const openLoadsResult = await connection.query(
            `SELECT COUNT(*) AS total
             FROM loads
             WHERE pallet_type_id = ?
               AND status = 'open'`,
            [palletTypeId]
        );

        const openLoads = Number(openLoadsResult[0].total);

        // 6. Calcular cuántas estacas nuevas se pueden formar.
        const unassignedPallets = currentStock - (openLoads * 22);

        const newLoadsCount = Math.floor(
            Math.max(0, unassignedPallets) / 22
        );

        const createdLoads = [];

        // 7. Crear las estacas completas.
        for (let i = 0; i < newLoadsCount; i++) {

            const loadCode = `EST-${randomUUID()
                .replace(/-/g, '')
                .slice(0, 20)
                .toUpperCase()}`;

            const loadResult = await connection.query(
                `INSERT INTO loads (
                    code,
                    pallet_type_id,
                    quantity,
                    status
                ) VALUES (?, ?, 22, 'open')`,
                [
                    loadCode,
                    palletTypeId
                ]
            );

            const loadId = loadResult.insertId.toString();

            createdLoads.push({
                id: loadId,
                code: loadCode,
                quantity: 22
            });

            // Auditoría de creación de estaca.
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
                    workerId,
                    'LOAD_CREATED',
                    'normal',
                    'load',
                    loadId,
                    JSON.stringify({
                        code: loadCode,
                        palletTypeId: String(palletTypeId),
                        quantity: 22,
                        sourceProductionRecordId: productionRecordId
                    }),
                    req.ip || null,
                    req.get('user-agent')?.slice(0, 255) || null
                ]
            );
        }

        // 8. Auditoría del registro de producción.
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
                workerId,
                'PRODUCTION_REGISTERED',
                'normal',
                'production_record',
                productionRecordId,
                JSON.stringify({
                    palletTypeId: String(palletTypeId),
                    quantity,
                    occurredAt: sqlDate,
                    movementId: movementResult.insertId.toString(),
                    loadsCreated: createdLoads.length,
                    loadIds: createdLoads.map(load => load.id)
                }),
                req.ip || null,
                req.get('user-agent')?.slice(0, 255) || null
            ]
        );

        await connection.commit();

        return res.status(201).json({
            message: 'Production registered successfully',
            production: {
                id: productionRecordId,
                clientEventId,
                workerId: String(workerId),
                palletTypeId: String(palletTypeId),
                quantity,
                occurredAt: sqlDate
            },
            movementId: movementResult.insertId.toString(),
            loadsCreated: createdLoads
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                error: 'This production event has already been registered'
            });
        }

        console.error('Error registering production:', error);

        return res.status(500).json({
            error: 'Cannot register production'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});




router.get('/my-records', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const offset = (page - 1) * limit;

        if (!Number.isSafeInteger(offset)) {
            return res.status(400).json({ error: 'Invalid pagination' });
        }

        const workerId = req.session.user.id;

        const countResult = await pool.query(
            `SELECT COUNT(*) AS total
             FROM production_records
             WHERE worker_id = ?`,
            [workerId]
        );

        const rows = await pool.query(
            `SELECT
                CAST(pr.id AS CHAR) AS id,
                pr.client_event_id AS clientEventId,
                CAST(pr.pallet_type_id AS CHAR) AS palletTypeId,
                pt.code AS palletTypeCode,
                pt.name AS palletTypeName,
                pr.quantity,
                pr.occurred_at AS occurredAt,
                pr.received_at AS receivedAt,
                pr.created_at AS createdAt
             FROM production_records pr
             INNER JOIN pallet_types pt
                ON pt.id = pr.pallet_type_id
             WHERE pr.worker_id = ?
             ORDER BY pr.occurred_at DESC, pr.id DESC
             LIMIT ? OFFSET ?`,
            [workerId, limit, offset]
        );

        const total = Number(countResult[0].total);

        return res.json({
            records: rows,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });

    } catch (error) {
        console.error('Error retrieving personal production records:', error);

        return res.status(500).json({
            error: 'Cannot retrieve production records'
        });
    }
});

router.get('/records', requireRole('admin'), async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const offset = (page - 1) * limit;

        if (!Number.isSafeInteger(offset)) {
            return res.status(400).json({ error: 'Invalid pagination' });
        }

        const countResult = await pool.query(
            `SELECT COUNT(*) AS total
             FROM production_records`
        );

        const rows = await pool.query(
            `SELECT
                CAST(pr.id AS CHAR) AS id,
                pr.client_event_id AS clientEventId,
                CAST(pr.worker_id AS CHAR) AS workerId,
                u.full_name AS workerName,
                u.username,
                CAST(pr.pallet_type_id AS CHAR) AS palletTypeId,
                pt.code AS palletTypeCode,
                pt.name AS palletTypeName,
                pr.quantity,
                pr.occurred_at AS occurredAt,
                pr.received_at AS receivedAt,
                pr.created_at AS createdAt
             FROM production_records pr
             INNER JOIN users u
                ON u.id = pr.worker_id
             INNER JOIN pallet_types pt
                ON pt.id = pr.pallet_type_id
             ORDER BY pr.occurred_at DESC, pr.id DESC
             LIMIT ? OFFSET ?`,
            [limit, offset]
        );

        const total = Number(countResult[0].total);

        return res.json({
            records: rows,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });

    } catch (error) {
        console.error('Error retrieving production history:', error);

        return res.status(500).json({
            error: 'Cannot retrieve production history'
        });
    }
});


module.exports = router;
