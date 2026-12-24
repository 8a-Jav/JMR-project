
const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Todas las rutas requieren una sesión activa.
router.use(requireAuth);

// GET /api/inventory/stock
router.get('/stock', async (req, res) => {
    try {
        const rows = await pool.query(`
            SELECT
                CAST(pt.id AS CHAR) AS palletTypeId,
                pt.code,
                pt.name,
                pt.is_active AS isActive,

                COALESCE(
                    SUM(
                        CASE
                            WHEN im.movement_type IN ('entry', 'adjustment_in')
                                THEN im.quantity

                            WHEN im.movement_type IN ('dispatch', 'adjustment_out')
                                THEN -im.quantity

                            ELSE 0
                        END
                    ),
                    0
                ) AS stock

            FROM pallet_types pt

            LEFT JOIN inventory_movements im
                ON im.pallet_type_id = pt.id

            GROUP BY
                pt.id,
                pt.code,
                pt.name,
                pt.is_active

            ORDER BY
                pt.is_active DESC,
                pt.name ASC
        `);

        const inventory = rows.map(item => ({
            palletTypeId: item.palletTypeId,
            code: item.code,
            name: item.name,
            isActive: Number(item.isActive) === 1,
            stock: Number(item.stock)
        }));

        return res.json({ inventory });

    } catch (error) {
        console.error('Error retrieving inventory stock:', error);

        return res.status(500).json({
            error: 'Cannot retrieve inventory stock'
        });
    }
});


// GET /api/inventory/loads
// Consultar estacas disponibles para venta.
router.get('/loads', async (req, res) => {
    try {
        // Resumen de estacas disponibles por tipo de tarima.
        const summaryRows = await pool.query(`
            SELECT
                CAST(pt.id AS CHAR) AS palletTypeId,
                pt.code,
                pt.name,
                COUNT(l.id) AS availableLoads,
                COALESCE(SUM(l.quantity), 0) AS availablePallets
            FROM pallet_types pt
            LEFT JOIN loads l
                ON l.pallet_type_id = pt.id
                AND l.status = 'open'
            GROUP BY
                pt.id,
                pt.code,
                pt.name
            ORDER BY pt.name ASC
        `);

        // Consultar cada estaca individual disponible.
        const loadRows = await pool.query(`
            SELECT
                CAST(l.id AS CHAR) AS id,
                l.code,
                CAST(l.pallet_type_id AS CHAR) AS palletTypeId,
                pt.code AS palletTypeCode,
                pt.name AS palletTypeName,
                l.quantity,
                l.created_at AS createdAt
            FROM loads l
            INNER JOIN pallet_types pt
                ON pt.id = l.pallet_type_id
            WHERE l.status = 'open'
            ORDER BY l.created_at ASC, l.id ASC
        `);

        const availability = summaryRows.map(item => ({
            palletTypeId: item.palletTypeId,
            code: item.code,
            name: item.name,
            availableLoads: Number(item.availableLoads),
            availablePallets: Number(item.availablePallets)
        }));

        const loads = loadRows.map(item => ({
            id: item.id,
            code: item.code,
            palletTypeId: item.palletTypeId,
            palletTypeCode: item.palletTypeCode,
            palletTypeName: item.palletTypeName,
            quantity: Number(item.quantity),
            createdAt: item.createdAt
        }));

        const totalAvailableLoads = availability.reduce(
            (total, item) => total + item.availableLoads,
            0
        );

        return res.json({
            totalAvailableLoads,
            availability,
            loads
        });

    } catch (error) {
        console.error('Error retrieving available loads:', error);

        return res.status(500).json({
            error: 'Cannot retrieve available loads'
        });
    }
});


