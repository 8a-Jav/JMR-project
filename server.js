const express = require('express');
const helmet = require('helmet');
const path = require('path');

const session = require('express-session');
const {testConnection, pool} = require('./src/config/database');
const {sessionStore, sessionPool} = require('./src/config/sessionStore');
const authRouthes = require('./src/routes/authRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const healthRoutes = require('./src/routes/healthRoutes');
const inventoryRoutes = require('./src/routes/inventoryRoutes');
const productionRoutes = require('./src/routes/productionRoutes');


if(!process.env.SESSION_SECRET){
  throw new Error('falta SESSION_SECRET en el archivo .env');
}


const app = express();
const port = process.env.PORT || 3000;

app.use(helmet());
app.use(express.json());

app.use(session({
  name: 'tarimas.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie:{
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 8*60*60*1000
  }
}));

app.use(express.static(path.join(__dirname, 'public')));

//Routes

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRouthes);
app.use('/api/admin', adminRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/production', productionRoutes);

async function startServer() {
  try {
    await testConnection();
    await sessionStore.onReady();
    app.listen(port, () => {
      console.log(`Servidor corriendo en http://localhost:${port}`);
    });
  } catch (error) {
    console.error('No se pudo inicializar el almacen de sesiones:', error.message);
    await pool.end();
    await sessionPool.end();
    process.exitCode = 1;
  }
}

startServer();
