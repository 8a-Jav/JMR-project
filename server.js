const express = require('express');
const helmet = require('helmet');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

app.use(helmet());
app.use(express.json());

app.use(express.static(path.join(__dirname, 'public')));

// Ruta básica que responde en la raíz del sitio
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Servidor funcionando correctamente'
  });
});

// Iniciar el servidor
app.listen(port, () => {
  console.log(`Servidor corriendo en http://localhost:${port}`);
});