import 'reflect-metadata';
import { config } from 'dotenv';
import { createApp } from './app';
import { AppDataSource } from './config/database';
import {
  connect as mqttConnect,
  disconnect as mqttDisconnect,
  publishCardsUpdated,
} from './mqtt/mqttClient';
import { getDoorService } from './services/door.service';
import { broadcastDoorUpdate } from './ws/doorUpdates';

config();

async function start() {
  try {
    await AppDataSource.initialize();
    console.log('✅ Base de datos conectada');

    const doorService = getDoorService();
    mqttConnect(async (deviceId, kind, payload) => {
      const update = await doorService.handleMqttMessage(deviceId, kind, payload);
      if (update) broadcastDoorUpdate(update);
      if (kind === 'card_scanned') publishCardsUpdated(deviceId);
    });

    const app = await createApp();
    const port = parseInt(process.env.PORT || '3005');
    const host = process.env.HOST || '0.0.0.0';

    await app.listen({ port, host });
    console.log(`🚀 Servidor en http://${host}:${port}`);
  } catch (error) {
    console.error('❌ Error al iniciar:', error);
    process.exit(1);
  }
}

process.on('SIGTERM', async () => {
  mqttDisconnect();
  await AppDataSource.destroy();
  process.exit(0);
});

process.on('SIGINT', async () => {
  mqttDisconnect();
  await AppDataSource.destroy();
  process.exit(0);
});

start();
