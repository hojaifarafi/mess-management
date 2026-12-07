import './db.js';
import express from 'express';
import apiRouter from './routes/api.js';
import authRouter from './routes/auth.js';

const app = express();

// Lightweight CORS middleware for local frontend/backend development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'mess-management-api' });
});

app.use('/api/auth', authRouter);
app.use('/api', apiRouter);

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'A duplicate record already exists.' });
  }
  res.status(500).json({ error: err?.message || 'Internal server error.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Mess Management API running at http://localhost:${PORT}`);
});
