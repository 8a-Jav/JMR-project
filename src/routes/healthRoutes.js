const express = require('express');
const router = express.Router();

const {pool} = require('../config/database');

router.get('/', async (req,res)=>{
    try {
        await pool.query('SELECT 1');
        return res.status(200).json({
            status: 'ok',
            server:'up',
            database:'up',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Health check database error:', error)
        return res.status(503).json({
            status: 'degraded',
            server:'up',
            database:'down',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;