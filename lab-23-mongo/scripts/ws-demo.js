#!/usr/bin/env node
'use strict';

/**
 * Starts the API and the WebSocket server, connects a client, performs three
 * writes and prints the live change events. Used for the lab screenshot and as
 * a self-contained WebSocket demo.
 */

const WebSocket = require('ws');

const config = require('../config');
const { connectDb } = require('../db');
const { startServer } = require('../server');

async function main() {
  const instance = await startServer();
  const { db } = instance;
  const students = db.collection('students');
  const url = `ws://127.0.0.1:${instance.wsPort}`;
  console.log(`=== WebSocket-клиент: ${url} ===`);

  const socket = new WebSocket(url);
  const received = [];
  const names = new Map();
  const done = new Promise((resolve) => {
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      received.push(message);
      if (message.type === 'hello') {
        console.log(`[OK] Подключено, приветствие: группа ${message.group}`);
        return;
      }
      if (message.id && message.name) names.set(message.id, message.name);
      const label = message.name || names.get(message.id) || message.id || '-';
      console.log(
        `[CHANGE] ${message.operation}: ${label} (группа ${message.group_name || '-'})`,
      );
      if (received.filter((item) => item.type === 'change').length >= 3) resolve();
    });
    setTimeout(resolve, 8000);
  });

  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });

  const email = `ws.demo.${Date.now()}@example.com`;
  const inserted = await students.insertOne({
    name: 'WebSocket Студент',
    group_name: config.group,
    course: 2,
    grade: 4.1,
    email,
  });
  await students.updateOne({ _id: inserted.insertedId }, { $set: { grade: 5.0 } });
  await students.deleteOne({ _id: inserted.insertedId });

  await done;
  socket.close();
  console.log(`[OK] Получено сообщений: ${received.length}`);

  await instance.stop();
  console.log('[OK] Сервер остановлен');
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
