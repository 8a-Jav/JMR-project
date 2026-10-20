const mariadb = require('mariadb');
require('dotenv').config();

const pool = mariadb.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectionLimit: 5
});

async function testConnection() {
    let connection;
    try {
        connection = await pool.getConnection();
        const rows = await connection.query(
            'SELECT VERSION() AS version, DATABASE() as database_name'
        );
        console.log('Conexion a MariaDB exitosa');
        console.log('Servidor:', rows[0].version);
        console.log('Base de datos:', rows[0].database_name);
    } catch (error) {
        console.error('No se pudo conectar a MariaDB:', error.message);
        throw error;
    } finally{
        if(connection){
            connection.release();
        }
    }
}

module.exports = {
    pool,
    testConnection
};