// POST /api/inventory/loads/:id/dispatch
// Vender una estaca completa.
router.post('/loads/:id/dispatch', async (req, res) => {
    const loadId = req.params.id;

    if (!/^[1-9]\d*$/.test(loadId)) {
        return res.status(400).json({
            error: 'Invalid load ID'
        });
    }

    const userId = req.session.user.id;

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Consultar el tipo de tarima asociado a la estaca.
        // Esta primera consulta no bloquea el registro.
        const initialLoad = await connection.query(
            `SELECT pallet_type_id
             FROM loads
             WHERE id = ?`,
            [loadId]
        );

        if (initialLoad.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                error: 'Load not found'
            });
        }

        const palletTypeId = initialLoad[0].pallet_type_id;

        // 2. Bloquear primero el tipo de tarima.
        // Mantiene el mismo orden de bloqueo que productionRoutes.
        await connection.query(
            `SELECT id
             FROM pallet_types
             WHERE id = ?
             FOR UPDATE`,
            [palletTypeId]
        );

        // 3. Bloquear y volver a consultar la estaca.
        const loads = await connection.query(
            `SELECT
                id,
                code,
                pallet_type_id AS palletTypeId,
                quantity,
                status
             FROM loads
             WHERE id = ?
             FOR UPDATE`,
            [loadId]
        );

        if (loads.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                error: 'Load not found'
            });
        }

        const load = loads[0];

        // 4. Verificar que la estaca siga disponible.
        if (load.status !== 'open') {
            await connection.rollback();

            return res.status(409).json({
                error: 'This load is no longer available'
            });
        }

        if (Number(load.quantity) !== 22) {
            await connection.rollback();

            return res.status(409).json({
                error: 'Invalid load quantity'
            });
        }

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
            [load.palletTypeId]
        );

        const currentStock = Number(stockResult[0].stock);

        if (currentStock < 22) {
            await connection.rollback();

            return res.status(409).json({
                error: 'Insufficient inventory to dispatch this load'
            });
        }

        // 5. Registrar salida de inventario.
        const movementResult = await connection.query(
            `INSERT INTO inventory_movements (
                pallet_type_id,
                movement_type,
                quantity,
                load_id,
                created_by,
                occurred_at
            ) VALUES (?, 'dispatch', 22, ?, ?, UTC_TIMESTAMP())`,
            [
                load.palletTypeId,
                loadId,
                userId
            ]
        );

        // 6. Cambiar estado de la estaca.
        await connection.query(
            `UPDATE loads
             SET status = 'dispatched'
             WHERE id = ?
               AND status = 'open'`,
            [loadId]
        );

        // 7. Registrar auditoría.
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
                userId,
                'LOAD_DISPATCHED',
                'normal',
                'load',
                String(load.id),
                JSON.stringify({
                    code: load.code,
                    palletTypeId: String(load.palletTypeId),
                    quantity: 22,
                    movementId: movementResult.insertId.toString()
                }),
                req.ip || null,
                req.get('user-agent')?.slice(0, 255) || null
            ]
        );

        await connection.commit();

        return res.json({
            message: 'Load dispatched successfully',
            load: {
                id: String(load.id),
                code: load.code,
                palletTypeId: String(load.palletTypeId),
                quantity: 22,
                status: 'dispatched'
            },
            movementId: movementResult.insertId.toString()
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Error dispatching load:', error);

        return res.status(500).json({
            error: 'Cannot dispatch load'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});


// POST /api/inventory/loads/dispatch
// Vender varias estacas del mismo tipo de tarima.
router.post('/loads/dispatch', async (req, res) => {
    const { palletTypeId, quantity } = req.body;

    if (
        !/^[1-9]\d*$/.test(String(palletTypeId)) ||
        !Number.isSafeInteger(Number(palletTypeId))
    ) {
        return res.status(400).json({
            error: 'Invalid palletTypeId'
        });
    }

    if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||
        quantity > 1000
    ) {
        return res.status(400).json({
            error: 'Quantity must be between 1 and 1000'
        });
    }

    const userId = req.session.user.id;
    const totalPallets = quantity * 22;

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Bloquear el tipo de tarima.
        // Utilizamos el mismo orden de bloqueo que en producción.
        const palletTypes = await connection.query(
            `SELECT id
             FROM pallet_types
             WHERE id = ?
             FOR UPDATE`,
            [palletTypeId]
        );

        if (palletTypes.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                error: 'Pallet type not found'
            });
        }

        // 2. Consultar las estacas disponibles y bloquearlas.
        const loads = await connection.query(
            `SELECT
                id,
                code,
                pallet_type_id AS palletTypeId,
                quantity
             FROM loads
             WHERE pallet_type_id = ?
               AND status = 'open'
             ORDER BY id ASC
             LIMIT ?
             FOR UPDATE`,
            [palletTypeId, quantity]
        );

        if (loads.length < quantity) {
            await connection.rollback();

            return res.status(409).json({
                error: 'Insufficient available loads',
                availableLoads: loads.length,
                requestedLoads: quantity
            });
        }

        // 3. Verificar existencias físicas.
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

        if (currentStock < totalPallets) {
            await connection.rollback();

            return res.status(409).json({
                error: 'Insufficient physical inventory'
            });
        }

        // 4. Verificar que todas las estacas tengan 22 pallets.
        const invalidLoad = loads.some(
            load => Number(load.quantity) !== 22
        );

        if (invalidLoad) {
            await connection.rollback();

            return res.status(409).json({
                error: 'One or more loads have an invalid quantity'
            });
        }

        const dispatchedLoads = [];

        // 5. Registrar un movimiento por cada estaca.
        for (const load of loads) {
            const movementResult = await connection.query(
                `INSERT INTO inventory_movements (
                    pallet_type_id,
                    movement_type,
                    quantity,
                    load_id,
                    created_by,
                    occurred_at
                ) VALUES (?, 'dispatch', 22, ?, ?, UTC_TIMESTAMP())`,
                [
                    palletTypeId,
                    load.id,
                    userId
                ]
            );

            dispatchedLoads.push({
                id: String(load.id),
                code: load.code,
                movementId: movementResult.insertId.toString()
            });
        }

        // 6. Cambiar todas las estacas a dispatched.
        const loadIds = loads.map(load => load.id);
        const placeholders = loadIds.map(() => '?').join(', ');

        const updateResult = await connection.query(
            `UPDATE loads
             SET status = 'dispatched'
             WHERE status = 'open'
               AND id IN (${placeholders})`,
            loadIds
        );

        if (Number(updateResult.affectedRows) !== quantity) {
            throw new Error('Could not update all selected loads');
        }

        // 7. Registrar auditoría individual por estaca.
        for (const load of dispatchedLoads) {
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
                    userId,
                    'LOAD_DISPATCHED',
                    'normal',
                    'load',
                    load.id,
                    JSON.stringify({
                        code: load.code,
                        palletTypeId: String(palletTypeId),
                        quantity: 22,
                        movementId: load.movementId
                    }),
                    req.ip || null,
                    req.get('user-agent')?.slice(0, 255) || null
                ]
            );
        }

        await connection.commit();

        return res.json({
            message: 'Loads dispatched successfully',
            palletTypeId: String(palletTypeId),
            dispatchedCount: quantity,
            dispatchedPallets: totalPallets,
            loads: dispatchedLoads
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('Error dispatching multiple loads:', error);

        return res.status(500).json({
            error: 'Cannot dispatch loads'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});


// Obtener tipos de tarima activos para registrar producción.
router.get('/pallet-types', async (req, res) => {
    try {
        const palletTypes = await pool.query(`
            SELECT
                CAST(id AS CHAR) AS id,
                code,
                name,
                is_active AS isActive
            FROM pallet_types
            WHERE is_active = 1
            ORDER BY name ASC
        `);

        return res.json({ palletTypes });

    } catch (error) {
        console.error(
            'Error retrieving pallet types:',
            error.message
        );

        return res.status(500).json({
            error: 'Cannot retrieve pallet types'
        });
    }
});

module.exports = router;
