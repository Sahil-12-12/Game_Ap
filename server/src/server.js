import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { notFound, errorHandler } from './middleware/error.js';
import questionsRouter from './routes/questions.js';
import usersRouter from './routes/users.js';
import gameRouter from './routes/game.js';
import leaderboardRouter from './routes/leaderboard.js';
import adminRouter from './routes/admin.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Security & middleware
app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(
  cors({
    origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(','),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Token'],
  })
);
app.options('*', (req, res) => res.sendStatus(204));
app.use('/api', apiLimiter);

// Health check
app.get('/health', (req, res) => res.json({ ok: true }));

// Routes
app.use('/api/questions', questionsRouter);
app.use('/api/users', usersRouter);
app.use('/api/game', gameRouter);
app.use('/api/scores', leaderboardRouter); // alias for leaderboard
app.use('/api/leaderboard', leaderboardRouter);
app.use('/api/admin', adminRouter);

// Error handling
app.use(notFound);
app.use(errorHandler);

// Start
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`[server] Daily Challenge API running on http://localhost:${PORT}`);
  });
});
