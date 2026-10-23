require('dotenv').config();

const argon2 = require('argon2');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const {stdin, stdout} = require('node:process');
const {pool} = require('../src/config/database');


async function createAdmin(){
    const rl = readline.createInterface({input: stdin, output:stdout});
    try {
        const admins = await pool.query(
            'SELECT id FROM users WHERE role = ? LIMIT 1',
            ['admin']
        );

        if (admins.length >0){
            throw new Error('Ya existe admin');
        }

        const fullName = (
            await rl.question('Nombre completo del admin: ')
        ).trim();

        const userName =(
            await rl.question('Nombre de usuario: ')
        ).trim();

        if(!fullName || !userName){
            throw new Error('Nombre completo y nombre de usuario son obligatorios')
        }

        if(fullName.length >120 || userName.length>60){
            throw new Error('Se excede la longitud permitida');
        }

        const existingUser = await pool.query(
            'SELECT id FROM users WHERE username = ? LIMIT 1',
            [userName]
        );

        if(existingUser.length > 0){
            throw new Error('Ya existe un usuario con ese username');
        }

        const password = crypto.randomBytes(24).toString('base64url');
        const passwordHash = await argon2.hash(password);

        await pool.query(
            `INSERT INTO users (full_name, username, password_hash, role, is_active) VALUES (?,?,?,'admin',1)`,
            [fullName, userName, passwordHash]
        );

        console.log('\nAdmin creado correctamente');
        console.log(`Usuario: ${userName}`);
        console.log(`Contraseña inicial: ${password}`);

    } finally {
        rl.close();
        await pool.end();
    }
}

createAdmin().catch((error)=>{
    console.error('No se pudo crear al admin', error.message);
    process.exitCode=1;
})