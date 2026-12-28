const session = require('express-session');
const mysql = require('mysql2');
const MySQLStore = require('express-mysql-session')(session);

const sessionPool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectionLimit: 5,
    waitForConnections: true
});

const sessionStore = new MySQLStore(
    {
        clearExpired: true,
        checkExpirationInterval: 15*60*1000,
        expiration: 8*60*60*1000
    },
    sessionPool
)

module.exports={
    sessionStore,
    sessionPool
}