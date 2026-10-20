const express = require('express');
const helmet = require('helmet');
const path = require('path');

const {testConnection, pool} = require('./src/config/database');

const app = express();
const port = process.env.PORT || 3000;

app.use(helmet());
app.use(express.json());

app.use(express.static(path.join(__dirname, 'public')));


app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Servidor funcionando correctamente'
  });
});


async function startServer() {
  try {
    await testConnection();
    app.listen(port, () => {
      console.log(`Servidor corriendo en http://localhost:${port}`);
    });
  } catch (error) {
    await pool.end();
    process.exitCode = 1;
  }
}

startServer();
