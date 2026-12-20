import express, { type Express, type Request, type Response } from 'express';
import { router } from './routes/index.ts';

 const app: Express = express();
app.use('/api/v1', router)
app.get('/', (req: Request, res: Response) => {
  res.send('FeastFlow is running fine!');
});

export default app