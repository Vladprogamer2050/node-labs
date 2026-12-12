#!/usr/bin/env node
'use strict';

/**
 * Connects to the WebSocket feed, performs one insert/update/delete in MongoDB
 * and prints the change events pushed by the server.
 */

const WebSocket = require('ws');

const config = require('../config');
const { connectDb } = require('../db');

async function main() {
  const url = process.env.WS_URL || `ws://127.0.0.1:${config.server.wsPort}`;
  console.log(`=== WebSocket-клиент: ${url} ===`);

  const { client, db } = await connectDb();
  const students = db.collection('students');
  const socket = new WebSocket(url);
  const received = [];

  const done = new Promise((resolve) => {
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      received.push(message);
      if (message.type === 'hello') {
        console.log(`[OK] Подключено, приветствие: группа ${message.group}`);
        return;
      }
      console.log(
        `[CHANGE] ${message.operation}: ${message.name || message.id || '-'} ` +
          `(группа ${message.group_name || '-'})`,
      );
      if (received.filter((item) => item.type === 'change').length >= 3) resolve();
    });
    socket.on('error', (error) => {
      console.error(`[FAIL] ${error.message}`);
      resolve();
    });
    setTimeout(resolve, 8000);
  });

  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });

  const email = `ws.${Date.now()}@example.com`;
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
  await client.close();
  console.log(`[OK] Получено сообщений: ${received.length}`);
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
